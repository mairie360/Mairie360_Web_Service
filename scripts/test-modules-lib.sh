#!/usr/bin/env bash
# Module passes of the ZAP and k6 stacks (MAIR-1406), sourced by security_test.sh, performance_test.sh and
# scripts/test-modules.sh. Bash only (no node, no jq): the promotion lists the modules on a bare runner.
#
# One module per section of src/lib/sections.ts (`id` and `route`, in navigation order;
# tests/test-modules.test.cjs keeps the two lists equal). The same list serves both kinds:
#   * zap: every pass spiders the whole front from `/` (the dashboard, which also carries the shared shell, the
#     assets and the routes relayed to the BFF) with the pages of the other sections out of scope, so each section
#     page is scanned by its own module only and the shared URLs by every module;
#   * k6: every pass plays the journeys of its own section (`MODULES` of load-test.js).
TEST_MODULE_SECTIONS=(
  "dashboard /"
  "projects /projets"
  "calendar /calendrier"
  "messages /messagerie"
  "training /e-learning"
  "settings /parametres"
  "admin /administration"
)

# Status of a pass whose stack could not be removed (test_modules_compose_pass): the run stops there.
TEST_MODULES_CLEANUP_FAILED=75

# test_modules_list <zap|k6>: the modules of that kind, one per line.
test_modules_list() {
  case "${1:-}" in
    zap | k6) ;;
    *)
      echo "usage: test_modules_list <zap|k6>" >&2
      return 2
      ;;
  esac
  local entry
  for entry in "${TEST_MODULE_SECTIONS[@]}"; do
    echo "${entry%% *}"
  done
}

# test_modules_route <module>: the page route of that module's section.
test_modules_route() {
  local entry
  for entry in "${TEST_MODULE_SECTIONS[@]}"; do
    if [ "${entry%% *}" = "$1" ]; then
      echo "${entry#* }"
      return 0
    fi
  done
  echo "unknown module: $1" >&2
  return 1
}

# test_modules_select <zap|k6> "<TEST_MODULES>": the passes to run, one module per line.
#   empty or unset -> nothing printed: the caller runs today's single pass over the whole front;
#   `all`          -> every module of that kind, in a row;
#   a comma- or space-separated list -> those modules, deduplicated, in the given order.
# An unknown module name fails (status 1) with the known names on stderr.
test_modules_select() {
  local kind="$1" requested="${2:-}" known name seen=" "
  known="$(test_modules_list "$kind")" || return 2
  requested="${requested//,/ }"
  local -
  set -f
  # shellcheck disable=SC2086 # word splitting of the list is the point
  set -- $requested
  [ "$#" -eq 0 ] && return 0
  if [ "$#" -eq 1 ] && [ "$1" = "all" ]; then
    echo "$known"
    return 0
  fi
  for name in "$@"; do
    if ! grep -qxF -- "$name" <<<"$known"; then
      echo "unknown $kind module: '$name' (known: all $(tr '\n' ' ' <<<"$known"))" >&2
      return 1
    fi
    case "$seen" in
      *" $name "*) ;;
      *)
        echo "$name"
        seen="$seen$name "
        ;;
    esac
  done
}

# test_modules_zap_rules <module> <rules.tsv>: the ZAP rules of that module's pass on stdout, i.e. every line of
# the shared rules file plus one `*  OUTOFSCOPE` line per page of the other sections. zap-baseline.py turns the
# `*` lines into exclusions of its scan context, so neither spider visits those pages. The dashboard route `/`
# is never excluded: it is the spider's start page in every pass.
test_modules_zap_rules() {
  local module="$1" rules="$2" entry name route escaped
  test_modules_route "$module" >/dev/null || return 1
  cat -- "$rules" || return 1
  [ -n "$(tail -c 1 -- "$rules")" ] && echo
  echo "# MAIR-1406: pass of the module '$module', the pages of the other sections are out of scope."
  for entry in "${TEST_MODULE_SECTIONS[@]}"; do
    name="${entry%% *}"
    route="${entry#* }"
    [ "$name" = "$module" ] || [ "$route" = "/" ] && continue
    escaped="$(printf '%s' "$route" | sed 's/[][\.^$*+?(){}|]/\\&/g')"
    printf '*\tOUTOFSCOPE\t^https?://[^/?#]+%s([/?#].*)?$\n' "$escaped"
  done
}

# test_modules_compose_pass <compose file> <service> <label>: one self-contained pass of a stack: up (the published
# TARGET_IMAGE or a local build), wait for the runner service, its logs, teardown with the volumes. Returns the
# runner's exit code (1 when the stack did not start). <label> names the pass in every step.
test_modules_compose_pass() {
  local compose_file="$1" service="$2" label="$3" exit_code up_exit_code
  echo "==> [$label] [1/4] Starting the stack and its runner ($service)..."
  # TARGET_IMAGE (CI, MAIR-516): test the published front image instead of rebuilding it here.
  # `up --build` would rebuild and retag it locally, so the build is skipped and the image pulled.
  if [ -n "${TARGET_IMAGE:-}" ]; then
    echo "Image under test: $TARGET_IMAGE (no local build)."
    docker compose -f "$compose_file" up -d --no-build
  else
    docker compose -f "$compose_file" up -d --build
  fi
  up_exit_code=$?

  echo "==> [$label] [2/4] Waiting for $service to finish..."
  docker compose -f "$compose_file" wait "$service"
  exit_code=$?
  # `compose wait` answers 0 when the service never started (a dependency failed at `up`):
  # the run is then a failure, not a pass without findings.
  if [ "$up_exit_code" -ne 0 ]; then
    echo "The stack did not start (docker compose up failed with code $up_exit_code): the service logs follow."
    docker compose -f "$compose_file" logs --no-color | grep -vE 'Running Changeset' | tail -60
    exit_code=1
  fi

  echo "==> [$label] [3/4] Logs of $service..."
  docker compose -f "$compose_file" logs "$service"

  echo "==> [$label] [4/4] Removing the stack..."
  # A stack left behind (its database volume included) would be reused by the next pass: retry once, then stop the run.
  if ! docker compose -f "$compose_file" down -v && ! docker compose -f "$compose_file" down -v; then
    echo "[$label] the stack could not be removed: no other pass runs on its leftovers."
    return "$TEST_MODULES_CLEANUP_FAILED"
  fi

  echo "----------------------------------------"
  echo "[$label] exit code: $exit_code"
  echo "----------------------------------------"
  return "$exit_code"
}

# test_modules_run <zap|k6> <pass function>: the passes TEST_MODULES asks for. <pass function> is called with the
# module name, or with "" for the single pass over the whole front when TEST_MODULES is unset or empty. Every
# module runs even when one fails; the failed modules are named at the end and the status is then 1.
test_modules_run() {
  local kind="$1" pass="$2" modules module status=0 failed=()
  modules="$(test_modules_select "$kind" "${TEST_MODULES:-}")" || return 1
  if [ -z "$modules" ]; then
    "$pass" "" || status=1
  else
    echo "==> $kind passes: $(tr '\n' ' ' <<<"$modules")"
    # An array, not `while read`: docker compose would read the rest of the list from stdin.
    local list=()
    mapfile -t list <<<"$modules"
    local pass_status
    for module in "${list[@]}"; do
      "$pass" "$module" </dev/null
      pass_status=$?
      if [ "$pass_status" -eq "$TEST_MODULES_CLEANUP_FAILED" ]; then
        echo "Stopping the $kind passes after $module: its stack is still there."
        return 1
      fi
      [ "$pass_status" -eq 0 ] || failed+=("$module")
    done
    if [ "${#failed[@]}" -gt 0 ]; then
      echo "Failed $kind modules: ${failed[*]}"
      status=1
    else
      echo "Every $kind module passed: $(tr '\n' ' ' <<<"$modules")"
    fi
  fi
  echo "----------------------------------------"
  echo "Final exit code: $status"
  echo "----------------------------------------"
  return "$status"
}
