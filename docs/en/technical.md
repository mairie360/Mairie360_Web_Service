# Mairie360_Web_Service — Technical documentation

## Dependency runtime maintenance — MAIR-436

Next and its matching lint config update to maintenance release `16.3.8`,
including their associated platform packages, after the seven-day delay.
The compatible image-runtime correction is scoped to Next's sharp dependency
(`^0.35.5`, locked `0.35.5`, prebuilt librsvg `2.63.2`). The transitive
source-map-js lock updates to `1.2.2` within existing parent ranges, after its
seven-day publication delay. Preserve the global PostCSS `8.5.28` override;
no unrelated package, contract, route, UI source or security policy changes.
`tests/dependency-runtime.test.cjs` checks installed versions against the lock
and exercises only a bounded ordinary SVG and source map, not an exploit.
The baseline fails four version assertions while both ordinary operations
already succeed. All six pass on the corrected dependency tree. Remaining
braces audit findings are not waived; merge and global MAIR-436 acceptance
remain pending independently of functional/unit/build checks.

## Shared footer — MAIR-180

The unchanged CI audit exposed the transitive tooling dependency
`brace-expansion@1.1.18`. Its lock entry now resolves to the compatible patched
`1.1.21`, with registry-verified integrity, as documented in
[the upstream advisory](https://github.com/advisories/GHSA-qhr7-859c-m2p7).
No audit threshold, workflow or security policy is relaxed.

The package is pinned to published `@mairie360/lib-components@2.3.0` (MAIR-825, Dashboard V2). Its provenance
(tarball, integrity, artifact hashes) is recorded in `tests/fixtures/shared-ui-releases.json` and checked by
`tests/shared-sidebar-footer.test.cjs`. The 2.x shell carries the « mairie / 360 » logo (no local
`public/mairie360-logo.png` any more), the light charte, no footer (MAIR-1092, 2.3), the « Accueil » PageHeader
variant (MAIR-1113) and the logout confirmation of the Header (MAIR-834). Contracts, APIs/BFFs and deployment approvals are unchanged.

[Module overview](module.md) · [Français](../fr/technical.md) · [README](../../README.md)

## Single front: sections, routes and shell

This repository is the single business front. The seven former fronts are merged into it, one section each; `Login_Web_Service` stays a dedicated front, and the Next.js server forwards data to the **single BFF** (`Mairie360_BFF`).

```mermaid
flowchart LR
  Browser --> Next["Mairie360_Web_Service"]
  Next --> BFF["Mairie360_BFF"]
```

| Section | Route | Mounted |
| --- | --- | --- |
| Dashboard | `/` | yes |
| Projects | `/projets` | yes |
| Calendar | `/calendrier` | yes |
| Messaging | `/messagerie` | yes |
| E-learning | `/e-learning` (course screen: `/e-learning/lecture`, without the shell) | yes |
| Settings | `/parametres` | yes |
| Administration | `/administration` (administrators only) | yes |

- The registry is `src/lib/sections.ts`. Routes are the French ones of the mockup: the BFF paths are served on the same origin by the proxy, so a page named after an English module (`/projects`) would shadow a data path (`POST /projects`). A test fails when a section route matches a contract path.
- The root layout renders one shell (`src/components/AppFrame`, the library `AccessibleShell`) around every section. The active entry follows the route; a destination inside this front goes through the client router, so the shell is not reloaded between sections: the navigation entries, the links of a section to another one (the shell catches a plain click on a link to a section route) and the scripts of the sections (`useSectionNavigation`). Every section is its route on this origin, whatever `*_FRONT_URL` of a former front is configured. The navigation only offers the modules the role of the session opens (`modules` of `GET /me`, MAIR-916), read once by the root layout.
- The account of the header is read once per document from `GET /me`; the commune comes from `COMMUNE_NAME`. A section completes them from its own data while the shell has none (the dashboard hands the account, the commune and the unread messages of its bootstrap).
- Code of one section lives under `src/modules/<section>/`; what every section shares lives in `src/lib/` and `src/components/`.

## Header bell (MAIR-1399, epic MAIR-1392)

The bell of the header is the same on every screen and belongs to the shell (`AppFrame`), not to a section:

- **Badge**: read at once on `GET /notifications/unread-count`, then kept by the stream `GET /notifications/ws` (two
  frames: `NOTIFICATION` with the new notification and the count, `UNREAD_COUNT` after a consumption). The browser
  opens the stream on this origin; `server.cjs` relays it to the single BFF like the messaging `/ws` (`Origin`, session
  cookie, `Authorization: Bearer` only, same caps). The stream carries no history: every connection reads the badge
  again. After a `4008` (a sixth socket evicted it) or five failed connections the badge is read every minute.
- **Panel**: a click on the bell opens the lib `NotificationList` (drawer, grouped by day), which reads
  `GET /notifications` (the 50 newest). The sentence and the link of a row come from the BFF (`label`, `href`); a
  link that is not a page of this origin is dropped (the row stays, without link).
- **Consuming**: a notification is unread until it is consumed, and consuming deletes it. Opening a row consumes it
  and opens its exact object (message, task, day of the event, course, sessions) with the client router; « Marquer
  comme lu » consumes one, « Tout marquer comme lu » all of them (`DELETE /notifications/{id}`, `DELETE
  /notifications`). A refused consumption reads the badge and the list again.
- Not on the course screen (`/e-learning/lecture`, focus route). The messaging no longer keeps mention alerts of its
  own: a mention is a notification like the others.
- E-mails: the business API e-mails each notification, or a digest every hour or every day (Paramètres >
  Notifications, « Fréquence des e-mails »; nothing with « Notifications par e-mail » off).

## Architecture and request handling

Next.js 15.5.25, React 19 and TypeScript application using the App Router. The browser calls same-origin routes; the Next.js server forwards data to **Mairie360_BFF**.

```mermaid
flowchart LR
  Browser --> Next["Mairie360_Web_Service"]
  Next --> BFF["Mairie360_BFF"]
```

The page loads one bootstrap response, maps it to `DashboardModule` and displays source unavailability. Quick actions navigate to the relevant interfaces. Reports remain marked as unavailable.

An upcoming-event selection uses the runtime `CALENDAR_FRONT_URL` and appends the mapped event's `date` (`YYYY-MM-DD`) and `event` (ID) query parameters. Existing query parameters are preserved; the general Calendar action still opens its configured base URL. No event fixture or deployment host is embedded in the page.

All six card commands resolve their current Project/Calendar destination through
the existing `validatedFrontHref` helper, just like AppShell. Only absolute
HTTP(S) URLs without embedded credentials are accepted; normalization is performed
on use, not cached in React state or at build time. Invalid/missing configuration
retains the existing no-navigation behavior without constructing a URL that can
throw. This changes no environment variable, server route, proxy or contract.

The generic proxy reads the versioned OpenAPI contract to allow paths and methods. It preserves query parameters, binary bodies, statuses and useful headers, filters transport headers, disables caching and does not automatically follow redirects. Its timeout is 15 seconds.

## Data and persistence

The following sources and limitations describe the associated BFF, which determines persistence for the displayed data.

Since MAIR-525 Mairie360_BFF reads the APIs directly, never another BFF: Core API supplies identity, Project API the projects and their tasks, Calendar API the events of the date range; its event dates can be `YYYY-MM-DD` or `DD-MM-YYYY` and are relayed unchanged, so `src/lib/dashboard-view.ts` normalizes them and skips an event whose date cannot be displayed. Project and task due dates use the numeric local-reference format (`01/12/2026`): BFF Project ISO 8601 instants keep the Europe/Paris day, date-only values retain their UTC day, and an unrecognized value is displayed unchanged. Explicit timezone formatters make this independent of the host timezone; event formatting is unchanged. The BFF has no database of its own and no business mutations. Since Mairie360_BFF MAIR-1234 those reads go to the single business API (`mairie360-api`), with the sessions held by the authentication API (`auth-api`): the test stacks of this front (`docker-compose*.yml`) run those two images, not the former five APIs.

Before parsing, the mapper validates Gregorian civil days, including leap years, and accepts deadlines only as the existing date-only formats or ISO date-time strings. Impossible dates and ambiguous free text stay verbatim; `Date.parse` must not invent a day. Event clocks must be HH:mm,00:00–23:59 (missing time retains00:00). `unusableEventCount` is computed locally from rejected display values, never added to the BFF DTO or used to rewrite its source status. Partial event results retain valid records and announce excluded ones. If every returned event is unusable, a labelled unavailable section replaces the false empty label and retains the general Calendar action. The existing guarded bootstrap GET provides explicit recovery; a later confirmed empty list restores the published empty state. UTC/Paris deadlines and the existing local event-clock representation remain unchanged; user-timezone preferences/DST interpretation are not implemented by this validation.

The overview is limited and does not replace complete module listings. Unavailable sources are flagged and missing metrics remain null or absent. Reports and population or performance metrics are not supplied by this contract.

React state manages display and pending operations. This repository defines no business database of its own; save guarantees come from the BFF and its sources described above.

## Installation and local startup

Use Node.js 24.21.0 (the version pinned in CI and Docker) to reproduce the contract job and npm with the committed lockfile. Other job and Docker versions are detailed below.

Private `@mairie360/*` dependencies require GitHub Packages access. Set `NODE_AUTH_TOKEN` in the environment to a token allowed to read these packages, as configured in `.npmrc`. Do not commit its value.

```bash
npm ci
```

Create `.env.local` in the repository root. Example for Mairie360_BFF running on the same machine:

```dotenv
MAIRIE360_BFF_URL=http://localhost:4000
```

Start Mairie360_BFF (and the services it depends on), then start the web service. Port `5007` below is an explicit local choice to avoid collisions; it is not a claim about ports in every Compose file.

```bash
npm run dev -- --port 5007
```

Open `http://localhost:5007`. To run the build with the Next.js script:

```bash
npm run build
npm run start -- --port 5007
```

## Configuration

Values below are local examples or explicitly described behavior, not production credentials.

| Variable or precedence | Example / stated fallback | Purpose |
| --- | --- | --- |
| `MAIRIE360_BFF_URL` → `BFF_MAIRIE360_BASE_URL` | http://localhost:4000 | Left-to-right proxy precedence; configure an HTTP(S) URL explicitly. Missing or invalid configuration returns an uncached 503 without contacting an upstream. |
| `JWT_PUBLIC_KEY` | `-----BEGIN PUBLIC KEY-----…` | Ed25519 public key (SPKI PEM) of the authentication API, the one the BFF and the APIs use; several blocks during a rotation, `\n` escapes accepted. The guard and the role the shell shows trust only a session JWT it verifies; without a usable key every page answers an uncached 503. |
| `MAIRIE360_FRONT_URL` | http://localhost:5000/ | Public origin of this front: same-origin guards, server-side reads and the URL of every section. |
| `ELEARNING_STORAGE_ORIGIN` | — | Origin of the object storage of the e-learning course files (e.g. `https://mairie360-elearning.s3.fr-par.scw.cloud`). Added to the CSP `connect-src` at each request so that an administrator's browser can `PUT` a PDF or video to the presigned URL the BFF gives (`POST /elearning/admin/uploads`); unset, uploads are blocked by the CSP. |
| `COMMUNE_NAME` | — | Commune named by the shared header; hidden when unset. |
| `FEATURE_FLAGS` | `*` in every local and test stack | Feature flags of the instance (MAIR-1463), read by the server at each request: comma-separated flag names, or `*` for every flag. Unset or empty, every feature is disabled. Never a `NEXT_PUBLIC_*` variable: the image is promoted without a rebuild. |
| `LOGIN_FRONT_URL` | — | Validated runtime Login origin: the sign-in page an anonymous, refused or signed-out agent is sent to. This front never calls it. |
| `COOKIE_DOMAIN` | .mairie.example | Parent domain of the instance. It no longer scopes the session cookies, which are host-only (`__Host-accessToken`, `__Secure-refreshToken` in production, plain names outside it: the names follow `NODE_ENV`, so `npm run start` over HTTP already uses the prefixed ones): this front sets them itself when Login hands the session over with a one-time code (`GET /api/auth/handoff`), renews or ends it. It still scopes the sidebar preference, and in production lets the front expire the shared cookies the former fronts set on that domain. |
| `TRUST_INGRESS_IP_HEADERS` | unset | `true` forwards the ingress `X-Forwarded-For` / `X-Real-IP` with the session renewal and end, so that the authentication API limits each agent rather than the BFF. Set it only behind an ingress that owns those headers; the authentication API must list the BFF in `TRUSTED_PROXIES`. |
| `WS_MAX_CONNECTIONS` | `1000` | Messaging WebSocket sockets the relay holds at once (handshakes in progress included); past it a new one gets `429` with `Retry-After: 30`. |
| `WS_MAX_CONNECTIONS_PER_CLIENT` | `20` | Same cap per agent address. Only applied with `TRUST_INGRESS_IP_HEADERS=true` (the address is then the ingress `X-Real-IP`); without it every socket may come from the ingress, so only the global cap applies. |
| `PROJECT_FRONT_URL`, `CALENDAR_FRONT_URL`, `MESSAGE_FRONT_URL`, `ELEARNING_FRONT_URL`, `SETTINGS_FRONT_URL`, `ADMINISTRATION_FRONT_URL` | — | Former front URLs: they no longer decide the destination of a section, which is always its route on this origin (`MAIRIE360_FRONT_URL`). |

Inside a container, `localhost` refers to that container. Use the BFF service DNS name on the Docker network or a reachable host address. Compose files sometimes include other services and legacy settings; check effective URLs and ports before using them.

## Feature flags (MAIR-1463)

A feature is shipped disabled until the recette validates it (epic MAIR-1457). The flags of the instance come from `FEATURE_FLAGS`, which the Helm chart of Deploiment injects into every front (`*` in dev and staging, the validated list in prod); the docker compose stacks of this repository set `*`. A flag name is lowercase kebab-case named after the feature (`project-budget`), never a ticket number, and is declared in Deploiment's `features.yaml`; an invalid entry is ignored with a warning, a name no code checks enables nothing.

- `src/lib/feature-flags.ts`: `parseFeatureFlags`, `readFeatureFlags` (the server environment, at each request), `isFeatureEnabled`, and the serializable shape `{ all, names }`.
- The root layout reads the flags on the server and hands them to `FeatureFlagsProvider` (`src/components/FeatureFlagsProvider`, also `useFeature(name)`).
- A button, a menu entry or a block: wrap it in `<Feature name="…">` (`src/components/Feature`, optional `fallback`). A disabled feature leaves nothing in the DOM; wrap the whole `li` or region so no empty list item or landmark is left.
- A page: call `requireFeature('…')` (`src/lib/require-feature.ts`) first in its server component: a direct access answers Next's 404. The BFF routes of a disabled feature already answer 404 on the BFF side.

## Routes and data contract

Inventory extracted from `contracts/openapi.json`, rebuilt from the published `@mairie360/bff-mairie360-openapi` package (version pinned in `package.json`). Replace brace parameters with real identifiers. Detailed types, required fields, responses and any examples are defined in that contract; the package, generated by orval, only types success responses (`2XX`): BFF errors are not part of the contract and are forwarded unchanged.

These data paths are exposed at the same origin through the proxy; Next.js pages are separate. `/openapi.json` and `/swagger.json` are also forwarded. Open the `/docs` Swagger UI directly on the BFF.

| Method | Path | Declared body | Success response |
| --- | --- | --- | --- |
| GET | `/health` | — | 2XX, no typed body |
| GET | `/check_apis` | — | 2XX, no typed body |
| GET | `/dashboard/bootstrap` | — | 2XX `DashboardBootstrap` |
| PUT | `/dashboard/onboarding` | — | 2XX (204) |
| GET | `/search?q=…&limit=…` | — | 2XX `GlobalSearchResponse` (header global search, called by the lib `createBffSearchSource`) |

### Pages and local adapters

| Page | Source |
| --- | --- |
| `/` | [src/app/page.tsx](../../src/app/page.tsx) |

The only route handler is the BFF proxy [src/app/[...path]/route.ts](../../src/app/%5B...path%5D/route.ts): all business data goes through the operations of `contracts/openapi.json`. The session routes of the lib complete it: `POST /api/auth/refresh`, `POST /api/auth/logout` and `GET /api/auth/resume`. This front owns the session: it renews and ends it through the single BFF (`POST /auth/refresh`, `POST /auth/logout`, which relay the authentication API) and writes both cookies itself. Those two operations are server-only: the catch-all proxy answers 404 for every `/auth/*` path.

## Session, permissions and errors

This front consumes a single BFF, Mairie360_BFF, and a single OpenAPI contract; it never calls BFF User directly (the displayed first name comes from `/dashboard/bootstrap`). The generic proxy uses an explicit Bearer header or, when absent, the `accessToken` cookie. Business permissions remain those of the BFF and its sources.

The AppShell account menu posts to `/api/auth/logout`: the front revokes the refresh token through the single BFF (204 from the authentication API), expires both cookies, and always opens the validated runtime `LOGIN_FRONT_URL`. A refused or failed revocation still expires both cookies (`session_revoked: false`) and the agent lands on Login all the same, never on a retry. When the front server cannot be reached, the agent still lands on Login, but the cookies are not cleared since no answer came back to expire them. Without a refresh cookie the cookies are expired without calling the BFF. A business 401 is renewed by the proxy itself, or by the browser through `/api/auth/refresh` when the refresh cookie (path `/api`) did not reach the proxy; only a refused renewal opens Login once. Aborted responses cannot navigate, and 403/503/network errors do not log out.

The generic proxy returns 400 for an invalid path, 404 for a path outside the contract, 405 for a disallowed method and 502 when the service is unreachable or times out. Upstream responses are preserved, including empty 204/205/304 bodies. On `/dashboard/bootstrap`, Mairie360_BFF returns 401 for a rejected session and 502 when the user context is unavailable (and, from its `mair-121` branch on, 503 when an upstream URL is not configured); the page shows the `error.message` of these responses.

Before rendering, [src/middleware.ts](../../src/middleware.ts) verifies the access cookie against `JWT_PUBLIC_KEY` (the authentication API's Ed25519 public key, several PEM blocks during a rotation): a session is a JWT whose EdDSA signature, issuer `mairie360-core`, audience `mairie360`, subject and expiry check out. A forged or unsigned cookie is treated like an expired one, and without a usable key every page answers 503. The role the shell shows (navigation, Administration entry) is read from the verified claims only ([src/lib/verified-role.ts](../../src/lib/verified-role.ts)). No script keeps the session JWT in browser storage: the shell wipes once the copies the former fronts left in `localStorage` (`mairie360.auth.jwt`, `mairie360.projects.jwt`, [src/lib/legacy-jwt-storage.ts](../../src/lib/legacy-jwt-storage.ts)). Anonymous pages open validated Login; expired cookies are renewed through `/api/auth/resume`, which returns to the page or opens Login when the renewal is refused. Missing/unsafe Login fails503uncached. Data/metadata without a usable cookie return JSON401/no-store, never a cross-origin redirect; JSON metadata paths are explicitly matched. The BFF still authorizes every piece of data. Allowed pages retain the unchanged per-request nonce CSP forwarded to Next.js. Every response retains static security headers and disabled X-Powered-By. Style attributes are refused (`style-src-attr 'none'`): components style through classes and set computed geometry through the CSSOM (`useCssProperties` of the lib `react` entry), never a `style` prop. Violations are reported (`report-to csp-endpoint` with the `Reporting-Endpoints` header; browsers without the Reporting API send none) to the public route [src/app/api/csp-report/route.ts](../../src/app/api/csp-report/route.ts) (`application/csp-report` or `application/reports+json`, 16 kB cap, 204), which logs one line per violation — directive, blocked origin or keyword, page path without query string — and forwards nothing to the BFF. New external resources still require an explicit CSP change.

## Synchronization and verification

### Responsive Dashboard cards (MAIR-371)

The page explicitly uses one `minmax(0, 1fr)` grid track below the existing
two-column desktop breakpoint. Dashboard-scoped CSS allows cards to shrink,
wraps long project/task/event labels, keeps heading actions non-shrinking,
and restores the local reference's project-row boundaries and card shadows.
It does not hide horizontal overflow or change bootstrap data, navigation,
AppShell, dependencies or environments. Browser verification must measure the
scrolling **main** as well as the document at 390×844, 768×1024 and 1280×720;
component and CSS guards alone cannot prove fit. Event columns retain their
existing 1/2/3-column breakpoints.

This front's only contract is the published `@mairie360/bff-mairie360-openapi` package, pinned to an exact version: a release `X.Y.Z`, or, while no release is cut, the `0.0.0-dev.<sha>` package the CICD publishes for the current commit of Mairie360_BFF `main` (MAIR-509), or, once that commit is released on staging, the `0.0.0-staging.<sha40>` package of the same commit, preferred on a staging release for readability (MAIR-600; no range, no `0.0.0-staging.<short sha>`; `scripts/contract-version.mjs` holds the policy; the stacks run the upstream images on the moving tag of the stage under test, `${UPSTREAM_TAG:-dev}`, MAIR-998), never the local BFF checkout. To adopt a newly published version:

A pull request may also pin `0.0.0-pr-<n>-<sha7>`, the preview the CICD publishes for an open pull request of the BFF (MAIR-1244), to test a contract change before the BFF merges it; the `contract_pins` check of mairie360/CICD fails until it is replaced by the `0.0.0-dev-<sha7>` of the merge commit.

```bash
npm install --save-exact @mairie360/bff-mairie360-openapi@<version>
npm run contracts:sync
npm run contracts:check
npm run test:contracts
npm run lint
npm run build
```

`contracts:sync` rebuilds `contracts/openapi.json` from the installed package (orval output read by `tests/support/orval-contract.ts`, shared with the BFFs). The code imports its types straight from the package (`@mairie360/bff-mairie360-openapi/model`); no `.d.ts` is generated. `contracts:check` fails if the version is not `X.X.X`, if the installed package differs from `package.json`, if `contracts/openapi.json` no longer matches the package. The security and performance stacks use the `ghcr.io/mairie360/bff-mairie360` image of the same version (enforced by a test). These commands need the package installed with `NODE_AUTH_TOKEN` (private package). `test:contracts` runs the Node tests without coverage; `npm test` runs the same tests with a 60% minimum on lines, branches and functions (source-mapped onto the `.ts` files).

### Tests against a contract-driven mock server

- `tests/bff.mock-servers.test.cjs` follows each call end to end: same-origin browser `fetch` (generated `bffMairie360` operations through `requestBff`) → Next.js route handler → a real local HTTP server simulating Mairie360_BFF, driven by `contracts/openapi.json`, hence by the published contract. The mock rejects paths, methods and query parameters missing from the contract and validates success responses (mocked errors are marked `outOfContract`, since orval does not type them); Mairie360_BFF is the only reachable origin, any other call fails the test. The only deliberate exception is `/openapi.json` / `/swagger.json`, forwarded by the proxy.
- `tests/network-contract.test.cjs` analyses the sources: every `bffMairie360` call is an operation of the generated client, no path is written by hand, axios is only used by `src/lib/bff-client.ts`, and `fetch` is only called by `src/lib/bff-client.ts` and `src/lib/bff-proxy.ts`. It also checks that `contracts/` holds a single contract, that the catch-all proxy is the only route handler, that only it forwards to Mairie360_BFF, and that the published contract package and snapshot match. It also loads every `src/**/*.ts` module so coverage counts them.
- `tests/dashboard-view.test.cjs` checks the mapping of `/dashboard/bootstrap` onto `DashboardModule` (`src/lib/dashboard-view.ts`) with contract-valid payloads.
- `tests/support/openapi-contract.ts`, `contract-mock-server.ts` and `orval-contract.ts` are verbatim copies of the BFFs' ones (`Mairie360_BFF`, `BFF_Calendar`); keep them identical.

For documentation-only changes, check links, accuracy in both languages and `git diff --check`; do not regenerate contracts without changing their source.

## CI/CD and Docker execution

The `contracts.yml` job uses Node.js 24.21.0 and immutable commit references for `actions/checkout` and `actions/setup-node` (both v7). It runs on pull requests, manual dispatch and pushes to `main` only (MAIR-436); it installs with `npm ci`, checks contracts and runs the associated tests.

`cicd.yml` calls `mairie360/CICD/.github/workflows/frontend-cicd.yml` pinned to a CICD commit, with the same `cicd_version` and `node_version: "24.21.0"`. It runs on pull requests, on manual dispatch and on pushes to `main` only; its token is read-only by default and only the job calling the release pipeline gets `contents`, `packages` and `id-token` write scopes (MAIR-436, `tests/workflow-permissions.test.cjs`). The required Semgrep job runs alongside lint and npm audit; only the reusable workflow's declared Codecov and n8n secrets are passed. `.npmrc` applies a seven-day minimum release age to new package resolutions without an exclusion. Reusable steps and GitHub environments determine actual checks, publications and deployments.

The Dockerfile pins `NODE_VERSION=24.21.0` (official bookworm-slim image pinned by digest) and the Next.js `standalone` build; the image command is `["node", "server.cjs"]`, the Node server around Next that also relays the messaging WebSocket `/ws` to the single BFF (`server/ws-relay.cjs`; a route handler cannot accept an HTTP upgrade). Image ports and Compose mappings can differ from the local port suggested above.

Before running Docker, check service variables, build secrets and networks in the repository files. Green CI validates its jobs; it does not prove business-service availability in a remote environment.

### ZAP and k6 module passes (MAIR-1406)

`scripts/test-modules.sh <zap|k6>` prints the modules of the two stacks, one per section of `src/lib/sections.ts` (`dashboard`, `projects`, `calendar`, `messages`, `training`, `settings`, `admin`); the list lives in `scripts/test-modules-lib.sh`, which `security_test.sh` and `performance_test.sh` source. The staging promotion of mairie360/CICD runs one matrix job per module with `TEST_MODULES=<module>`. `TEST_MODULES` takes a comma- or space-separated list or `all` (every module, in a row, each on a fresh stack); unset or empty keeps the single pass over the whole front. A ZAP module pass still spiders the front from `/` (the dashboard, the shared shell, the assets and the BFF paths relayed by the proxy) with a copy of `.zap/rules.tsv` that puts the pages of the other sections out of scope (`*  OUTOFSCOPE` lines, which `zap-baseline.py` turns into exclusions of its scan context); a k6 module pass plays only that section's journeys (`MODULES` of `load-test.js`, selected by `LOAD_TEST_MODULE`) with the same two scenarios and only that section's endpoint thresholds plus the shared ones. `tests/test-modules.test.cjs` checks the list, the selection and that the module passes together scan every page and load every journey and threshold of the single pass.

ZAP session of a pass (MAIR-1412): the shell only renders Administration to a session JWT whose `role` claim is `Admin`, so with the user session (`ACCESS_TOKEN`, `role=user`) the spider never reached the administration pages and the scan still passed. `stack_secrets.sh` also signs `ADMIN_ACCESS_TOKEN` (user 2, `role=Admin`), and `test_modules_zap_session` of `scripts/test-modules-lib.sh` picks the session of each pass: the `admin` pass sends the administrator session on every request; every other module keeps the user session, as before; the single pass keeps the user session and turns on a second replacer rule of `docker-compose-security.yml` that sends the administrator session on the dashboard document (whose shell then renders the Administration button) and on the `/administration` pages only. That button navigates through the client router (no `href`), so only the AJAX spider follows it: the `admin` pass reaches it every time, the single pass only when its 3-minute AJAX budget gets that far. `tests/test-modules.test.cjs` checks the session of every pass and the URLs of that rule.

### Comparison with the artifact (MAIR-1388, epic MAIR-1386)

The `design_match` job of the CI (mairie360/CICD `actions/design-match`, informative until MAIR-1376) compares
the front with the 49 frames of the artifact « Front unique Mairie360 »; its summary lists, per frame, the share of
differing pixels, the texts whose computed style differs (grouped by lib component) and the `--mairie-*` variables
that differ. Everything it needs lives in `design-match/`:

- `artifact/`: the copy of the artifact's files (the artifacts are private on claude.ai, the CI cannot fetch them).
  Copy them again when the artifact is validated, except `maquette/driver.js`: the engine serves its reference
  copy (the same in every artifact), which the front's Semgrep would refuse (`postMessage` to `'*'`). Frame ids
  are stable, the plan maps them. One change to redo at each copy: in `calendrier.html` the localStorage constant
  `KEY` is renamed `STORE_NAME`, because Gitleaks' `generic-api-key` rule reads `const KEY = '…'` as a secret.
- `design-match.json`: the plan, frame → route, scenario of the simulated BFF and steps (grammar of the artifact's
  `maquette/driver.js`); a frame the front cannot reach yet carries `skip` with the reason (the project detail and
  the course reader, not in the dataset yet; the realtime delay; the navigation band that unfolds on hover; the
  Security tab the administration console does not have yet).
- `mock-bff.mjs` + `dataset.mjs` + `contract-sample.mjs`: the simulated single BFF. It serves the shared dataset of
  the artifact (Claire Martin, the fixed clock 2026-12-07) under the scenario the engine asks for before each frame
  (`default`, `empty`, `error`, `calendar-unavailable`, `loading`), the smallest contract answer for any other read,
  and mints the session cookie (`/__design-match/cookies`, an unsigned JWT: the front's guard only reads its expiry).
  `tests/design-match-dataset.test.cjs` validates every answer against `contracts/openapi.json` and checks that the
  plan maps every frame of the copy.
- `start.mjs`: starts the simulated BFF (4010) and the production build of the front (5000).

Locally: `npm run build`, `node design-match/start.mjs`, then the engine of a mairie360/CICD checkout:
`node actions/design-match/run.mjs --plan <front>/design-match/design-match.json --out /tmp/design-match` (with
`CHROMIUM_PATH` pointing at a Chromium; `--frames <id,...>` to iterate on a few frames).

Rules of the section sheets, kept by `tests/section-styles-guard.test.cjs`: no `font-family`, no `font-size` in
pixels (a `--mairie-text-*` token, or `rem` where no token fits), no rule on a bare element (html, body, a heading,
a control) outside the base sheet; an exception names its selector and why. A section's loading state renders no `<main>`
of its own (the shell's is the only one): administration and settings use the shared `SectionLoading`
(`src/components/SectionLoading`: the title, the lib's skeletons, the status for screen readers only), the other
sections draw their own first paint (MAIR-1378 to MAIR-1380). `e2e/frame.spec.ts` checks, on every section, the 16 px root, the lib font
and the field height of the lib's control scale.

### End-to-end journeys (MAIR-603)

`./e2e_test.sh` starts `docker-compose-e2e.yml` (the performance stack with a Playwright runner in
place of k6) and runs the journeys of `e2e/`: the widgets of an agent showing their own project and task (created through Project API), the same project hidden from an agent outside it (checked once that agent's empty panels have loaded), a forged session refused, and the `307` redirect of a visitor without a session. The prod promotion runs the same script on
the verified `staging-<sha>` image (`e2e_tests` job, mairie360/CICD `actions/e2e/fronts`,
MAIR-602) and blocks the release when a journey fails or when the folder is missing. The report
(HTML, traces and videos of the failed journeys) is kept in `e2e-report/`. For local iterations,
start the stack with `docker compose -f docker-compose-e2e.yml up -d mairie360-front` and run
`E2E_BASE_URL=http://localhost:5000 npm run e2e` (after `npm run e2e:install`); tear it down with
`docker compose -f docker-compose-e2e.yml down -v` before a new run.

The bell journeys (`e2e/notifications.spec.ts`, MAIR-1400) play the five kinds of notification on the real stack:
a mention reaching the bell of an open page through the stream (F51), an assigned task, an event invitation, a
training reminder and a sign-in alert, each opened from the panel onto its exact object, plus « Tout marquer comme
lu ». They use accounts 60 and 61 of `e2e/seed/notifications.sql` (loaded after `init-test.sql`) and read the e-mails
the business API sent in the journal of the stack's fake Resend (`fake-resend`, WireMock, `E2E_FAKE_RESEND_URL`); the
mailer and the sign-in alerts run every two seconds there.

The e-mail change journey (`e2e/settings.spec.ts`, MAIR-1512) uses account 62 of `e2e/seed/settings.sql`, which no other
journey may use: it asks for a new address, takes the link from the same Resend journal, confirms it on the
authentication API like Login does, and reads the new address back.

## Troubleshooting

Associated BFF diagnostics: Inspect `sources.projects`, `sources.tasks` and `sources.calendar` before interpreting an empty list. A `null` count means unavailable data. Check the same session in the business BFFs to understand visibility differences.

For a proxy error, compare the path and method with the inventory, then check the BFF URL and session. For a 401 after navigating between modules, check the `accessToken` cookie, its domain and BFF User. A 404 for a requirement described in `BACKEND.md` may refer to a feature that is only proposed.

## Repository reference

- [src/app/page.tsx](../../src/app/page.tsx)
- [src/lib/bff-client.ts](../../src/lib/bff-client.ts)
- [src/lib/bff-proxy.ts](../../src/lib/bff-proxy.ts)
- [src/app/[...path]/route.ts](../../src/app/%5B...path%5D/route.ts)
- [contracts/openapi.json](../../contracts/openapi.json)
- [src/lib/dashboard-view.ts](../../src/lib/dashboard-view.ts)
- [scripts/contracts.mjs](../../scripts/contracts.mjs)
- [package.json](../../package.json)
- [.github/workflows/contracts.yml](../../.github/workflows/contracts.yml)
- [.github/workflows/cicd.yml](../../.github/workflows/cicd.yml)
- [Dockerfile](../../Dockerfile)
- [docker-compose.yml](../../docker-compose.yml)

Historical supplements: [BFF.md](../../BFF.md), [BACKEND.md](../../BACKEND.md). Proposed requirements must remain distinct from implemented behavior.
