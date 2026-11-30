#!/usr/bin/env bash
# RGAA accessibility test of the dashboard front (MAIR-316 / MAIR-317), same shape as security_test.sh.
# The rgaa job of mairie360/CICD promote-prod.yml exports IMAGE_REF=<image>@<staging digest>; locally
# the front is built from the Dockerfile (NODE_AUTH_TOKEN needed for the @mairie360 packages), or
# point IMAGE_REF at a published image, e.g. IMAGE_REF=ghcr.io/mairie360/mairie360-front:dev.

COMPOSE_FILE="docker-compose-accessibility.yml"
SERVICE_NAME="a11y"

# One run at a time per checkout: a second run would empty rgaa-report/ under the first one.
if command -v flock >/dev/null 2>&1; then
  exec 9>".rgaa-run.lock"
  flock -n 9 || { echo "Another accessibility run is using this checkout." >&2; exit 1; }
fi

# A fresh report before anything can fail: an early failure must not leave the previous run's
# summary.md behind, nor files of states since removed from rgaa.yaml.
{ rm -rf rgaa-report && mkdir -p rgaa-report .rgaa-ai-cache; } || { echo "Cannot reset rgaa-report/." >&2; exit 1; }

if [ -z "${IMAGE_REF:-}" ]; then
  echo "==> [0/4] Building mairie360-front:local from the Dockerfile..."
  docker build -t mairie360-front:local --secret id=node_auth_token,env=NODE_AUTH_TOKEN . || exit 1
  export IMAGE_REF="mairie360-front:local"
fi
echo "==> Front under test: $IMAGE_REF"

# RGAA engine at the cicd_version pinned in .github/workflows/cicd.yml (override with CICD_VERSION).
# The pin is a commit SHA (a clone by branch name cannot take one), a tag or a branch: fetch that
# one ref, shallow. A copy fetched here records its ref in .rgaa-ref and is fetched again when the
# pin changes. Without that file, a cicd-repo/ is used as is only in GitHub Actions (the CI checks
# the engine out itself); locally the script stops instead of deleting it, since it may be a
# clone holding local work.
CICD_DIR="cicd-repo"
CICD_VERSION="${CICD_VERSION:-$(sed -n 's/^[[:space:]]*cicd_version:[[:space:]]*"\{0,1\}\([^"[:space:]#]*\).*/\1/p' .github/workflows/cicd.yml | head -n 1)}"
if [ -d "$CICD_DIR" ] && [ ! -f "$CICD_DIR/.rgaa-ref" ] && [ "${GITHUB_ACTIONS:-}" != "true" ]; then
  echo "$CICD_DIR/ was not fetched by this script (no .rgaa-ref) and may hold local work: move or delete it, then run again." >&2
  exit 1
fi
if [ ! -f "$CICD_DIR/tests/a11y/run.sh" ] ||
  { [ -f "$CICD_DIR/.rgaa-ref" ] && [ "$(cat "$CICD_DIR/.rgaa-ref")" != "$CICD_VERSION" ]; }; then
  if [ -z "$CICD_VERSION" ]; then
    echo "No cicd_version found in .github/workflows/cicd.yml (set CICD_VERSION)." >&2
    exit 1
  fi
  echo "==> Fetching mairie360/CICD $CICD_VERSION into $CICD_DIR/..."
  rm -rf "$CICD_DIR"
  git init --quiet "$CICD_DIR" &&
    git -C "$CICD_DIR" fetch --quiet --depth 1 https://github.com/mairie360/CICD "$CICD_VERSION" &&
    git -C "$CICD_DIR" -c advice.detachedHead=false checkout --quiet FETCH_HEAD || exit 1
  printf '%s\n' "$CICD_VERSION" > "$CICD_DIR/.rgaa-ref"
fi
A11Y_RUNNER_IMAGE="$(cat "$CICD_DIR/tests/a11y/runner-image")"
export A11Y_RUNNER_IMAGE
RGAA_UID="$(id -u)"
RGAA_GID="$(id -g)"
export RGAA_UID RGAA_GID

# Fresh Ed25519 key pair for this run (MAIR-680): Core signs the session JWTs with it, the other
# services only get the public key and the RGAA engine signs its sessions with the private one. Nothing is committed.
# shellcheck source=stack_secrets.sh
source ./stack_secrets.sh || exit 1

echo "==> [1/4] Starting the stack and the RGAA run..."
docker compose -f "$COMPOSE_FILE" up -d
UP_EXIT_CODE=$?

echo "==> [2/4] Waiting for the end of the RGAA run..."
docker compose -f "$COMPOSE_FILE" wait "$SERVICE_NAME"
EXIT_CODE=$?
# `compose wait` answers 0 when the runner never started (a seeder or an API failed at `up`).
[ "$UP_EXIT_CODE" -eq 0 ] || EXIT_CODE=1

echo "==> [3/4] Printing the run (logs; report in rgaa-report/)..."
docker compose -f "$COMPOSE_FILE" logs "$SERVICE_NAME"
# The stack is removed below: print it now when something failed, the CI job cannot dump the
# containers afterwards.
[ "$EXIT_CODE" -eq 0 ] || docker compose -f "$COMPOSE_FILE" logs --no-color --tail 100 | grep -v 'Running Changeset'

echo "==> [4/4] Removing the containers..."
docker compose -f "$COMPOSE_FILE" down -v

echo "----------------------------------------"
echo "Final exit code: $EXIT_CODE"
echo "----------------------------------------"

exit $EXIT_CODE
