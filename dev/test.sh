#!/usr/bin/env bash
# B-97: короткая команда агента — affected (постоянное quick-ядро + тесты изменённого по git diff).
set -uo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
exec node dev/run-tests.js affected "$@"
