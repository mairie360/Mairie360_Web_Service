#!/usr/bin/env bash

COMPOSE_FILE="docker-compose-performance.yml"
SERVICE_NAME="k6-perf-test"

# Fresh Ed25519 key pair for this run (MAIR-680): Core signs the session JWTs with it, the other
# services only get the public key; ACCESS_TOKEN (sub=2, 4 hours) is signed like Core signs it.
# Nothing is committed.
# shellcheck source=stack_secrets.sh
source ./stack_secrets.sh || exit 1
# The load test writes as the role init-test.sql gives user 2: the BFF reads it from this claim.
ACCESS_TOKEN="$(sign_jwt 2 Admin 14400)" || exit 1
export ACCESS_TOKEN
# shellcheck source=scripts/test-modules-lib.sh
source ./scripts/test-modules-lib.sh || exit 1

# MAIR-1406: TEST_MODULES (modules of `scripts/test-modules.sh k6`, comma- or space-separated, or `all`) runs
# one k6 pass per module, each on a fresh stack: load-test.js plays only the journeys and the thresholds of the
# module named by LOAD_TEST_MODULE (`MODULES` of the script). Unset or empty: the single pass over every section.
k6_pass() {
  local module="$1" status
  export LOAD_TEST_MODULE="$module"
  test_modules_compose_pass "$COMPOSE_FILE" "$SERVICE_NAME" "${module:+k6 module }${module:-whole front}"
  status=$?
  unset LOAD_TEST_MODULE
  return "$status"
}

test_modules_run k6 k6_pass
exit $?
