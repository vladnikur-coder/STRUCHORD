#!/usr/bin/env bash
# B-97: совместимый вход. По умолчанию — полный прогон full (bash dev/run-tests.sh).
# Явный режим выбирается первым словом quick / affected / full:
#   bash dev/run-tests.sh          -> full (все плоские dev/tests/*.js; полный прогон делает владелец)
#   bash dev/run-tests.sh quick    -> quick
#   bash dev/run-tests.sh full     -> full
#   bash dev/run-tests.sh affected -> affected
# Остальные флаги (--base, --only, --jobs, --timeout, --accept-uncovered) передаются движку как есть.
set -uo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

has_mode=0
for arg in "$@"; do
  case "$arg" in
    quick|affected|full) has_mode=1 ;;
  esac
done

if [ "$has_mode" -eq 1 ]; then
  exec node dev/run-tests.js "$@"
else
  exec node dev/run-tests.js full "$@"
fi
