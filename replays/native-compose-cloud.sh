#!/usr/bin/env bash
set -euo pipefail

output=${1:?Supply a fresh output directory}
playwright=${2:?Supply the path to an existing Playwright index.mjs}
chromium=${3:?Supply the path to the Chromium executable}
: "${CODEX_PROXY_CERT:?Cloud proxy CA path is required}"
test -r "$CODEX_PROXY_CERT"
docker_bin=$(command -v docker)
scratch=$(mktemp -d)
browser_drill=services/bim-authority/drills/native-compose-browser.mjs
cp -p "$browser_drill" "$scratch/browser-drill.orig"
restore() {
  cp -p "$scratch/browser-drill.orig" "$browser_drill"
  rm -rf "$scratch"
}
trap restore EXIT
# Give Cloud's slower rootless restart enough time. Preserve the browser
# assertions and include the failing Compose command's exit or timeout code.
python3 - "$browser_drill" <<'PYTHON'
from pathlib import Path
import sys
p = Path(sys.argv[1])
s = p.read_text()
old = 'stdio: ["pipe", "pipe", "pipe"], timeout: 45_000 }).trim();\n  } catch {'
new = ('stdio: ["pipe", "pipe", "pipe"], timeout: args[0] === "up" ? 180_000 : 45_000 }).trim();\n'
       '  } catch (error) {\n'
       '    if (args[0] === "up") console.error("Compose up failure:", error.code ?? error.status, error.signal ?? "", String(error.stderr ?? "").slice(-1500));')
if s.count(old) != 1:
    raise RuntimeError("Expected the pinned Compose execution wrapper")
p.write_text(s.replace(old, new))
PYTHON

# Use the upstream Dockerfiles with a read-only CA secret in the npm build
# steps. The Dockerfiles themselves and the trust in the built images stay
# at the pinned revision.
sed 's|^RUN npm ci|RUN --mount=type=secret,id=proxy_ca NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca npm ci|' \
  services/bim-authority/Dockerfile > "$scratch/authority.Dockerfile"
sed 's|^RUN if .*|RUN --mount=type=secret,id=proxy_ca,uid=1000 NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca npm ci --no-audit --no-fund \\|' \
  tools/local-stack/editor.Dockerfile > "$scratch/editor.Dockerfile"
cat > "$scratch/build-ca.yml" <<YAML
x-authority-build: &authority-build
  dockerfile: $scratch/authority.Dockerfile
  secrets:
    - proxy_ca
services:
  authority:
    build: *authority-build
  authority-setup:
    build: *authority-build
  signin:
    build: *authority-build
  editor:
    build:
      dockerfile: $scratch/editor.Dockerfile
      secrets:
        - proxy_ca
secrets:
  proxy_ca:
    file: $CODEX_PROXY_CERT
YAML

cat > "$scratch/docker" <<'WRAPPER'
#!/usr/bin/env bash
set -euo pipefail
if [[ $1 == compose && ${2:-} == -p && ${4:-} == -f ]]; then
  args=("$1" "$2" "$3" "$4" "$5")
  shift 5
  if [[ ${1:-} == -f ]]; then
    args+=("$1" "$2")
    shift 2
  fi
  args+=(-f "$MUTINY_REPLAY_COMPOSE_CA")
  if [[ ${1:-} == up ]]; then
    "$MUTINY_REPLAY_DOCKER" --host=unix:///var/run/docker.sock "${args[@]}" "$@" || {
      result=$?
      "$MUTINY_REPLAY_DOCKER" --host=unix:///var/run/docker.sock "${args[@]}" logs --tail 30 signin authority-setup
      exit "$result"
    }
    exit 0
  fi
  exec "$MUTINY_REPLAY_DOCKER" --host=unix:///var/run/docker.sock "${args[@]}" "$@"
fi
exec "$MUTINY_REPLAY_DOCKER" --host=unix:///var/run/docker.sock "$@"
WRAPPER
chmod +x "$scratch/docker"
cat > "$scratch/playwright.mjs" <<JS
import playwright from '$playwright';
export const chromium = {
  launchPersistentContext(profile, options) {
    return playwright.chromium.launchPersistentContext(profile, {
      ...options,
      channel: options.channel ?? undefined,
      executablePath: '$chromium',
    });
  },
};
JS

export MUTINY_REPLAY_DOCKER="$docker_bin" MUTINY_REPLAY_COMPOSE_CA="$scratch/build-ca.yml"
env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH \
  python3 services/bim-authority/drills/native-compose.py --only native --docker "$scratch/docker" \
  --playwright-module "$scratch/playwright.mjs" --output "$output"
