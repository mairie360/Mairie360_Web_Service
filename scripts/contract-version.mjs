// Accepted versions for the @mairie360/bff-*-openapi contract package.
//
// - `X.Y.Z`: release published by semantic-release.
// - `0.0.0-dev.<sha40>`: package published by the CICD Release Dev job for each commit of the BFF's
//   `main` (MAIR-509).
// - `0.0.0-staging.<sha40>`: the same commit once released on staging (MAIR-600).
// - `0.0.0-dev-<sha7>` / `0.0.0-staging-<sha7>`: the same packages as the single BFF (Rust) publishes them, in the
//   format of the APIs.
// - `X.Y.Z-dev.N` / `X.Y.Z-rc.N`: the packages mairie360/CICD v6 publishes for a commit of `main` and for the same
//   commit once on staging.
// - `0.0.0-pr-<n>-<sha7>`: preview of an open pull request of the BFF (MAIR-1244, dist-tag `pr`), so that a
//   front pull request can be tested against a contract change before the BFF merges it. The `contract_pins`
//   check of mairie360/CICD fails while such a pin remains: replace it by the `0.0.0-dev-<sha7>` of the merge
//   commit before merging.
// The stacks do not run the image built from that commit: they run the BFF image of the stage under
// test, `${UPSTREAM_TAG:-dev}` (MAIR-998), so the package is only bumped when the code needs it.
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;
const PRERELEASE_VERSION = /^0\.0\.0-(dev|staging)\.([0-9a-f]{40})$/;
const SHORT_PRERELEASE_VERSION = /^0\.0\.0-(dev|staging)-[0-9a-f]{7}$/;
const NUMBERED_PRERELEASE_VERSION = /^\d+\.\d+\.\d+-(dev|rc)\.\d+$/;
const PREVIEW_VERSION = /^0\.0\.0-pr-[1-9]\d*-[0-9a-f]{7}$/;

export function isAcceptedContractVersion(version) {
  return typeof version === 'string' && (RELEASE_VERSION.test(version) || PRERELEASE_VERSION.test(version) || SHORT_PRERELEASE_VERSION.test(version) || NUMBERED_PRERELEASE_VERSION.test(version) || PREVIEW_VERSION.test(version));
}

