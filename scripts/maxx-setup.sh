#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .maxx/cache .maxx/weather
release=EnergyPlus-26.1.0-6f2e40d102-Linux-Ubuntu24.04
case "$(uname -m)" in
  x86_64) arch=x86_64; digest=b651f4197bfc147a0f66dc92c58895d1748bdadb7a0288145fa9d50375edfbca ;;
  aarch64|arm64) arch=arm64; digest=1a27eb6a5be69ac1fbfb591b206c1cce5bf02a973c92d207b9fd7da459984208 ;;
  *) echo 'EnergyPlus setup requires Linux x86-64 or ARM64.' >&2; exit 1 ;;
esac
fetch() {
  local url=$1 dest=$2 sha=$3 tmp
  if [[ -f $dest ]] && printf '%s  %s\n' "$sha" "$dest" | sha256sum -c --status; then return; fi
  tmp=$(mktemp "$dest.XXXXXXXX")
  curl --fail --location --retry 2 --silent --show-error "$url" --output "$tmp"
  printf '%s  %s\n' "$sha" "$tmp" | sha256sum -c -
  mv "$tmp" "$dest"
}
fetch "https://github.com/NatLabRockies/EnergyPlus/releases/download/v26.1.0/$release-$arch.tar.gz" .maxx/cache/energyplus.tar.gz "$digest"
if [[ ! -x .maxx/energyplus/energyplus ]] || [[ "$(cat .maxx/energyplus/.release-sha256 2>/dev/null || true)" != "$digest" ]]; then
  mkdir -p .maxx/energyplus
  tar -xzf .maxx/cache/energyplus.tar.gz --strip-components=1 -C .maxx/energyplus
  printf '%s\n' "$digest" > .maxx/energyplus/.release-sha256
fi
.maxx/energyplus/energyplus --version

if ! python3 -c 'import venv, ensurepip' 2>/dev/null && (( EUID == 0 )); then
  apt-get update
  apt-get install -y --no-install-recommends python3 python3-venv
fi
export XDG_CACHE_HOME="$PWD/.maxx/cache" MPLCONFIGDIR="$PWD/.maxx/matplotlib"
mkdir -p "$MPLCONFIGDIR"
python=.maxx/python/bin/python
if [[ ! -x $python ]]; then
  python3 -m venv --system-site-packages .maxx/python
fi
if ! "$python" -c 'import numpy, scipy, matplotlib' >/dev/null 2>&1; then
  "$python" -m pip --disable-pip-version-check install numpy scipy matplotlib
fi
"$python" - <<'PY'
import platform
import matplotlib
import numpy
import scipy

print(f"[ran] Python {platform.python_version()}, numpy {numpy.__version__}, "
      f"scipy {scipy.__version__}, matplotlib {matplotlib.__version__}")
PY
"$python" scripts/maxx/weather.py

{
  printf 'export PATH=%q:"$PATH"\n' "$PWD/.maxx/python/bin:$PWD/.maxx/energyplus"
  printf 'export XDG_CACHE_HOME=%q MPLCONFIGDIR=%q\n' "$XDG_CACHE_HOME" "$MPLCONFIGDIR"
} > .maxx/activate
if timeout --kill-after=5s 1190s bash scripts/maxx/setup-openfoam.sh; then
  printf 'source %q\n' "$PWD/.maxx/openfoam.env" >> .maxx/activate
  echo '[ran] OpenFOAM meshing tools and buoyantPimpleFoam started.'
else
  result=$?
  echo "[ran] OpenFOAM setup skipped (exit $result). The Python fallback is available." >&2
fi
echo '[design] In a new shell, run source .maxx/activate from the checkout.'
