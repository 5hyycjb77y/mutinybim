#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

usable() {
  local tool
  for tool in blockMesh checkMesh buoyantPimpleFoam; do
    command -v "$tool" >/dev/null && "$tool" -help >/dev/null || return 1
  done
}

env_file=.maxx/openfoam.env
if [[ -r $env_file ]] && (source "$env_file" && usable); then
  exit 0
fi
if [[ -z ${WM_PROJECT_DIR:-} && -r /usr/share/openfoam/etc/controlDict ]]; then
  export WM_PROJECT_DIR=/usr/share/openfoam
fi
if usable; then
  printf 'export WM_PROJECT_DIR=%q\n' "${WM_PROJECT_DIR:-}" > "$env_file"
  exit 0
fi

# Keep APT's signed indexes, downloads and extracted files inside this checkout.
prefix=$(mktemp -d "$PWD/.maxx/openfoam.XXXXXXXX")
trap 'rm -rf -- "$prefix"' EXIT
apt_cache="$prefix/apt"
mkdir -p "$apt_cache"/{lists,archives}/partial
printf '%s\n' '#clear APT::Update::Post-Invoke;' '#clear APT::Update::Post-Invoke-Success;' > "$apt_cache/local.conf"
apt_options=(-c "$apt_cache/local.conf" -o "Dir::State::lists=$apt_cache/lists"
  -o "Dir::Cache=$apt_cache" -o "Dir::Cache::archives=$apt_cache/archives"
  -o Acquire::Languages=none -o APT::Update::Error-Mode=any)
apt-get "${apt_options[@]}" update
apt-get "${apt_options[@]}" -o Debug::NoLocking=1 --download-only --assume-yes --no-install-recommends install openfoam
for archive in "$apt_cache"/archives/*.deb; do
  dpkg-deb -x "$archive" "$prefix"
done

multiarch=$(python3 -c 'import sysconfig; print(sysconfig.get_config_var("MULTIARCH"))')
lib="$prefix/usr/lib"
{
  printf 'export PATH=%q:"$PATH"\n' "$prefix/usr/bin"
  printf 'export LD_LIBRARY_PATH=%q${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}\n' "$lib:$lib/$multiarch"
  printf 'export WM_PROJECT_DIR=%q\n' "$prefix/usr/share/openfoam"
  printf 'export FOAM_ETC="$WM_PROJECT_DIR/etc"\n'
  printf 'export FOAM_LIBBIN=%q FOAM_APPBIN=%q\n' "$lib" "$prefix/usr/bin"
} > "$prefix/activate"
source "$prefix/activate"
usable
trap - EXIT
mv "$prefix/activate" "$env_file"
