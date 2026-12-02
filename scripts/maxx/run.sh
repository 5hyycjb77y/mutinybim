#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

case "${1-}" in
  "") ;;
  --fresh) export MAXX_FORCE_RUN=1 ;;
  *) echo 'Usage: npm run maxx:polar-vortex [-- --fresh]' >&2; exit 2 ;;
esac
mkdir -p .maxx maxx-out
export MPLCONFIGDIR="$PWD/.maxx/matplotlib"
export PYTHONDONTWRITEBYTECODE=1
export npm_config_cache="${npm_config_cache:-$PWD/.maxx/npm-cache}"

if ! node -e 'require.resolve("tsx"); require.resolve("@permitzip/bim-pack-thermal")' 2>/dev/null; then
  npm ci --no-audit --no-fund
fi
bash scripts/maxx-setup.sh
python_bin=python3
if ! python3 -c 'import matplotlib' 2>/dev/null; then
  python3 -m venv .maxx/plot-venv
  python_bin=.maxx/plot-venv/bin/python
  "$python_bin" -m pip --disable-pip-version-check install 'matplotlib==3.10.8'
fi

echo 'Building Station 0, auditing its boundaries and sweeping both doors'
npm run example -- station-0 --out .maxx
node --import tsx scripts/maxx/inspect.ts
node --import tsx scripts/maxx/doors.ts
node --import tsx scripts/maxx/compile.ts
echo 'Running EnergyPlus sizing, the closed reference and the call cases'
"$python_bin" scripts/maxx/sizing.py
"$python_bin" scripts/maxx/simulate.py calls
echo 'Running the pressure network, timestep checks and sensitivity cases'
"$python_bin" scripts/maxx/airflow_network.py
"$python_bin" scripts/maxx/simulate.py checks
"$python_bin" scripts/maxx/validation.py
"$python_bin" scripts/maxx/wind.py
"$python_bin" scripts/maxx/charts.py
"$python_bin" scripts/maxx/report.py
echo 'Station 0 complete. Open REPORT.md and maxx-out/.'
