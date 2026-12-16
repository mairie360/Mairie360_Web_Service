#!/usr/bin/env bash
# The module passes of the ZAP or k6 stack, one name per line (MAIR-1406). The staging promotion of
# mairie360/CICD runs one matrix job per name with TEST_MODULES=<name>. Bash only, no side effect.
#
#   scripts/test-modules.sh <zap|k6>
set -euo pipefail

# shellcheck source=scripts/test-modules-lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/test-modules-lib.sh"

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <zap|k6>" >&2
  exit 2
fi
test_modules_list "$1"
