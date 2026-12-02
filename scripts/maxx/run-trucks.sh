#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

export PYTHONDONTWRITEBYTECODE=1
export npm_config_cache="${npm_config_cache:-$PWD/.maxx/npm-cache}"
if ! node -e 'require.resolve("tsx"); require.resolve("@permitzip/bim-pack-thermal")' 2>/dev/null; then
  npm ci --no-audit --no-fund
fi
bash scripts/maxx-setup.sh
npm run example -- station-0 --out .maxx
node --import tsx scripts/maxx/inspect.ts
node --import tsx scripts/maxx/doors.ts
node --import tsx scripts/maxx/compile.ts
python3 scripts/maxx/sizing.py
python3 scripts/maxx/station0_trucks.py "$@"
