#!/usr/bin/env bash

find_jdk_home() {
  local major="$1"
  local val d drive

  for var in "JAVA_HOME_${major}" "JDK_${major}_HOME" "JAVA${major}_HOME"; do
    val="${!var:-}"
    if [[ -n "$val" ]]; then
      if [[ -x "$val/bin/java" || -x "$val/bin/java.exe" ]]; then
        printf '%s\n' "$val"
        return 0
      fi
    fi
  done

  if [[ -n "${JAVA_HOME:-}" ]] && [[ -x "${JAVA_HOME}/bin/java" || -x "${JAVA_HOME}/bin/java.exe" ]]; then
    if "${JAVA_HOME}/bin/java" -version 2>&1 | head -n 1 | grep -qE "version \"${major}(\\.|\"|$)|version \"1\\.${major}"; then
      printf '%s\n' "$JAVA_HOME"
      return 0
    fi
  fi

  shopt -s nullglob
  local candidates=(
    /usr/lib/jvm/java-"${major}"-openjdk-*
    /usr/lib/jvm/java-"${major}"-*
    /usr/lib/jvm/temurin-"${major}"-*
    /usr/lib/jvm/jdk-"${major}"*
    /usr/lib/jvm/zulu"${major}"*
  )
  for d in "${candidates[@]}"; do
    if [[ -x "$d/bin/java" ]]; then
      printf '%s\n' "$d"
      shopt -u nullglob
      return 0
    fi
  done
  shopt -u nullglob

  if [[ "${ALLOW_WINDOWS_JDK_FROM_WSL:-}" == "1" ]] && grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null; then
    shopt -s nullglob
    for drive in c d e f; do
      candidates=(
        /mnt/"$drive"/Program\ Files/Java/jdk-"${major}"*
        /mnt/"$drive"/Program\ Files/Eclipse\ Adoptium/jdk-"${major}"*
        /mnt/"$drive"/Program\ Files/Microsoft/jdk-"${major}"*
        /mnt/"$drive"/Program\ Files/Amazon\ Corretto/jdk"${major}"*
      )
      for d in "${candidates[@]}"; do
        if [[ -x "$d/bin/java.exe" || -x "$d/bin/java" ]]; then
          printf '%s\n' "$d"
          shopt -u nullglob
          return 0
        fi
      done
    done
    shopt -u nullglob
  fi

  # Native Windows (Git Bash/MSYS/MINGW, not WSL) — drives are already mounted at
  # /c/, /d/, etc., not /mnt/c/. This has no WSL/proc-version gate to check: Git Bash
  # never has /proc/version, so this only ever fires on an actual native-Windows shell.
  case "$(uname -s 2>/dev/null)" in
    MINGW*|MSYS*|CYGWIN*)
      shopt -s nullglob
      for drive in c d e f; do
        candidates=(
          /"$drive"/Program\ Files/Java/jdk-"${major}"*
          /"$drive"/Program\ Files/Eclipse\ Adoptium/jdk-"${major}"*
          /"$drive"/Program\ Files/Microsoft/jdk-"${major}"*
          /"$drive"/Program\ Files/Amazon\ Corretto/jdk"${major}"*
        )
        for d in "${candidates[@]}"; do
          if [[ -x "$d/bin/java.exe" ]]; then
            printf '%s\n' "$d"
            shopt -u nullglob
            return 0
          fi
        done
      done
      shopt -u nullglob
      ;;
  esac

  return 1
}

_jdk_version_line() {
  local home="$1"
  if [[ -x "$home/bin/java" && "$home/bin/java" != *.exe ]]; then

    case "$home" in
      /mnt/[a-zA-Z]/*) echo "(Windows JDK — use from Windows host / cmd.exe)" ; return ;;
    esac
    "$home/bin/java" -version 2>&1 | head -n 1
  elif [[ -x "$home/bin/java.exe" ]]; then
    echo "(Windows JDK at $home)"
  else
    echo "(java binary missing)"
  fi
}

check_jdk_prereqs() {
  JDK27_HOME="$(find_jdk_home 27 || true)"
  export JDK27_HOME

  echo "JDK prerequisites (all services need 27):"
  if [[ -n "${JDK27_HOME}" ]]; then
    echo "  OK JDK 27 → $JDK27_HOME"
    echo "     $(_jdk_version_line "$JDK27_HOME")"
  else
    echo "  MISSING JDK 27"
    echo ""
    echo "  Install it, then re-run. Examples:"
    echo "    # WSL/Ubuntu"
    echo "    Install temurin-27-jdk from https://adoptium.net/installation/linux/"
    echo "    # or set an explicit home:"
    echo "    export JAVA_HOME_27=/usr/lib/jvm/temurin-27-jdk-amd64"
    echo "    # Windows: install Temurin JDK 27, or set JAVA_HOME_27"
    return 1
  fi
  return 0
}

require_jdk_prereqs() {
  if ! check_jdk_prereqs; then
    echo "ERROR: JDK 27 is a required prerequisite." >&2
    exit 1
  fi
}

require_jdk_prereqs_soft() {
  if ! check_jdk_prereqs; then
    echo "WARNING: Host JDK 27 missing. Docker image builds still embed their own JDKs;"
    echo "         desktop / local Maven builds will fail until it is installed."
    return 1
  fi
  return 0
}
