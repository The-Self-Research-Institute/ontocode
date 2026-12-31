#!/usr/bin/env bash

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f "$ROOT/.env.deploy" ]]; then
  # shellcheck disable=SC1091
  source "$ROOT/.env.deploy"
fi

export BUILD_PLATFORMS="${BUILD_PLATFORMS:-linux/amd64}"

DESKTOP_BUILD_LOCK="$ROOT/.desktop-build.lock"

usage() {
  cat <<'USAGE'
Usage: deploy-coretopia-release.sh --mode dev|prod|all --changes <service,...>|all --platform <web,vscode,windows,linux,mac>|all [options]
  --remote-build        build web images / Linux installers on the server over SSH
  --build-host dev|prod Linux --remote-build only: build on this host, upload to --mode's API
  --linux-only x64,arm64,flatpak
  --upload-only         Linux --remote-build: upload what is already built
  --include-db          also (re)start postgres; without it postgres is never touched
  --dry-run             print what would happen and exit
USAGE
  exit "${1:-0}"
}

ALL_SERVICES=(fuseki graphdb auth gateway editor reasoner-worker swrl plugin plugin-init web)

DEFAULT_ALL_SERVICES=(auth gateway editor reasoner-worker swrl plugin plugin-init web)
ALL_PLATFORMS=(web vscode windows linux mac)

EC2_DIR="${EC2_DIR:-}"

MODE_ARG=""
CHANGES_ARG=""
PLATFORM_ARG=""
LINUX_ONLY_ARG=""
REMOTE_BUILD_ARG=0
UPLOAD_ONLY_ARG=0
INCLUDE_DB_ARG=0
DRY_RUN_ARG=0
BUILD_HOST_ARG=""
REMOTE_BUILD_SUPPORTED=("${DEFAULT_ALL_SERVICES[@]}")

declare -A COMPOSE_SERVICE_NAME=(
  [auth]=auth [gateway]=gateway [editor]=owl-editor [reasoner-worker]=reasoner-worker
  [swrl]=swrl-service [plugin]=plugin-service [plugin-init]=plugin-init [web]=webapp
)
declare -A CONTAINER_NAME=(
  [auth]=ontocode-auth [gateway]=ontocode-gateway [editor]=ontocode-editor
  [reasoner-worker]=ontocode-reasoner-worker [swrl]=ontocode-swrl [plugin]=ontocode-plugin
  [plugin-init]=ontocode-plugin-init [web]=ontocode-web
)
declare -A REMOTE_BUILD_DOCKERFILE=(
  [auth]=Dockerfile.auth [gateway]=Dockerfile.gateway [editor]=Dockerfile.editor
  [reasoner-worker]=Dockerfile.reasoner-worker [swrl]=Dockerfile.swrl
  [plugin]=Dockerfile.plugin [plugin-init]=Dockerfile.plugin-init [web]=Dockerfile.webapp
)

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage 0 ;;
    --mode) shift; MODE_ARG="${1:-}"; shift ;;
    --changes|--deploy) shift; CHANGES_ARG="${1:-}"; shift ;;
    --platform) shift; PLATFORM_ARG="${1:-}"; shift ;;
    --linux-only) shift; LINUX_ONLY_ARG="${1:-}"; shift ;;
    --remote-build) REMOTE_BUILD_ARG=1; shift ;;
    --upload-only) UPLOAD_ONLY_ARG=1; shift ;;
    --include-db) INCLUDE_DB_ARG=1; shift ;;
    --dry-run) DRY_RUN_ARG=1; shift ;;
    --build-host) shift; BUILD_HOST_ARG="${1:-}"; shift ;;
    *) echo "Unknown arg: $1" >&2; usage 1 ;;
  esac
done

[[ -n "$MODE_ARG" ]]     || { echo "ERROR: --mode dev|prod|all is required" >&2; usage 1; }
[[ -n "$CHANGES_ARG" ]]  || { echo "ERROR: --changes|--deploy <service,...>|all is required" >&2; usage 1; }
[[ -n "$PLATFORM_ARG" ]] || { echo "ERROR: --platform <web,vscode,windows,linux,mac>|all is required" >&2; usage 1; }

case "$MODE_ARG" in
  all)  MODES=(dev prod) ;;
  dev|prod) MODES=("$MODE_ARG") ;;
  *) echo "ERROR: --mode must be dev, prod, or all" >&2; usage 1 ;;
esac

if [[ "$CHANGES_ARG" == "all" ]]; then
  SERVICES=("${DEFAULT_ALL_SERVICES[@]}")
else
  IFS=',' read -ra SERVICES <<< "$CHANGES_ARG"
  for s in "${SERVICES[@]}"; do
    if [[ ! " ${ALL_SERVICES[*]} " == *" $s "* ]]; then
      echo "ERROR: unknown service '$s' in --changes (known: ${ALL_SERVICES[*]})" >&2
      exit 1
    fi
  done
fi

if [[ $REMOTE_BUILD_ARG -eq 1 ]]; then
  for s in "${SERVICES[@]}"; do
    if [[ ! " ${REMOTE_BUILD_SUPPORTED[*]} " == *" $s "* ]]; then
      echo "ERROR: --remote-build only supports these services today: ${REMOTE_BUILD_SUPPORTED[*]} (got '$s')" >&2
      exit 1
    fi
  done
fi

if [[ "$PLATFORM_ARG" == "all" ]]; then
  PLATFORMS=("${ALL_PLATFORMS[@]}")
else
  IFS=',' read -ra PLATFORMS <<< "$PLATFORM_ARG"
  for p in "${PLATFORMS[@]}"; do
    if [[ ! " ${ALL_PLATFORMS[*]} " == *" $p "* ]]; then
      echo "ERROR: unknown platform '$p' in --platform (known: ${ALL_PLATFORMS[*]})" >&2
      exit 1
    fi
  done
fi

declare -A REG VER HOST API CFLAGS VSIXFILE SSHKEY DIR

resolve_mode() {
  local m="$1"
  case "$m" in
    dev)
      REG[dev]="${DEV_REGISTRY:-ontocode}"
      VER[dev]="${DEV_VERSION:-dev}"
      HOST[dev]="${DEV_EC2_HOST:?Set DEV_EC2_HOST (dev SSH target, e.g. ubuntu@1.2.3.4)}"
      API[dev]="${DEV_API_BASE:?Set DEV_API_BASE (dev API URL, e.g. https://dev-api.example.com)}"
      CFLAGS[dev]="-f docker-compose.de.ec2.yml "
      VSIXFILE[dev]=".env.dev-release"
      SSHKEY[dev]="${DEV_SSH_KEY:-}"
      DIR[dev]="${DEV_EC2_DIR:-${EC2_DIR:-/home/ubuntu/ontocode}}"
      ;;
    prod)
      REG[prod]="${PROD_REGISTRY:-ontocode}"
      VER[prod]="${PROD_VERSION:-latest}"
      HOST[prod]="${EC2_HOST:?Set EC2_HOST (prod SSH target)}"
      API[prod]="${API_BASE:-https://ontocodeapi.selfresearch.org}"
      CFLAGS[prod]="-f docker-compose.production.yml -f docker-compose.r6i-xlarge.yml "
      VSIXFILE[prod]=".env.prod-release"
      SSHKEY[prod]="${PROD_SSH_KEY:-}"
      DIR[prod]="${PROD_EC2_DIR:-${EC2_DIR:-/opt/ontocode}}"
      ;;
  esac
}
for m in "${MODES[@]}"; do resolve_mode "$m"; done

if [[ -n "$BUILD_HOST_ARG" ]]; then
  case "$BUILD_HOST_ARG" in
    dev|prod) ;;
    *) echo "ERROR: --build-host must be dev or prod" >&2; exit 1 ;;
  esac
  if [[ $REMOTE_BUILD_ARG -ne 1 || " ${PLATFORMS[*]} " != *" linux "* ]]; then
    echo "ERROR: --build-host only applies to --platform linux --remote-build" >&2
    exit 1
  fi
  [[ -n "${HOST[$BUILD_HOST_ARG]:-}" ]] || resolve_mode "$BUILD_HOST_ARG"
fi

linux_build_host() {
  echo "${BUILD_HOST_ARG:-$1}"
}

linux_build_dir() {
  local m="$1" bh
  bh="$(linux_build_host "$m")"
  if [[ "$bh" == "$m" ]]; then
    echo "${DIR[$bh]}/desktop-build"
  else
    echo "${DIR[$bh]}/desktop-build-$m"
  fi
}

ssh_opts_for() {
  local m="$1"
  SSH_OPTS=(-o BatchMode=yes)
  RSYNC_RSH="ssh -o BatchMode=yes"
  if [[ -n "${SSHKEY[$m]}" ]]; then
    if [[ ! -f "${SSHKEY[$m]}" ]]; then
      echo "ERROR: ${m^^}_SSH_KEY is set to '${SSHKEY[$m]}' but that file doesn't exist on this host" >&2
      return 1
    fi
    SSH_OPTS+=(-i "${SSHKEY[$m]}")
    RSYNC_RSH="ssh -o BatchMode=yes -i ${SSHKEY[$m]}"
  fi
}

compose_up_list() {
  local s
  UP_SERVICES=()
  for s in "${SERVICES[@]}"; do
    [[ "${COMPOSE_SERVICE_NAME[$s]:-$s}" == "postgres" ]] && continue
    UP_SERVICES+=("${COMPOSE_SERVICE_NAME[$s]:-$s}")
  done
  [[ $INCLUDE_DB_ARG -eq 1 ]] && UP_SERVICES+=(postgres)
}

guard_host_args() {
  GUARD_ARGS=()
  [[ -n "${API[dev]:-${DEV_API_BASE:-}}" ]] && GUARD_ARGS+=(--dev-host "${API[dev]:-$DEV_API_BASE}")
  [[ -n "${API[prod]:-${API_BASE:-}}" ]] && GUARD_ARGS+=(--prod-host "${API[prod]:-$API_BASE}")
}

write_webview_env() {
  local m="$1" api_base="$2" out="$3"
  {
    echo "# Generated by deploy-coretopia-release.sh --mode $m — do not edit by hand"
    echo "VITE_CLOUD_GATEWAY_URL=$api_base"
    echo "VITE_CLOUD_EDITOR_URL=$api_base"
    echo "VITE_CLOUD_PLUGIN_URL=$api_base:8087"
  } > "$out"
}

check_release_addresses() {
  local m="$1"; shift
  guard_host_args
  bash "$ROOT/scripts/check-release-addresses.sh" --target "$m" "${GUARD_ARGS[@]}" "$@"
}

echo "============================================"
echo " OntoCode release"
echo " Modes     : ${MODES[*]}"
echo " Services  : ${SERVICES[*]}"
echo " Platforms : ${PLATFORMS[*]}"
echo " BUILD_PLATFORMS : $BUILD_PLATFORMS  (docker buildx; override to add arm64)"
if [[ "$MODE_ARG" == "all" ]]; then
  echo " NOTE: --mode all — dev and prod branches run in parallel, no dev-first gate."
fi
echo "============================================"
echo ""

print_plan() {
  local m p bh
  for m in "${MODES[@]}"; do
    for p in "${PLATFORMS[@]}"; do
      echo "[dry-run] $m-$p"
      case "$p" in
        web)
          compose_up_list
          echo "  host          : ${HOST[$m]}:${DIR[$m]}"
          echo "  compose files : ${CFLAGS[$m]}"
          echo "  image tag     : ${REG[$m]}/<service>:${VER[$m]}"
          echo "  api base      : ${API[$m]}"
          if [[ $REMOTE_BUILD_ARG -eq 1 ]]; then
            echo "  build on host : $(for s in "${SERVICES[@]}"; do printf '%s ' "${COMPOSE_SERVICE_NAME[$s]:-$s}"; done)"
            echo "  compose backup: docker-compose.*.yml -> <name>.bak-<UTC> (keep 5)"
          fi
          echo "  up command    : docker compose up -d --no-deps ${UP_SERVICES[*]}"
          echo "  postgres      : $([[ $INCLUDE_DB_ARG -eq 1 ]] && echo included || echo 'not touched')"
          echo "  afterwards    : docker restart ontocode-gateway, wait until healthy"
          ;;
        linux)
          if [[ $REMOTE_BUILD_ARG -eq 1 ]]; then
            bh="$(linux_build_host "$m")"
            echo "  build host    : $bh (${HOST[$bh]})"
            echo "  build dir     : $(linux_build_dir "$m")"
          else
            echo "  build host    : this machine"
          fi
          echo "  api base      : ${API[$m]} (webview URLs and upload target)"
          echo "  update host   : ${API[$m]#https://}"
          echo "  targets       : ${LINUX_ONLY_ARG:-x64,arm64,flatpak}"
          ;;
        *)
          echo "  api base      : ${API[$m]}"
          echo "  update host   : ${API[$m]#https://}"
          ;;
      esac
      echo "  address check : --target $m before any upload or start"
    done
  done
}

if [[ $DRY_RUN_ARG -eq 1 ]]; then
  print_plan
  echo "[dry-run] nothing was built, copied or deployed"
  exit 0
fi

# shellcheck disable=SC1091
source "$ROOT/scripts/check-jdk-prereqs.sh"
_wsl_flags=()
for p in "${PLATFORMS[@]}"; do
  case "$p" in
    web) [[ $REMOTE_BUILD_ARG -eq 1 ]] || _wsl_flags+=(--web) ;;
    linux) [[ $REMOTE_BUILD_ARG -eq 1 ]] || _wsl_flags+=(--desktop) ;;
    windows|mac) _wsl_flags+=(--desktop) ;;
    vscode) _wsl_flags+=(--vscode) ;;
  esac
done
if [[ ${#_wsl_flags[@]} -eq 0 ]]; then
  : # every requested platform is handled by --remote-build — no local WSL/Docker/JDK needed.
  # (check-wsl-prereqs.sh defaults to checking everything when called with no --web/--desktop/
  # --vscode flags, so it must not be invoked at all here, not just with an empty flag list.)
elif [[ -x "$ROOT/scripts/check-wsl-prereqs.sh" ]] || [[ -f "$ROOT/scripts/check-wsl-prereqs.sh" ]]; then

  export PATH="/usr/local/bin:/usr/bin:/bin:${PATH}"

  bash "$ROOT/scripts/check-wsl-prereqs.sh" "${_wsl_flags[@]}" --auto-install || exit 1
else
  _needs_host_jdk=0
  for p in "${PLATFORMS[@]}"; do
    case "$p" in windows|linux|mac) _needs_host_jdk=1 ;; esac
  done
  if [[ $_needs_host_jdk -eq 1 ]]; then
    require_jdk_prereqs
  else
    require_jdk_prereqs_soft || true
  fi
fi
echo ""

RUN_TS="$(date +%Y_%m_%d_%H_%M)"
LOG_DIR="$ROOT/.deploy-app/$RUN_TS"
mkdir -p "$LOG_DIR"
DEPLOY_START_SHA="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null)"
DEPLOY_START_BRANCH="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null)"
echo "[progress] deploying commit ${DEPLOY_START_SHA:-unknown} on branch ${DEPLOY_START_BRANCH:-unknown}"
echo "[progress] logs: $LOG_DIR"
declare -A BRANCH_PID

require_remote_postgres_password() {
  local m="$1"
  shift
  if ! ssh "$@" "${HOST[$m]}" "cd '${DIR[$m]}' && grep -Eq '^POSTGRES_PASSWORD=.+' .env"; then
    echo "ERROR: POSTGRES_PASSWORD is not set in ${DIR[$m]}/.env on ${HOST[$m]}. Add it (openssl rand -base64 24) before deploying." >&2
    return 1
  fi
}

COMPOSE_FILES=(docker-compose.remote-build.yml docker-compose.de.ec2.yml docker-compose.production.yml docker-compose.r6i-xlarge.yml)

postgres_identity() {
  local m="$1"; shift
  ssh "$@" "${HOST[$m]}" "docker inspect -f '{{.Id}} {{.State.StartedAt}}' ontocode-postgres 2>/dev/null || echo missing"
}

verify_postgres_untouched() {
  local m="$1" before="$2"; shift 2
  [[ $INCLUDE_DB_ARG -eq 1 ]] && return 0
  local after
  after="$(postgres_identity "$m" "$@")"
  if [[ "$before" != "$after" ]]; then
    echo "ERROR: ontocode-postgres changed during the deploy (before: $before, after: $after)" >&2
    return 1
  fi
  echo "[progress][$m-web] ontocode-postgres untouched ($after)"
}

check_image_tags() {
  local m="$1"; shift
  local names=() mixed=() s out name image
  for s in "${DEFAULT_ALL_SERVICES[@]}"; do
    [[ " ${SERVICES[*]} " == *" $s "* ]] && continue
    names+=("${CONTAINER_NAME[$s]}")
  done
  [[ ${#names[@]} -eq 0 ]] && return 0
  out="$(ssh "$@" "${HOST[$m]}" "for c in ${names[*]}; do docker inspect -f '{{.Name}} {{.Config.Image}}' \$c 2>/dev/null; done; true")" || return 1
  while read -r name image; do
    [[ -z "$name" ]] && continue
    name="${name#/}"
    [[ "$image" == "${REG[$m]}/$name:${VER[$m]}" ]] || mixed+=("$name runs $image")
  done <<< "$out"
  [[ ${#mixed[@]} -eq 0 ]] && return 0
  echo "[progress][$m-web] services left out of this deploy run another image than ${REG[$m]}/<name>:${VER[$m]}:"
  printf '    %s\n' "${mixed[@]}"
  if [[ "$m" == "prod" ]]; then
    echo "ERROR: prod would run mixed image tags. Add those services to --changes (or use --changes all) so every image is :${VER[$m]}." >&2
    return 1
  fi
}

backup_remote_compose_files() {
  local m="$1"; shift
  ssh "$@" "${HOST[$m]}" "cd '${DIR[$m]}' && ts=\$(date -u +%Y%m%dT%H%M%SZ) && for f in ${COMPOSE_FILES[*]}; do
      [ -f \"\$f\" ] || continue
      cp -p \"\$f\" \"\$f.bak-\$ts\" || exit 1
      echo \"[progress][$m-web] saved \$f.bak-\$ts\"
      ls -1 \"\$f\".bak-20[0-9][0-9][0-1][0-9][0-3][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z 2>/dev/null | sort -r | tail -n +6 | xargs -r rm -f --
    done"
}

restart_gateway_and_wait() {
  local m="$1"; shift
  echo "[progress][$m-web] $(date '+%H:%M:%S') restarting ontocode-gateway"
  ssh "$@" "${HOST[$m]}" 'docker restart ontocode-gateway >/dev/null || exit 1
    s=unknown
    for i in $(seq 1 40); do
      s=$(docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}" ontocode-gateway)
      [ "$s" = healthy ] && break
      sleep 3
    done
    echo "gateway: $s"
    [ "$s" = healthy ] || [ "$s" = running ]' || {
    echo "ERROR: ontocode-gateway did not come back healthy on ${HOST[$m]}" >&2
    return 1
  }
}

compose_up_and_check() {
  local m="$1" extra_files="$2" up_flags="$3"; shift 3
  local pg_before
  compose_up_list
  pg_before="$(postgres_identity "$m" "$@")"
  echo "[progress][$m-web] docker compose up -d --no-deps $up_flags${UP_SERVICES[*]}"
  ssh "$@" "${HOST[$m]}" \
    "cd '${DIR[$m]}' && DOCKER_REGISTRY=${REG[$m]} VERSION=${VER[$m]} docker compose ${CFLAGS[$m]}${extra_files}up -d --no-deps $up_flags${UP_SERVICES[*]} && docker compose ${CFLAGS[$m]}ps" || return 1
  verify_postgres_untouched "$m" "$pg_before" "$@" || return 1
  restart_gateway_and_wait "$m" "$@" || return 1
}

branch_web() {
  local m="$1"
  ssh_opts_for "$m" || return 1
  local ssh_opts=("${SSH_OPTS[@]}")
  if [[ " ${SERVICES[*]} " == *" web "* ]]; then
    local webapp_env="$ROOT/ontology-vscode-extension/webview-src/.env.production"
    write_webview_env "$m" "${API[$m]}" "$webapp_env"
    check_release_addresses "$m" "$webapp_env" || return 1
  fi
  echo "[progress][$m-web] SSH → ${HOST[$m]} (${DIR[$m]}) pre-checks"
  require_remote_postgres_password "$m" "${ssh_opts[@]}" || return 1
  check_image_tags "$m" "${ssh_opts[@]}" || return 1
  echo "[progress][$m-web] $(date '+%H:%M:%S') START image build+push"
  echo "[progress][$m-web] registry=${REG[$m]} version=${VER[$m]}"
  echo "[progress][$m-web] services=${SERVICES[*]}"
  echo "[progress][$m-web] BUILD_PLATFORMS=$BUILD_PLATFORMS"
  BUILD_PLATFORMS="$BUILD_PLATFORMS" ./build-and-push.sh "${REG[$m]}" "${VER[$m]}" "${SERVICES[@]}" || return 1
  echo "[progress][$m-web] $(date '+%H:%M:%S') images pushed OK — starting SSH deploy"
  compose_up_and_check "$m" "" "--pull always " "${ssh_opts[@]}" || return 1
  echo "[progress][$m-web] $(date '+%H:%M:%S') DONE deploy"
}

# Builds the image on the target host instead of locally + pushing to a registry.
# Only for services with a small, known Dockerfile build context (see
# REMOTE_BUILD_SUPPORTED and docker-compose.remote-build.yml) — avoids local
# buildx/dockerd entirely, at the cost of running the build on the target box.
branch_web_remote_build() {
  local m="$1"
  ssh_opts_for "$m" || return 1
  local ssh_opts=("${SSH_OPTS[@]}")
  local rsync_rsh="$RSYNC_RSH"

  local compose_services=() dockerfiles=() s
  for s in "${SERVICES[@]}"; do
    compose_services+=("${COMPOSE_SERVICE_NAME[$s]}")
    dockerfiles+=("${REMOTE_BUILD_DOCKERFILE[$s]}")
  done

  local rsync_paths=(pom.xml checkstyle.xml checkstyle-suppressions.xml .dockerignore shared/ \
    ontology-auth/pom.xml ontology-auth/src/ \
    ontology-gateway/pom.xml ontology-gateway/src/ \
    ontology-editor/pom.xml ontology-editor/src/ \
    ontology-swrl/pom.xml ontology-swrl/src/ \
    ontology-plugin-service/pom.xml ontology-plugin-service/src/ \
    ontology-reasoner-worker/pom.xml ontology-reasoner-worker/src/ \
    licenses/ \
    "${dockerfiles[@]}" "${COMPOSE_FILES[@]}" \
    fuseki-config.ttl scripts/check-release-addresses.sh)
  local webapp_env=""
  if [[ " ${SERVICES[*]} " == *" web "* ]]; then
    webapp_env="$(mktemp)"
    write_webview_env "$m" "${API[$m]}" "$webapp_env"
    check_release_addresses "$m" "$webapp_env" || { rm -f "$webapp_env"; return 1; }
    echo "[progress][$m-web] webview .env.production for this run → ${API[$m]}"
    rsync_paths+=(ontology-vscode-extension/package.json ontology-vscode-extension/webview-src/ plugins/ examples/ontology-demo-sandbox/paused/)
  fi
  if [[ " ${SERVICES[*]} " == *" plugin-init "* ]]; then
    rsync_paths+=(plugins/ scripts/package.json scripts/package-lock.json scripts/manage-plugins.js scripts/lib/)
  fi

  echo "[progress][$m-web] $(date '+%H:%M:%S') START remote build → ${HOST[$m]}:${DIR[$m]}"
  if [[ "${DEPLOY_RSYNC_DRY:-0}" != "1" ]]; then
    require_remote_postgres_password "$m" "${ssh_opts[@]}" || { rm -f "$webapp_env"; return 1; }
    check_image_tags "$m" "${ssh_opts[@]}" || { rm -f "$webapp_env"; return 1; }
    backup_remote_compose_files "$m" "${ssh_opts[@]}" || { echo "ERROR: could not back up compose files on ${HOST[$m]}" >&2; rm -f "$webapp_env"; return 1; }
  fi
  echo "[progress][$m-web] rsync build context (${SERVICES[*]})"
  # --delete only prunes inside the directory arguments (shared/, */src/, plugins/, webview-src/);
  # single files and the rest of the remote dir (compose volumes, .env, data) are never touched,
  # and the --exclude entries are kept on the remote because --delete-excluded is not used.
  local rsync_flags=(-azR --delete --itemize-changes)
  [[ "${DEPLOY_RSYNC_DRY:-0}" == "1" ]] && rsync_flags+=(-n)
  local rsync_log rsync_rc=0
  rsync_log=$(mktemp)
  rsync "${rsync_flags[@]}" -e "$rsync_rsh" \
    --exclude 'target' \
    --exclude '*.class' \
    --exclude 'node_modules' \
    --exclude '/ontology-vscode-extension/webview-src/.env.production' \
    "${rsync_paths[@]}" \
    "${HOST[$m]}:${DIR[$m]}/" > "$rsync_log" || rsync_rc=$?
  grep '^\*deleting' "$rsync_log" || true
  local deleted_count
  deleted_count=$(grep -c '^\*deleting' "$rsync_log" || true)
  rm -f "$rsync_log"
  if [[ $rsync_rc -eq 0 && -n "$webapp_env" && "${DEPLOY_RSYNC_DRY:-0}" != "1" ]]; then
    rsync -e "$rsync_rsh" "$webapp_env" "${HOST[$m]}:${DIR[$m]}/ontology-vscode-extension/webview-src/.env.production" || rsync_rc=$?
  fi
  [[ -n "$webapp_env" ]] && rm -f "$webapp_env"
  [[ $rsync_rc -eq 0 ]] || return 1
  echo "[progress][$m-web] rsync removed $deleted_count stale remote file(s)"
  if [[ "${DEPLOY_RSYNC_DRY:-0}" == "1" ]]; then
    echo "[progress][$m-web] DEPLOY_RSYNC_DRY=1 — dry run only, nothing synced or built"
    return 0
  fi

  echo "[progress][$m-web] $(date '+%H:%M:%S') rsync OK — building on remote: ${compose_services[*]}"
  ssh "${ssh_opts[@]}" "${HOST[$m]}" \
    "cd '${DIR[$m]}' && DOCKER_REGISTRY=${REG[$m]} VERSION=${VER[$m]} docker compose ${CFLAGS[$m]}-f docker-compose.remote-build.yml build ${compose_services[*]}" || return 1
  if [[ " ${SERVICES[*]} " == *" web "* ]]; then
    guard_host_args
    local guard_q=""
    [[ ${#GUARD_ARGS[@]} -gt 0 ]] && guard_q="$(printf '%q ' "${GUARD_ARGS[@]}")"
    echo "[progress][$m-web] checking addresses inside ${REG[$m]}/ontocode-web:${VER[$m]}"
    ssh "${ssh_opts[@]}" "${HOST[$m]}" "cd '${DIR[$m]}' && rm -rf .release-check && mkdir -p .release-check \
      && cid=\$(docker create ${REG[$m]}/ontocode-web:${VER[$m]}) && docker cp \$cid:/usr/share/nginx/html .release-check/html; rc=\$?; \
      [ -n \"\${cid:-}\" ] && docker rm \$cid >/dev/null; \
      [ \$rc -eq 0 ] && bash scripts/check-release-addresses.sh --target $m $guard_q.release-check/html; rc=\$?; rm -rf .release-check; exit \$rc" || {
      echo "ERROR: the built web image has the wrong addresses for $m — not starting it" >&2
      return 1
    }
  fi
  compose_up_and_check "$m" "-f docker-compose.remote-build.yml " "" "${ssh_opts[@]}" || return 1
  echo "[progress][$m-web] $(date '+%H:%M:%S') DONE remote build+deploy"
}

sanitize_path_for_linux_tools() {
  local cleaned="" part
  IFS=':' read -ra _parts <<< "${PATH:-}"
  for part in "${_parts[@]}"; do
    case "$part" in
      /mnt/[a-zA-Z]/*|"/mnt/"[a-zA-Z]/*) continue ;;
      *) cleaned="${cleaned:+$cleaned:}$part" ;;
    esac
  done
  export PATH="$cleaned"
}

ensure_linux_nodejs() {
  sanitize_path_for_linux_tools

  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    # shellcheck disable=SC1091
    source "$HOME/.nvm/nvm.sh"
  fi
  if [[ -x "$HOME/.local/share/fnm/fnm" ]]; then
    eval "$("$HOME/.local/share/fnm/fnm" env)"
  fi

  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "ERROR: No Linux Node.js/npm on PATH inside WSL." >&2
    echo "  Windows Node was on PATH (/mnt/...) and cannot build Linux packages." >&2
    echo "  Install Linux Node, then retry:" >&2
    echo "    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -" >&2
    echo "    sudo apt-get install -y nodejs" >&2
    echo "  Or: sudo apt-get install -y nodejs npm" >&2
    return 1
  fi

  local node_path npm_path
  node_path="$(command -v node)"
  npm_path="$(command -v npm)"
  case "$node_path" in
    /mnt/*)
      echo "ERROR: 'node' still resolves to Windows ($node_path)." >&2
      return 1
      ;;
  esac
  case "$npm_path" in
    /mnt/*)
      echo "ERROR: 'npm' still resolves to Windows ($npm_path)." >&2
      return 1
      ;;
  esac

  echo "[progress] using Linux node=$(node -v) npm=$(npm -v) ($node_path)"
}

host_desktop_platform() {
  case "$(uname -s)" in
    Darwin*)              echo mac ;;
    Linux*)               echo linux ;;
    MINGW*|MSYS*|CYGWIN*) echo win ;;
    *)                    echo linux ;;
  esac
}

is_wsl() {
  grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null
}

build_desktop() {
  local platform="$1" update_host="$2" api_base="$3"
  local webapp_env="$ROOT/ontology-vscode-extension/webview-src/.env.production"
  {
    echo "# Generated by deploy-coretopia-release.sh — do not edit by hand"
    echo "VITE_CLOUD_GATEWAY_URL=$api_base"
    echo "VITE_CLOUD_EDITOR_URL=$api_base"
    echo "VITE_CLOUD_PLUGIN_URL=$api_base:8087"
  } > "$webapp_env"
  echo "[progress][desktop] regenerated webview .env.production → $api_base"
  (
    flock -x 9
    cd "$ROOT/electron-app" && node scripts/build-desktop.js --plugins \
      && ONTOCODE_UPDATE_HOST="$update_host" npm run "dist:$platform"
  ) 9>"$DESKTOP_BUILD_LOCK"
}

build_desktop_win_via_windows_host() {
  local update_host="$1" api_base="$2"
  if ! command -v cmd.exe >/dev/null 2>&1 && ! command -v powershell.exe >/dev/null 2>&1; then
    echo "[progress][desktop] Windows host tools not available from WSL — skipping win installer"
    return 1
  fi
  local webapp_env="$ROOT/ontology-vscode-extension/webview-src/.env.production"
  {
    echo "# Generated by deploy-coretopia-release.sh — do not edit by hand"
    echo "VITE_CLOUD_GATEWAY_URL=$api_base"
    echo "VITE_CLOUD_EDITOR_URL=$api_base"
    echo "VITE_CLOUD_PLUGIN_URL=$api_base:8087"
  } > "$webapp_env"
  echo "[progress][desktop] regenerated webview .env.production → $api_base"
  local win_electron
  win_electron="$(wslpath -w "$ROOT/electron-app" 2>/dev/null)" || {
    echo "ERROR: wslpath failed for $ROOT/electron-app" >&2
    return 1
  }
  echo "[progress][desktop] Building Windows installer on Windows host..."
  echo "          path: $win_electron"

  # WSL interop mis-escapes argv containing \"..\" sequences when reconstructing the Windows
  # command line, so avoid embedding quoted paths in a cmd.exe/powershell.exe -Command string —
  # write a .bat with no nested quoting and invoke that instead.
  local bat_file="$ROOT/electron-app/.dist-win-build.bat"
  cat > "$bat_file" <<EOF
@echo off
set ONTOCODE_UPDATE_HOST=${update_host}
cd /d "${win_electron}"
call npm run dist:win
EOF
  local win_bat
  win_bat="$(wslpath -w "$bat_file")" || { echo "ERROR: wslpath failed for $bat_file" >&2; return 1; }

  local rc=0
  (
    flock -x 9
    if command -v cmd.exe >/dev/null 2>&1; then
      cmd.exe /c "$win_bat"
    else
      powershell.exe -NoProfile -Command "& '$win_bat'"
    fi
  ) 9>"$DESKTOP_BUILD_LOCK" || rc=1
  rm -f "$bat_file"
  return $rc
}

check_local_desktop_build() {
  local m="$1" dist="$ROOT/electron-app/dist-electron" items=() f
  while IFS= read -r -d '' f; do
    items+=("$f")
  done < <(find "$dist" -maxdepth 6 \( -name app.asar -o -name app-update.yml \) -print0 2>/dev/null)
  if [[ ${#items[@]} -eq 0 ]]; then
    echo "ERROR: no packaged app found under $dist to check before upload" >&2
    return 1
  fi
  check_release_addresses "$m" "${items[@]}"
}

upload_installer() {
  local api_base="$1" platform="$2" file_path="$3" filename="$4"
  if [[ -z "${ADMIN_USER:-}" || -z "${ADMIN_PASSWORD:-}" ]]; then
    echo "ERROR: Set ADMIN_USER and ADMIN_PASSWORD for the desktop platform" >&2
    return 1
  fi
  local token

  token=$(curl -sf --connect-timeout 15 --max-time 60 -X POST "$api_base/api/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASSWORD\"}" \
    | sed -n 's/.*"jwt"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')
  if [[ -z "$token" ]]; then
    echo "ERROR: login to $api_base failed — no jwt in response" >&2
    return 1
  fi
  local bytes mb
  bytes=$(wc -c <"$file_path" | tr -d ' ')
  mb=$(( bytes / 1024 / 1024 ))

  local ver=""
  [[ -f "$ROOT/electron-app/package.json" ]] && ver=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$ROOT/electron-app/package.json" | head -1)

  echo "[progress] uploading $filename ($mb MiB) → $platform (version=${ver:-unset})"
  echo ">> Uploading $filename ($mb MiB) → $api_base (platform=$platform)"

  curl -f --connect-timeout 30 --max-time 1800 -X POST "$api_base/api/downloads/upload" \
    -H "Authorization: Bearer $token" \
    -F "platform=$platform" -F "filename=$filename" -F "version=${ver:-}" -F "file=@$file_path"
  local curl_rc=$?
  echo ""
  if [[ $curl_rc -ne 0 ]]; then
    echo "ERROR: upload of $filename failed (curl exit $curl_rc)" >&2
    return 1
  fi
  echo "   Public download: $api_base/api/downloads/$platform"
}

upload_windows_installer() {
  local api_base="$1"
  local DIST="$ROOT/electron-app/dist-electron"
  shopt -s nullglob
  local win=( "$DIST"/*[Ss]etup*.exe )
  if [[ ${#win[@]} -eq 0 ]]; then
    win=( "$DIST"/*Setup*x64*.exe )
  fi
  local win_filtered=()
  local _w
  for _w in "${win[@]+"${win[@]}"}"; do
    [[ "$_w" == *.blockmap ]] && continue
    win_filtered+=("$_w")
  done
  win=("${win_filtered[@]+"${win_filtered[@]}"}")
  shopt -u nullglob
  if [[ ${#win[@]} -eq 0 ]]; then
    echo "ERROR: no Windows installer found in $DIST" >&2
    return 1
  fi

  local win_x64=()
  local _w2
  for _w2 in "${win[@]}"; do
    case "$_w2" in
      *arm64*) ;;
      *)       win_x64+=("$_w2") ;;
    esac
  done
  local fail=0
  [[ ${#win_x64[@]}   -gt 0 ]] && { local f; f=$(ls -t "${win_x64[@]}"   | head -1); upload_installer "$api_base" "windows-x64"   "$f" "$(basename "$f")" || fail=1; }
  return $fail
}

upload_linux_installers() {
  local api_base="$1"
  local DIST="$ROOT/electron-app/dist-electron"
  local fail=0
  shopt -s nullglob
  local appimages=( "$DIST"/*.AppImage )
  local debs=( "$DIST"/*.deb )
  local flatpaks=( "$DIST"/*.flatpak )
  shopt -u nullglob
  if [[ ${#appimages[@]} -eq 0 && ${#debs[@]} -eq 0 && ${#flatpaks[@]} -eq 0 ]]; then
    echo "ERROR: no Linux installer (.AppImage/.deb/.flatpak) found in $DIST" >&2
    return 1
  fi

  local appimg_arm64=() appimg_x64=() deb_arm64=() deb_x64=()
  local _ai _d
  for _ai in "${appimages[@]+"${appimages[@]}"}"; do
    case "$_ai" in
      *arm64*) appimg_arm64+=("$_ai") ;;
      *)       appimg_x64+=("$_ai") ;;
    esac
  done
  for _d in "${debs[@]+"${debs[@]}"}"; do
    case "$_d" in
      *arm64*) deb_arm64+=("$_d") ;;
      *)       deb_x64+=("$_d") ;;
    esac
  done
  [[ ${#appimg_x64[@]}   -gt 0 ]] && { local f; f=$(ls -t "${appimg_x64[@]}"   | head -1); upload_installer "$api_base" "linux-x64"       "$f" "$(basename "$f")" || fail=1; }
  [[ ${#appimg_arm64[@]} -gt 0 ]] && { local f; f=$(ls -t "${appimg_arm64[@]}" | head -1); upload_installer "$api_base" "linux-arm64"     "$f" "$(basename "$f")" || fail=1; }
  [[ ${#deb_x64[@]}      -gt 0 ]] && { local f; f=$(ls -t "${deb_x64[@]}"      | head -1); upload_installer "$api_base" "linux-deb"       "$f" "$(basename "$f")" || fail=1; }
  [[ ${#deb_arm64[@]}    -gt 0 ]] && { local f; f=$(ls -t "${deb_arm64[@]}"    | head -1); upload_installer "$api_base" "linux-deb-arm64" "$f" "$(basename "$f")" || fail=1; }
  [[ ${#flatpaks[@]}     -gt 0 ]] && { local f; f=$(ls -t "${flatpaks[@]}"    | head -1); upload_installer "$api_base" "linux-flatpak" "$f" "$(basename "$f")" || fail=1; }
  return $fail
}

upload_mac_installers() {
  local api_base="$1"
  local DIST="$ROOT/electron-app/dist-electron"
  local fail=0
  shopt -s nullglob
  local dmg_arm=( "$DIST"/*arm64*.dmg )
  local dmg_x64=( "$DIST"/*x64*.dmg )
  shopt -u nullglob
  if [[ ${#dmg_arm[@]} -eq 0 && ${#dmg_x64[@]} -eq 0 ]]; then
    echo "ERROR: no macOS installer (.dmg) found in $DIST" >&2
    return 1
  fi
  [[ ${#dmg_arm[@]} -gt 0 ]] && { local f; f=$(ls -t "${dmg_arm[@]}" | head -1); upload_installer "$api_base" "mac-arm64" "$f" "$(basename "$f")" || fail=1; }
  [[ ${#dmg_x64[@]} -gt 0 ]] && { local f; f=$(ls -t "${dmg_x64[@]}" | head -1); upload_installer "$api_base" "mac-x64" "$f" "$(basename "$f")" || fail=1; }
  return $fail
}

# One platform per call — explicit, no host-detection ambiguity about which
# installer(s) a bare `--platform desktop` would produce.
branch_desktop_windows() {
  local m="$1"
  local api_base="${API[$m]}"
  local update_host="${api_base#https://}"
  local host_platform
  host_platform="$(host_desktop_platform)"
  echo "[progress][$m-windows] $(date '+%H:%M:%S') START (host=$host_platform)"

  case "$host_platform" in
    win)
      build_desktop "win" "$update_host" "$api_base" || { echo "ERROR: windows build failed" >&2; return 1; }
      ;;
    linux)
      if is_wsl; then
        build_desktop_win_via_windows_host "$update_host" "$api_base" || { echo "ERROR: windows build via WSL cross-call to the Windows host failed" >&2; return 1; }
      else
        echo "ERROR: can't build a Windows installer from a plain Linux host — run this from Windows, or from WSL (it cross-builds via the Windows host)" >&2
        return 1
      fi
      ;;
    *)
      echo "ERROR: can't build a Windows installer from '$host_platform' — run this from Windows or WSL instead" >&2
      return 1
      ;;
  esac

  check_local_desktop_build "$m" || return 1
  echo "[progress][$m-windows] $(date '+%H:%M:%S') build OK — uploading"
  if upload_windows_installer "$api_base"; then
    echo "[progress][$m-windows] $(date '+%H:%M:%S') DONE"
  else
    echo "[progress][$m-windows] $(date '+%H:%M:%S') finished with errors (see above)"
    return 1
  fi
}

# Builds the linux desktop installer on the target host over SSH instead of
# locally — avoids this host's WSL flakiness (9P mount stalls, network stalls)
# entirely by building on a real Linux box. Mirrors branch_web_remote_build's
# rsync-then-ssh-build pattern, then pulls the finished .AppImage/.deb files
# back and hands them to the normal (unchanged) upload_linux_installers.
branch_desktop_linux_remote_build() {
  local m="$1"
  local api_base="${API[$m]}"
  local update_host="${api_base#https://}"
  local bh
  bh="$(linux_build_host "$m")"
  ssh_opts_for "$bh" || return 1
  local ssh_opts=("${SSH_OPTS[@]}")
  local rsync_rsh="$RSYNC_RSH"
  local build_target="${HOST[$bh]}"

  local remote_dir
  remote_dir="$(linux_build_dir "$m")"
  echo "[progress][$m-linux] build host: $bh ($build_target), upload to: $api_base, update host: $update_host"
  local git_commit
  git_commit="$(git -C "$ROOT" rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"

  local -A want=([x64]=0 [arm64]=0 [flatpak]=0)
  if [[ -z "$LINUX_ONLY_ARG" ]]; then
    want[x64]=1; want[arm64]=1; want[flatpak]=1
  else
    local _part
    IFS=',' read -ra _linux_only_parts <<< "$LINUX_ONLY_ARG"
    for _part in "${_linux_only_parts[@]}"; do
      case "$_part" in
        x64|arm64|flatpak) want[$_part]=1 ;;
        *) echo "ERROR: unknown --linux-only component '$_part' (expected: x64, arm64, flatpak)" >&2; return 1 ;;
      esac
    done
  fi
  local dist_targets=()
  [[ ${want[x64]} -eq 1 ]] && dist_targets+=("dist:linux:x64")
  [[ ${want[arm64]} -eq 1 ]] && dist_targets+=("dist:linux:arm64")
  [[ ${want[flatpak]} -eq 1 ]] && dist_targets+=("dist:linux:flatpak")
  if [[ ${#dist_targets[@]} -eq 0 ]]; then
    echo "ERROR: --remote-build linux has nothing to build (--linux-only=$LINUX_ONLY_ARG)" >&2
    return 1
  fi

  if [[ -z "${ADMIN_USER:-}" || -z "${ADMIN_PASSWORD:-}" ]]; then
    echo "ERROR: Set ADMIN_USER and ADMIN_PASSWORD for the desktop platform" >&2
    return 1
  fi
  local ver=""
  [[ -f "$ROOT/electron-app/package.json" ]] && ver=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$ROOT/electron-app/package.json" | head -1)

  if [[ $UPLOAD_ONLY_ARG -eq 1 ]]; then
    echo "[progress][$m-linux] $(date '+%H:%M:%S') --upload-only — skipping rsync/build, uploading whatever's already at $build_target:$remote_dir"
    ssh "${ssh_opts[@]}" "$build_target" "mkdir -p '$remote_dir'" || return 1
    rsync -azR -e "$rsync_rsh" scripts/check-release-addresses.sh "$build_target:$remote_dir/" || return 1
  else
    echo "[progress][$m-linux] $(date '+%H:%M:%S') START remote build → $build_target:$remote_dir (commit $git_commit)"
    ssh "${ssh_opts[@]}" "$build_target" "mkdir -p '$remote_dir'" || return 1

    local desktop_webapp_env
    desktop_webapp_env="$(mktemp)"
    write_webview_env "$m" "$api_base" "$desktop_webapp_env"
    check_release_addresses "$m" "$desktop_webapp_env" || { rm -f "$desktop_webapp_env"; return 1; }
    echo "[progress][$m-linux] webview .env.production for this run → $api_base"

    echo "[progress][$m-linux] rsync source"
    rsync -azR -e "$rsync_rsh" \
      --exclude 'node_modules' --exclude 'dist-electron*' \
      --exclude 'electron-app/resources/backend' --exclude 'electron-app/logs' \
      --exclude '/ontology-vscode-extension/webview-src/.env.production' \
      pom.xml shared/ scripts/check-release-addresses.sh \
      ontology-auth/pom.xml ontology-auth/src/ \
      ontology-editor/pom.xml ontology-editor/src/ \
      ontology-plugin-service/pom.xml ontology-plugin-service/src/ \
      ontology-desktop/pom.xml ontology-desktop/src/ \
      ontology-gateway/pom.xml ontology-gateway/src/ \
      ontology-swrl/pom.xml ontology-swrl/src/ \
      ontology-reasoner-worker/pom.xml ontology-reasoner-worker/src/ \
      licenses/ THIRD_PARTY_NOTICES.md \
      electron-app/ ontology-vscode-extension/package.json ontology-vscode-extension/webview-src/ \
      plugins/ \
      "$build_target:$remote_dir/" || { rm -f "$desktop_webapp_env"; return 1; }
    rsync -e "$rsync_rsh" "$desktop_webapp_env" "$build_target:$remote_dir/ontology-vscode-extension/webview-src/.env.production" || { rm -f "$desktop_webapp_env"; return 1; }
    rm -f "$desktop_webapp_env"
    echo "[progress][$m-linux] $(date '+%H:%M:%S') rsync OK — building + uploading each target on remote (${dist_targets[*]})"
  fi

  local local_creds local_script
  local_creds="$(mktemp)"
  local_script="$(mktemp)"
  trap 'rm -f "${local_creds:-}" "${local_script:-}"' RETURN
  chmod 600 "$local_creds"
  printf 'ADMIN_USER=%q\nADMIN_PASSWORD=%q\n' "$ADMIN_USER" "$ADMIN_PASSWORD" > "$local_creds"
  cat > "$local_script" <<'REMOTESCRIPT'
#!/bin/bash
set -uo pipefail
CREDS_FILE="$1"; API_BASE="$2"; VERSION="$3"; REMOTE_DIR="$4"; UPDATE_HOST="$5"; GIT_COMMIT="$6"; UPLOAD_ONLY="$7"
TARGET_MODE="$8"; GUARD_DEV="$9"; GUARD_PROD="${10}"; shift 10
TARGETS=("$@")
DIST="$REMOTE_DIR/electron-app/dist-electron"
GUARD=()
[ -n "$GUARD_DEV" ] && GUARD+=(--dev-host "$GUARD_DEV")
[ -n "$GUARD_PROD" ] && GUARD+=(--prod-host "$GUARD_PROD")

check_artifacts() {
  local f items=()
  shopt -s nullglob
  items=("$DIST"/*-unpacked)
  shopt -u nullglob
  for f in "$@"; do
    case "$f" in *.deb) items+=("$f") ;; esac
  done
  if [ ${#items[@]} -eq 0 ]; then
    echo "ERROR: no unpacked app in $DIST to check before upload" >&2
    return 1
  fi
  bash "$REMOTE_DIR/scripts/check-release-addresses.sh" --target "$TARGET_MODE" "${GUARD[@]}" "${items[@]}"
}

npm_ci_if_lock_changed() {
  local dir="$1" want have
  want=$(sha256sum "$dir/package-lock.json" | cut -d' ' -f1) || return 1
  have=$(cat "$dir/node_modules/.lockhash" 2>/dev/null || true)
  if [ -n "$want" ] && [ "$want" = "$have" ]; then
    echo "[progress] $dir: node_modules matches package-lock.json"
    return 0
  fi
  echo "[progress] $dir: package-lock.json changed or node_modules not stamped — npm ci"
  (cd "$dir" && npm ci) || return 1
  echo "$want" > "$dir/node_modules/.lockhash"
}

# shellcheck disable=SC1090
source "$CREDS_FILE"
rm -f "$CREDS_FILE"
TOKEN=$(curl -sf --connect-timeout 15 --max-time 60 -X POST "$API_BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASSWORD\"}" \
  | sed -n 's/.*"jwt"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')
unset ADMIN_USER ADMIN_PASSWORD
if [ -z "$TOKEN" ]; then echo "ERROR: login to $API_BASE failed" >&2; exit 1; fi
echo "[progress] remote login OK"

upload_one() {
  local platform="$1" file="$2"
  local mb=$(( $(wc -c <"$file" | tr -d ' ') / 1024 / 1024 ))
  local attempt
  local body http curl_rc
  body=$(mktemp)
  for attempt in 1 2 3; do
    echo "[progress] uploading $(basename "$file") (${mb} MiB) -> $platform (attempt $attempt/3)"
    http=$(curl -sS --connect-timeout 30 --max-time 1800 -o "$body" -w '%{http_code}' -X POST "$API_BASE/api/downloads/upload" \
        -H "Authorization: Bearer $TOKEN" \
        -F "platform=$platform" -F "filename=$(basename "$file")" -F "version=$VERSION" -F "file=@$file")
    curl_rc=$?
    if [[ $curl_rc -eq 0 && "$http" == 2* ]]; then
      cat "$body"; echo ""
      rm -f "$body"
      sleep 15
      return 0
    fi
    echo ""
    echo "WARNING: upload of $(basename "$file") failed (attempt $attempt/3): http=${http:-none} curl_rc=$curl_rc server said: $(head -c 400 "$body" | tr '\n' ' ')" >&2
    [[ $attempt -lt 3 ]] && sleep 30
  done
  rm -f "$body"
  echo "ERROR: upload of $(basename "$file") failed after 3 attempts" >&2
  return 1
}

# Uploads whatever matches $1 (a glob, already expanded by the caller) for the given
# platform, picking the most recently built file if more than one is present.
upload_latest() {
  local platform="$1"; shift
  local -a matches=("$@")
  [[ ${#matches[@]} -eq 0 ]] && return 0
  local f
  f=$(ls -t "${matches[@]}" | head -1)
  if ! check_artifacts "$f"; then
    echo "ERROR: $f failed the address check for $TARGET_MODE — not uploading" >&2
    return 1
  fi
  upload_one "$platform" "$f"
}

FAIL=0
if [[ "$UPLOAD_ONLY" -eq 0 ]]; then
  cd "$REMOTE_DIR" || exit 1
  export JAVA_HOME=/usr/lib/jvm/temurin-27-jdk-amd64
  if [[ ! -x "$JAVA_HOME/bin/java" ]]; then
    echo "ERROR: Java 27 is not installed on this server ($JAVA_HOME)" >&2
    exit 1
  fi
  export PATH="$JAVA_HOME/bin:$PATH"
  echo "[progress] building shared backend (commit $GIT_COMMIT)"
  if ! mvn -pl ontology-editor,ontology-auth,ontology-plugin-service -am clean install -DskipTests -q -Dgit.commit="$GIT_COMMIT"; then
    echo "ERROR: shared backend build failed — no target can be built" >&2
    exit 1
  fi
  if ! (cd ontology-desktop && mvn clean package -DskipTests -q -Dgit.commit="$GIT_COMMIT"); then
    echo "ERROR: ontology-desktop jar build failed — no target can be built" >&2
    exit 1
  fi
  echo "[progress] building the SWRL jar"
  if ! mvn -pl ontology-swrl -am clean package -DskipTests -q; then
    echo "ERROR: SWRL jar build failed — no target can be built" >&2
    exit 1
  fi
  npm_ci_if_lock_changed ontology-vscode-extension/webview-src || { echo "ERROR: webview npm ci failed" >&2; exit 1; }
  npm_ci_if_lock_changed electron-app || { echo "ERROR: electron-app npm ci failed" >&2; exit 1; }
  cd electron-app || exit 1
  if ! node scripts/build-desktop.js --plugins; then
    echo "ERROR: plugin bundling failed — no target can be built" >&2
    exit 1
  fi

  for target in "${TARGETS[@]}"; do
    echo "[progress] building dist:linux:$target"
    if ONTOCODE_UPDATE_HOST="$UPDATE_HOST" npm run "dist:linux:$target"; then
      echo "[progress] $target build OK — uploading immediately (not waiting for other targets)"
    else
      echo "WARNING: $target build failed — skipping its upload, continuing with remaining targets" >&2
      FAIL=1
      continue
    fi
    cd "$DIST" || { FAIL=1; continue; }
    shopt -s nullglob
    case "$target" in
      x64)
        appimg=( *.AppImage ); appimg_x64=(); for f in "${appimg[@]+"${appimg[@]}"}"; do [[ "$f" == *arm64* ]] || appimg_x64+=("$f"); done
        deb=( *.deb ); deb_x64=(); for f in "${deb[@]+"${deb[@]}"}"; do [[ "$f" == *arm64* ]] || deb_x64+=("$f"); done
        upload_latest linux-x64 "${appimg_x64[@]+"${appimg_x64[@]}"}" || FAIL=1
        upload_latest linux-deb "${deb_x64[@]+"${deb_x64[@]}"}" || FAIL=1
        ;;
      arm64)
        appimg_arm64=( *arm64*.AppImage )
        deb_arm64=( *arm64*.deb )
        upload_latest linux-arm64 "${appimg_arm64[@]+"${appimg_arm64[@]}"}" || FAIL=1
        upload_latest linux-deb-arm64 "${deb_arm64[@]+"${deb_arm64[@]}"}" || FAIL=1
        ;;
      flatpak)
        flatpaks=( *.flatpak )
        upload_latest linux-flatpak "${flatpaks[@]+"${flatpaks[@]}"}" || FAIL=1
        ;;
    esac
    shopt -u nullglob
    cd "$REMOTE_DIR/electron-app" || exit 1
  done
else
  echo "[progress] --upload-only — uploading whatever's already in $DIST"
  cd "$DIST" || exit 1
  shopt -s nullglob
  appimages=( *.AppImage ); debs=( *.deb ); flatpaks=( *.flatpak )
  shopt -u nullglob
  if ! check_artifacts "${debs[@]+"${debs[@]}"}"; then
    echo "ERROR: address check failed for $TARGET_MODE — nothing uploaded" >&2
    exit 1
  fi
  for f in "${appimages[@]+"${appimages[@]}"}"; do
    case "$f" in *arm64*) p=linux-arm64 ;; *) p=linux-x64 ;; esac
    upload_one "$p" "$f" || FAIL=1
  done
  for f in "${debs[@]+"${debs[@]}"}"; do
    case "$f" in *arm64*) p=linux-deb-arm64 ;; *) p=linux-deb ;; esac
    upload_one "$p" "$f" || FAIL=1
  done
  for f in "${flatpaks[@]+"${flatpaks[@]}"}"; do
    upload_one linux-flatpak "$f" || FAIL=1
  done
fi
exit $FAIL
REMOTESCRIPT

  scp -q "${ssh_opts[@]}" "$local_creds" "$build_target:/tmp/.ontocode-creds-$$" || return 1
  ssh "${ssh_opts[@]}" "$build_target" "chmod 600 /tmp/.ontocode-creds-$$" || return 1
  local -a target_names=()
  for t in "${dist_targets[@]}"; do target_names+=("${t#dist:linux:}"); done
  if ssh "${ssh_opts[@]}" "$build_target" \
      "bash -s -- '/tmp/.ontocode-creds-$$' '$api_base' '${ver:-unknown}' '$remote_dir' '$update_host' '$git_commit' '$UPLOAD_ONLY_ARG' '$m' '${API[dev]:-${DEV_API_BASE:-}}' '${API[prod]:-${API_BASE:-}}' ${target_names[*]}" \
      < "$local_script"; then
    echo "[progress][$m-linux] $(date '+%H:%M:%S') DONE"
  else
    echo "[progress][$m-linux] $(date '+%H:%M:%S') finished with errors (see above) — but any target that built successfully was already uploaded"
    return 1
  fi
}

branch_desktop_linux() {
  local m="$1"
  if [[ $REMOTE_BUILD_ARG -eq 1 ]]; then
    branch_desktop_linux_remote_build "$m"
    return $?
  fi
  local api_base="${API[$m]}"
  local update_host="${api_base#https://}"
  local host_platform
  host_platform="$(host_desktop_platform)"
  echo "[progress][$m-linux] $(date '+%H:%M:%S') START (host=$host_platform)"

  if [[ "$host_platform" != "linux" ]]; then
    echo "ERROR: can't build a Linux installer from '$host_platform' — run this from Linux or WSL instead" >&2
    return 1
  fi

  ensure_linux_nodejs || return 1

  local -A want=([x64]=0 [arm64]=0 [flatpak]=0)
  if [[ -z "$LINUX_ONLY_ARG" ]]; then
    want[x64]=1; want[arm64]=1; want[flatpak]=1
  else
    local _part
    IFS=',' read -ra _linux_only_parts <<< "$LINUX_ONLY_ARG"
    for _part in "${_linux_only_parts[@]}"; do
      case "$_part" in
        x64|arm64|flatpak) want[$_part]=1 ;;
        *) echo "ERROR: unknown --linux-only component '$_part' (expected: x64, arm64, flatpak)" >&2; return 1 ;;
      esac
    done
    echo "[progress][$m-linux] --linux-only=$LINUX_ONLY_ARG — skipping everything else, uploading whatever else already exists on disk"
  fi

  local build_ok=0 attempted_core=0
  if [[ ${want[x64]} -eq 1 ]]; then
    attempted_core=1
    local x64_log="$LOG_DIR/$m-linux-x64.log"
    echo "[progress][$m-linux] x64 build → $x64_log"
    if ( flock -x 9; cd "$ROOT/electron-app" && ONTOCODE_UPDATE_HOST="$update_host" npm run dist:linux:x64 ) 9>"$DESKTOP_BUILD_LOCK" > "$x64_log" 2>&1; then
      build_ok=1
    else
      echo "WARNING: linux x64 build failed — see $x64_log" >&2
    fi
  fi
  if [[ ${want[arm64]} -eq 1 ]]; then
    attempted_core=1
    local arm64_log="$LOG_DIR/$m-linux-arm64.log"
    echo "[progress][$m-linux] arm64 build → $arm64_log"
    if ( flock -x 9; cd "$ROOT/electron-app" && ONTOCODE_UPDATE_HOST="$update_host" npm run dist:linux:arm64 ) 9>"$DESKTOP_BUILD_LOCK" > "$arm64_log" 2>&1; then
      build_ok=1
    else
      echo "WARNING: linux arm64 build failed — see $arm64_log — continuing with whatever succeeded" >&2
    fi
  fi
  if [[ $attempted_core -eq 1 && $build_ok -eq 0 ]]; then
    echo "ERROR: requested linux build(s) all failed" >&2
    return 1
  fi

  if [[ ${want[flatpak]} -eq 1 ]]; then
    if command -v flatpak-builder >/dev/null 2>&1; then
      local flatpak_log="$LOG_DIR/$m-linux-flatpak.log"
      echo "[progress][$m-linux] flatpak-builder found — building flatpak bundle too → $flatpak_log"
      if ! ( flock -x 9; cd "$ROOT/electron-app" && ONTOCODE_UPDATE_HOST="$update_host" npm run dist:linux:flatpak ) 9>"$DESKTOP_BUILD_LOCK" > "$flatpak_log" 2>&1; then
        echo "WARNING: flatpak build failed — see $flatpak_log — continuing with AppImage/deb only" >&2
      fi
    else
      echo "[progress][$m-linux] flatpak-builder not installed — skipping flatpak bundle"
      echo "          Install with: sudo apt-get install -y flatpak flatpak-builder && flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo && flatpak install -y flathub org.freedesktop.Platform//25.08 org.freedesktop.Sdk//25.08"
    fi
  fi

  check_local_desktop_build "$m" || return 1
  echo "[progress][$m-linux] $(date '+%H:%M:%S') build OK — uploading"
  if upload_linux_installers "$api_base"; then
    echo "[progress][$m-linux] $(date '+%H:%M:%S') DONE"
  else
    echo "[progress][$m-linux] $(date '+%H:%M:%S') finished with errors (see above)"
    return 1
  fi
}

branch_desktop_mac() {
  local m="$1"
  local api_base="${API[$m]}"
  local update_host="${api_base#https://}"
  local host_platform
  host_platform="$(host_desktop_platform)"
  echo "[progress][$m-mac] $(date '+%H:%M:%S') START (host=$host_platform)"

  if [[ "$host_platform" != "mac" ]]; then
    echo "ERROR: can't build a macOS installer from '$host_platform' — this only works on a Mac host (no cross-build)" >&2
    return 1
  fi

  build_desktop "mac" "$update_host" "$api_base" || { echo "ERROR: mac build failed" >&2; return 1; }

  check_local_desktop_build "$m" || return 1
  echo "[progress][$m-mac] $(date '+%H:%M:%S') build OK — uploading"
  if upload_mac_installers "$api_base"; then
    echo "[progress][$m-mac] $(date '+%H:%M:%S') DONE"
  else
    echo "[progress][$m-mac] $(date '+%H:%M:%S') finished with errors (see above)"
    return 1
  fi
}

branch_vscode() {
  local m="$1"
  local vsix_file="${VSIXFILE[$m]}"
  local api_base="${API[$m]}"
  echo "[progress][$m-vscode] $(date '+%H:%M:%S') START package VSIX (api=$api_base)"
  ensure_linux_nodejs || return 1
  ( cd "$ROOT/ontology-vscode-extension" && {
    cat > "$vsix_file" <<EOF
# Generated by deploy-coretopia-release.sh --mode $m — do not edit by hand
CLOUD_GATEWAY_URL=$api_base
CLOUD_EDITOR_URL=$api_base
CLOUD_PLUGIN_URL=$api_base:8087
EOF
    [[ -f "$vsix_file" ]] || { echo "ERROR: $vsix_file not found" >&2; exit 1; }
    echo "[progress][$m-vscode] npm run bundle:all"
    ENV_FILE="$vsix_file" npm run bundle:all || exit 1
    for target in ${VSIX_TARGETS:-win32-x64 linux-x64 darwin-arm64}; do
      echo "[progress][$m-vscode] npm run package ($target)"
      rm -f ./*-"$target"-*.vsix
      JAVA_HOME="${JDK27_HOME:-${JAVA_HOME:-}}" npm run package -- --target "$target" || exit 1
    done
  } ) || return 1
  local target vsix
  for target in ${VSIX_TARGETS:-win32-x64 linux-x64 darwin-arm64}; do
    vsix="$(ls "$ROOT"/ontology-vscode-extension/*-"$target"-*.vsix 2>/dev/null | head -1)"
    if [[ -z "$vsix" ]]; then
      echo "ERROR: no .vsix found for $target after packaging" >&2
      return 1
    fi
    check_release_addresses "$m" "$vsix" || return 1
    echo "[progress][$m-vscode] built $vsix"
  done
  echo "[progress][$m-vscode] $(date '+%H:%M:%S') DONE"
}

# Desktop bundles auth+owlEditor+ontology-plugin-service into one merged JAR
# (ontology-desktop). prepare-resources.js only ever COPIES whatever jar is
# already sitting in ontology-desktop/target/ — it never invokes Maven. So this
# rebuild has to happen here, once, before any desktop platform branch starts
# (windows/linux/mac run concurrently and would otherwise race `mvn clean` on
# the same target/ directory). Must use `clean install`/`clean package`, not
# plain `package` — spring-boot-maven-plugin's repackage goal can silently
# reuse a stale packaged jar on an incremental build otherwise.
rebuild_desktop_backend() {
  local needs_desktop=0 p
  for p in "${PLATFORMS[@]}"; do
    case "$p" in
      windows|mac) needs_desktop=1 ;;
      linux) [[ $REMOTE_BUILD_ARG -eq 1 ]] || needs_desktop=1 ;;
    esac
  done
  [[ $needs_desktop -eq 1 ]] || return 0

  local java_home="${JDK27_HOME:-${JAVA_HOME:-}}"
  if [[ -z "$java_home" || ! -x "$java_home/bin/java" ]]; then
    echo "ERROR: JDK 27 not found (checked \$JDK27_HOME/\$JAVA_HOME) — can't rebuild the desktop backend jar" >&2
    return 1
  fi
  local git_commit
  git_commit="$(git -C "$ROOT" rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"

  echo "[progress][desktop-backend] rebuilding auth+owlEditor+ontology-plugin-service+ontology-desktop (commit $git_commit)"
  (
    export JAVA_HOME="$java_home"
    export PATH="$JAVA_HOME/bin:$PATH"
    cd "$ROOT" && mvn -pl ontology-editor,ontology-auth,ontology-plugin-service -am clean install -DskipTests -q -Dgit.commit="$git_commit" \
      && mvn -pl ontology-swrl -am package -DskipTests -q \
      && cd "$ROOT/ontology-desktop" && mvn clean package -DskipTests -q -Dgit.commit="$git_commit"
  )
  if [[ $? -ne 0 ]]; then
    echo "ERROR: desktop backend rebuild failed — see above" >&2
    return 1
  fi
  echo "[progress][desktop-backend] rebuilt OK — $ROOT/ontology-desktop/target/ontology-desktop-1.0.0.jar"
}
rebuild_desktop_backend || exit 1

BRANCH_COUNT=0
for m in "${MODES[@]}"; do
  for p in "${PLATFORMS[@]}"; do
    key="$m-$p"
    log="$LOG_DIR/$key.log"
    echo "[progress] launching branch $key (log: $log)"
    {
      echo "============================================================"
      echo " OntoCode deploy — $key"
      echo " started : $(date '+%Y-%m-%d %H:%M:%S')"
      echo " commit  : $(git -C "$ROOT" rev-parse --short=12 HEAD 2>/dev/null) $(git -C "$ROOT" log -1 --format='%s' 2>/dev/null)"
      echo " branch  : $(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null)"
      echo " services: ${SERVICES[*]}"
      echo "============================================================"
    } > "$log"
    case "$p" in
      web)
        if [[ $REMOTE_BUILD_ARG -eq 1 ]]; then
          ( branch_web_remote_build "$m" ) >> "$log" 2>&1 &
        else
          ( branch_web "$m" ) >> "$log" 2>&1 &
        fi
        ;;
      windows) ( branch_desktop_windows "$m" ) >> "$log" 2>&1 & ;;
      linux)   ( branch_desktop_linux "$m" )   >> "$log" 2>&1 & ;;
      mac)     ( branch_desktop_mac "$m" )     >> "$log" 2>&1 & ;;
      vscode)  ( branch_vscode "$m" )  >> "$log" 2>&1 & ;;
    esac
    BRANCH_PID["$key"]=$!
    BRANCH_COUNT=$((BRANCH_COUNT + 1))
  done
done

echo ""
echo "[progress] $BRANCH_COUNT branch(es) running in parallel — live status every 8s"
echo ""

START_TIME=$(date +%s)
declare -A BRANCH_DONE
COMPLETED=0

while true; do
  running=()
  for key in "${!BRANCH_PID[@]}"; do
    if kill -0 "${BRANCH_PID[$key]}" 2>/dev/null; then
      running+=("$key")
    elif [[ -z "${BRANCH_DONE[$key]:-}" ]]; then

      if wait "${BRANCH_PID[$key]}"; then
        echo "[progress] ✓ COMPLETED $key  ($(( $(date +%s) - START_TIME ))s)"
        BRANCH_DONE["$key"]=ok
      else
        echo "[progress] ✗ FAILED    $key  ($(( $(date +%s) - START_TIME ))s) — last lines:"
        tail -n 8 "$LOG_DIR/$key.log" 2>/dev/null | sed 's/^/    /'
        BRANCH_DONE["$key"]=fail
      fi
      COMPLETED=$((COMPLETED + 1))
    fi
  done
  [[ ${#running[@]} -eq 0 ]] && break

  echo "------------------------------------------------------------"
  echo "[progress] $(date '+%H:%M:%S')  elapsed $(( $(date +%s) - START_TIME ))s  |  done ${COMPLETED}/${BRANCH_COUNT}  |  still: ${running[*]}"
  for key in "${running[@]}"; do

    prog="$(grep '\[progress\]' "$LOG_DIR/$key.log" 2>/dev/null | tail -n 1)"
    if [[ -n "$prog" ]]; then
      echo "  • $key"
      echo "      $prog"
    else
      echo "  • $key"
      tail -n 2 "$LOG_DIR/$key.log" 2>/dev/null | sed 's/^/      /' || echo "      <starting...>"
    fi
  done
  sleep 8
done

FAILED=()
for key in "${!BRANCH_PID[@]}"; do
  if [[ "${BRANCH_DONE[$key]:-}" == "fail" ]]; then
    FAILED+=("$key")
  elif [[ -z "${BRANCH_DONE[$key]:-}" ]]; then
    if ! wait "${BRANCH_PID[$key]}"; then
      FAILED+=("$key")
    fi
  fi
done

echo ""
echo "============================================"
if [[ ${#FAILED[@]} -eq 0 ]]; then
  echo "   SUCCESS — all branches completed: ${!BRANCH_PID[*]}"
else
  echo "   FAILED branches: ${FAILED[*]}"
fi
DEPLOY_END_SHA="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null)"
echo "   Started at commit : ${DEPLOY_START_SHA:-unknown}"
echo "   Ended at commit   : ${DEPLOY_END_SHA:-unknown}"
if [[ -n "$DEPLOY_START_SHA" && "$DEPLOY_START_SHA" != "$DEPLOY_END_SHA" ]]; then
  echo "   *** WARNING: the git checkout changed WHILE this deploy was running. ***"
  echo "   *** Branches that read source files after the change may have built a mix of commits. ***"
  echo "   *** Don't switch branches or commit in this repo while a deploy is in flight. ***"
fi
echo "============================================"
for key in "${!BRANCH_PID[@]}"; do
  log="$LOG_DIR/$key.log"
  [[ -f "$log" ]] || continue
  echo ""
  echo "── $key log ──────────────────────────────"
  if [[ " ${FAILED[*]} " == *" $key "* ]]; then
    tail -n 60 "$log"
  else
    tail -n 10 "$log"
  fi
done

[[ ${#FAILED[@]} -eq 0 ]]
