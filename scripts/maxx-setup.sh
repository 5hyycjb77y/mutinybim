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
weather=CAN_SK_Saskatoon-Diefenbaker.Intl.AP.718660_TMYx.2009-2023
fetch "https://climate.onebuilding.org/WMO_Region_4_North_and_Central_America/CAN_Canada/SK_Saskatchewan/$weather.zip" .maxx/cache/prairie.zip 3c9a741d81117ede8639c2d4be86254bdbc37ebf3d7e170b390794911e2c4352
unzip -p .maxx/cache/prairie.zip "$weather.epw" > .maxx/weather/prairie.epw
echo 'a038264d7bb9ae4891c790e60f12ddee05cb43a171ad7e993ab26f58fe1431d5  .maxx/weather/prairie.epw' | sha256sum -c -
python3 scripts/maxx/weather.py
