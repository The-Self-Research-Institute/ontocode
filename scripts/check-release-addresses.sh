#!/usr/bin/env bash

set -uo pipefail

usage() {
  echo "Usage: $0 --target prod|dev [--dev-host HOST] [--prod-host HOST] PATH..." >&2
  echo "  PATH: build folder, app.asar, .js/.env/.yml file, .vsix/.zip, .deb or .AppImage" >&2
  exit 2
}

host_of() {
  local u="${1#*://}"
  u="${u%%/*}"
  u="${u%%:*}"
  echo "$u" | tr '[:upper:]' '[:lower:]'
}

TARGET=""
DEV_HOST="$(host_of "${DEV_API_BASE:-https://ontocodedevapi.selfresearch.org}")"
PROD_HOST="$(host_of "${API_BASE:-https://ontocodeapi.selfresearch.org}")"
PATHS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift; shift ;;
    --dev-host) DEV_HOST="$(host_of "${2:-}")"; shift; shift ;;
    --prod-host) PROD_HOST="$(host_of "${2:-}")"; shift; shift ;;
    -h|--help) usage ;;
    *) PATHS+=("$1"); shift ;;
  esac
done

[[ "$TARGET" == "prod" || "$TARGET" == "dev" ]] || { echo "ERROR: --target must be prod or dev" >&2; usage; }
[[ ${#PATHS[@]} -gt 0 ]] || { echo "ERROR: nothing to check" >&2; usage; }
[[ -n "$DEV_HOST" && -n "$PROD_HOST" && "$DEV_HOST" != "$PROD_HOST" ]] || {
  echo "ERROR: dev host '$DEV_HOST' and prod host '$PROD_HOST' must be set and different" >&2
  exit 2
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

ROOTS=()
n=0
for p in "${PATHS[@]}"; do
  if [[ ! -e "$p" ]]; then
    echo "ERROR: $p does not exist" >&2
    exit 2
  fi
  n=$((n + 1))
  out="$WORK/unpacked-$n"
  case "$p" in
    *.vsix|*.zip)
      mkdir -p "$out"
      unzip -q -o "$p" -d "$out" || { echo "ERROR: cannot unpack $p (needs unzip)" >&2; exit 2; }
      ROOTS+=("$out")
      ;;
    *.deb)
      mkdir -p "$out"
      dpkg-deb -x "$p" "$out" || { echo "ERROR: cannot unpack $p (needs dpkg-deb)" >&2; exit 2; }
      ROOTS+=("$out")
      ;;
    *.AppImage)
      mkdir -p "$out"
      abs="$(cd "$(dirname "$p")" && pwd)/$(basename "$p")"
      if [[ ! -x "$abs" ]] || ! (cd "$out" && "$abs" --appimage-extract >/dev/null 2>&1); then
        echo "ERROR: cannot unpack $p on this machine; check the *-unpacked folder it was built from instead" >&2
        exit 2
      fi
      ROOTS+=("$out/squashfs-root")
      ;;
    *) ROOTS+=("$p") ;;
  esac
done

CONFIG="$WORK/config.txt"
: > "$CONFIG"
grep -r -a -o -H -E "IS_WEB_EXTENSION[\"']?:(!0|true),[^}]*" "${ROOTS[@]}" >> "$CONFIG" 2>/dev/null
grep -r -a -H -E "^[[:space:]]*(VITE_)?CLOUD_(GATEWAY|EDITOR|PLUGIN)_URL[[:space:]]*=" "${ROOTS[@]}" >> "$CONFIG" 2>/dev/null
grep -r -a -o -H -E "\{gateway:\"[^\"]*\",editor:\"[^\"]*\",plugin:\"[^\"]*\"\}" "${ROOTS[@]}" >> "$CONFIG" 2>/dev/null
while IFS= read -r -d '' f; do
  grep -a -H -E "^[[:space:]]*url:" "$f" >> "$CONFIG"
done < <(find "${ROOTS[@]}" -name app-update.yml -print0 2>/dev/null)

FAIL=0
if [[ "$TARGET" == "prod" ]]; then
  hits="$(grep -r -a -l -F -e "$DEV_HOST" -e ontocodedevapi "${ROOTS[@]}")"
  rc=$?
  if [[ $rc -gt 1 ]]; then
    echo "FAIL: could not scan ${ROOTS[*]} for the dev address (grep exit $rc)" >&2
    FAIL=1
  fi
  if [[ -n "$hits" ]]; then
    echo "FAIL: production build contains the dev address ($DEV_HOST) in:" >&2
    echo "$hits" | sed 's/^/  /' >&2
    FAIL=1
  fi
  bad="$(tr '[:upper:]' '[:lower:]' < "$CONFIG" | grep -F -e "$DEV_HOST" -e ontocodedevapi -e localhost -e 127.0.0.1)"
  if [[ -n "$bad" ]]; then
    echo "FAIL: production gateway config points to a dev or local address:" >&2
    echo "$bad" | cut -c1-300 | sed 's/^/  /' >&2
    FAIL=1
  fi
else
  bad="$(tr '[:upper:]' '[:lower:]' < "$CONFIG" | grep -F -e "$PROD_HOST")"
  if [[ -n "$bad" ]]; then
    echo "FAIL: dev build gateway config points to production ($PROD_HOST):" >&2
    echo "$bad" | cut -c1-300 | sed 's/^/  /' >&2
    FAIL=1
  fi
fi

checked="$(wc -l < "$CONFIG" | tr -d ' ')"
if [[ $FAIL -eq 0 ]]; then
  echo "OK: $TARGET build has no forbidden addresses ($checked gateway config value(s) checked in ${PATHS[*]})"
fi
exit $FAIL
