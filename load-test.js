import http from 'k6/http';
import { check, sleep, group } from 'k6';

// ---------------------------------------------------------------------------
// k6 load test of the single front (Mairie360_Web_Service).
// One block of scenarios per section, run side by side against the routes the Next.js server really
// serves: the page of the section (Next.js render behind the authentication middleware), then the
// reads and writes that page sends, relayed by the same-origin proxy to the single BFF.
//   * dashboard: `/`, /health and the /dashboard/bootstrap aggregation. Its only write is the
//     once-per-account PUT /dashboard/onboarding, so it has no write scenario;
//   * projects: `/projets` and the /projects-page read; then the project creation and deletion a
//     user performs from the page, POST then DELETE /projects.
// Authentication goes through the accessToken cookie, like in the browser: the proxy turns it into
// Authorization: Bearer for the BFF.
// ---------------------------------------------------------------------------

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';
// Session of the user of init-test.sql (sub=2): an EdDSA JWT signed like Core by performance_test.sh
// with the run's key. k6 cannot sign Ed25519, so the token is passed in.
const ACCESS_TOKEN = __ENV.ACCESS_TOKEN;
// User inserted by init-test.sql (token `sub`).
const USER_ID = __ENV.PERF_USER_ID || '2';
// Group seeded by init-test.sql for the test user: every project needs one.
const GROUP_ID = __ENV.PERF_GROUP_ID || 'group-1';

const STAGES = [
  { duration: '30s', target: 20 }, // ramp up
  { duration: '1m', target: 20 }, // plateau
  { duration: '10s', target: 0 }, // ramp down
];
const reads = (exec) => ({ executor: 'ramping-vus', startVUs: 0, stages: STAGES, exec, gracefulRampDown: '5s' });

export const options = {
  scenarios: {
    dashboardReads: reads('dashboardReads'),
    projectsReads: reads('projectsReads'),
    // Few VUs on purpose: every iteration writes twice in the Project API database.
    projectsWrites: { executor: 'constant-vus', vus: 3, duration: '1m40s', exec: 'projectsWrites' },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'], // < 1% of HTTP errors
    checks: ['rate>0.99'], // a redirect (307) is not an HTTP error: the checks catch it
    'http_req_duration{endpoint:page}': ['p(95)<800'], // Next.js page render of a section
    'http_req_duration{endpoint:health}': ['p(95)<150'], // same-origin proxy -> BFF /health
    'http_req_duration{endpoint:dashboard}': ['p(95)<1200'], // proxy + BFF aggregation + upstreams
    'http_req_duration{endpoint:projects}': ['p(95)<700'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:project-create}': ['p(95)<1000'], // proxy -> BFF -> Project API insert
    'http_req_duration{endpoint:project-delete}': ['p(95)<1000'], // proxy -> BFF -> Project API delete
  },
};

function sessionToken() {
  if (!ACCESS_TOKEN) throw new Error('ACCESS_TOKEN is not set: run ./performance_test.sh, which signs it.');
  return ACCESS_TOKEN;
}

export function setup() {
  return { token: sessionToken() };
}

/** The page of a section and one data read of that page, with the session cookie. */
function sectionReads(data, { route, read, endpoint }) {
  const cookie = { Cookie: `accessToken=${data.token}` };
  // redirects: 0: a redirect (e.g. to the Login front when the cookie is refused) must fail the
  // check instead of being followed outside the stack.
  const pageParams = { headers: cookie, redirects: 0, tags: { endpoint: 'page' } };
  const dataParams = { headers: { ...cookie, Accept: 'application/json' }, redirects: 0, tags: { endpoint } };

  group('pages', () => {
    const page = http.get(`${BASE_URL}${route}`, pageParams);
    check(page, { [`page ${route} 200`]: (r) => r.status === 200 });
  });

  group('health', () => {
    const res = http.get(`${BASE_URL}/health`, { headers: cookie, redirects: 0, tags: { endpoint: 'health' } });
    check(res, { 'health 200': (r) => r.status === 200 });
  });

  group(`${endpoint} reads`, () => {
    // Browser path of the page (the generated client calls the BFF path as is), not a route of the front.
    const response = http.get(`${BASE_URL}${read}`, dataParams);
    check(response, { [`${read} 200`]: (r) => r.status === 200 });
  });

  sleep(1);
}

export function dashboardReads(data) {
  sectionReads(data, { route: '/', read: '/dashboard/bootstrap', endpoint: 'dashboard' });
}

export function projectsReads(data) {
  sectionReads(data, { route: '/projets', read: '/projects-page', endpoint: 'projects' });
}

function createdProjectId(response) {
  try {
    const body = response.json();
    const id = body && body.project && body.project.id;
    return id === undefined || id === null ? null : String(id);
  } catch {
    return null;
  }
}

export function projectsWrites(data) {
  const headers = { Cookie: `accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('project lifecycle', () => {
    const dueDate = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const created = http.post(
      `${BASE_URL}/projects`,
      JSON.stringify({
        title: `k6 ${__VU}-${__ITER}-${Date.now()}`,
        description: 'Temporary project of the k6 load test',
        dueDate,
        labels: ['k6'],
        priority: 'medium',
        responsibleId: `user-${USER_ID}`,
        assigneeIds: [`user-${USER_ID}`],
        status: 'todo',
        groupId: GROUP_ID,
      }),
      { headers, redirects: 0, tags: { endpoint: 'project-create' } },
    );
    const id = createdProjectId(created);
    const ok = check(created, {
      'POST /projects 200 or 201': (r) => r.status === 200 || r.status === 201,
      'POST /projects returns the project id': () => id !== null,
    });
    if (!ok) return;

    const deleted = http.del(`${BASE_URL}/projects/${id}`, null, {
      headers: { Cookie: headers.Cookie, Accept: 'application/json' },
      redirects: 0,
      tags: { endpoint: 'project-delete' },
    });
    check(deleted, { 'DELETE /projects/{id} 200 or 204': (r) => r.status === 200 || r.status === 204 });
  });

  sleep(1);
}
