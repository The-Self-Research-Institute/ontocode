#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "usage: $0 <highest allowed macOS, e.g. 14.0> <folder or app>..." >&2
  exit 2
fi

max="$1"
shift
IFS=. read -r max_major max_minor _ <<< "$max.0.0"

checked=0
highest="0.0"
too_new=""

newer() {
  local a_major a_minor b_major b_minor
  IFS=. read -r a_major a_minor _ <<< "$1.0.0"
  IFS=. read -r b_major b_minor _ <<< "$2.0.0"
  [ "$a_major" -gt "$b_major" ] || { [ "$a_major" -eq "$b_major" ] && [ "$a_minor" -gt "$b_minor" ]; }
}

while IFS= read -r -d '' f; do
  desc=$(file -b "$f")
  [[ "$desc" == *Mach-O* ]] || continue
  mins=$( { otool -arch all -l "$f" 2>/dev/null || true; } | awk '
    /cmd LC_BUILD_VERSION/ { s = 1; next }
    /cmd LC_VERSION_MIN_MACOSX/ { s = 2; next }
    /cmd / { s = 0 }
    s == 1 && $1 == "minos" { print $2 }
    s == 2 && $1 == "version" { print $2 }')
  [ -n "$mins" ] || continue
  checked=$((checked + 1))
  while IFS= read -r m; do
    if newer "$m" "$highest"; then highest="$m"; fi
    if newer "$m" "$max_major.$max_minor"; then too_new="$too_new"$'\n'"  $m  $f"; fi
  done <<< "$mins"
done < <(find "$@" -type f -print0)

if [ "$checked" -eq 0 ]; then
  echo "::error::No Mac programs or libraries found under $*"
  exit 1
fi
if [ -n "$too_new" ]; then
  echo "::error::These need a newer macOS than $max:$too_new"
  exit 1
fi
echo "Checked $checked Mac programs and libraries: the newest macOS any of them needs is $highest (allowed: $max)"
