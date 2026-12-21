#!/usr/bin/env bash

COMPOSE_FILE="docker-compose-security.yml"
SERVICE_NAME="security-scan"

# Fresh Ed25519 key pair for this run (MAIR-680): Core signs the session JWTs with it, the other
# services only get the public key; ACCESS_TOKEN (sub=2, role=user) and ADMIN_ACCESS_TOKEN (sub=2, role=Admin,
# MAIR-1412), 4 hours, are signed like Core signs them.
# Nothing is committed.
# shellcheck source=stack_secrets.sh
source ./stack_secrets.sh || exit 1
# shellcheck source=scripts/test-modules-lib.sh
source ./scripts/test-modules-lib.sh || exit 1

# MAIR-1406: TEST_MODULES (modules of `scripts/test-modules.sh zap`, comma- or space-separated, or `all`) runs
# one ZAP pass per module, each on a fresh stack. A module's pass spiders the front from `/` like the single
# pass, with the pages of the other sections out of scope (`*  OUTOFSCOPE` lines appended to a copy of
# .zap/rules.tsv), so the union of the modules scans every URL of the single pass. Unset or empty: the single
# pass over the whole front, with .zap/rules.tsv as is.
zap_pass() {
  local module="$1" rules_dir status
  # MAIR-1412: the session ZAP sends in this pass (the administrator one for the `admin` module).
  test_modules_zap_session "$module" || return 1
  if [ -z "$module" ]; then
    unset ZAP_RULES_FILE
    test_modules_compose_pass "$COMPOSE_FILE" "$SERVICE_NAME" "whole front"
    return
  fi
  # The rules of the pass live outside the tree and go with it; the ZAP container reads them as its own user.
  rules_dir="$(mktemp -d)" || return 1
  chmod 755 "$rules_dir"
  if ! test_modules_zap_rules "$module" .zap/rules.tsv >"$rules_dir/rules.tsv"; then
    rm -rf "$rules_dir"
    return 1
  fi
  chmod 644 "$rules_dir/rules.tsv"
  export ZAP_RULES_FILE="$rules_dir/rules.tsv"
  test_modules_compose_pass "$COMPOSE_FILE" "$SERVICE_NAME" "zap module $module"
  status=$?
  rm -rf "$rules_dir"
  unset ZAP_RULES_FILE
  return "$status"
}

test_modules_run zap zap_pass
exit $?
