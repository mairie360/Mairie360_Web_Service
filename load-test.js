import http from 'k6/http';
import { check, sleep, group } from 'k6';

// ---------------------------------------------------------------------------
// k6 load test of the single front (Mairie360_Web_Service).
// Two scenarios, whatever the number of sections: the readers and the writers take the sections in turn, so the
// load on the stack stays the one of a single front as sections are added (the thresholds keep their meaning).
// Each turn plays, against the routes the Next.js server really serves, the page of a section (Next.js render
// behind the authentication middleware), then the reads or the writes that page sends, relayed by the same-origin
// proxy to the single BFF.
//   * dashboard: `/`, /health and the /dashboard/bootstrap aggregation. Its only write is the
//     once-per-account PUT /dashboard/onboarding, so it has no write scenario;
//   * projects: `/projets` and the /projects-page read; then the project creation and deletion a
//     user performs from the page, POST then DELETE /projects;
//   * calendar: `/calendrier`, the session read (/api/user/me) and the month reads of the page; then
//     the event creation and deletion, POST then DELETE /calendar/events;
//   * messaging: `/messagerie`, the messaging session (/messaging/me) and the reads of the page; then a direct
//     message and a reply in its conversation, POST /direct-messages then POST /conversations/{id}/messages;
//   * e-learning: `/e-learning` and the reads of the page; then the seeded course started and its content completed;
//   * settings: `/parametres` and its bootstrap; then a general preference saved (PATCH /settings/general);
//   * administration: `/administration` and the session reads of the console; then a group created and deleted.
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

// MAIR-1406: one pass per module (scripts/test-modules.sh k6, run by performance_test.sh with TEST_MODULES). A module
// is a section of src/lib/sections.ts: its pass plays only that section's journeys, with the same two scenarios
// (the load per pass stays the one of the whole run), and keeps only the thresholds of the endpoints those journeys
// tag, plus the shared ones (`page`, `health` and the global rates). LOAD_TEST_MODULE empty: every section, as
// before. tests/test-modules.test.cjs checks that the modules together play every journey and keep every threshold.
const MODULES = {
  dashboard: { reads: [dashboardReads], writes: [], endpoints: ['dashboard'] },
  projects: { reads: [projectsReads], writes: [projectsWrites], endpoints: ['projects', 'project-create', 'project-delete'] },
  calendar: { reads: [calendarReads], writes: [calendarWrites], endpoints: ['session', 'calendar', 'event-create', 'event-delete'] },
  messages: { reads: [messagingReads], writes: [messagingWrites], endpoints: ['session', 'messaging', 'message-send'] },
  training: { reads: [elearningReads], writes: [elearningWrites], endpoints: ['elearning', 'course-start', 'content-complete'] },
  settings: { reads: [settingsReads], writes: [settingsWrites], endpoints: ['settings', 'settings-write'] },
  admin: { reads: [administrationReads], writes: [administrationWrites], endpoints: ['session', 'user', 'group-create', 'group-delete'] },
};
const SHARED_ENDPOINTS = ['page', 'health'];
const MODULE = (__ENV.LOAD_TEST_MODULE || '').trim();
if (MODULE && !Object.prototype.hasOwnProperty.call(MODULES, MODULE)) {
  throw new Error(`LOAD_TEST_MODULE '${MODULE}' is not a module of load-test.js (${Object.keys(MODULES).join(', ')})`);
}

/** The scenarios of the pass: a module without a write journey (the dashboard) has no `writes` scenario. */
function moduleScenarios(scenarios) {
  if (!MODULE || MODULES[MODULE].writes.length) return scenarios;
  const kept = { ...scenarios };
  delete kept.writes;
  return kept;
}

/** The thresholds of the pass: the global ones, the shared endpoints and the endpoints of the module. */
function moduleThresholds(thresholds) {
  if (!MODULE) return thresholds;
  const kept = new Set([...SHARED_ENDPOINTS, ...MODULES[MODULE].endpoints]);
  const selected = {};
  for (const name of Object.keys(thresholds)) {
    const endpoint = /\{endpoint:([^}]+)\}$/.exec(name);
    if (!endpoint || kept.has(endpoint[1])) selected[name] = thresholds[name];
  }
  return selected;
}

export const options = {
  scenarios: moduleScenarios({
    reads: { executor: 'ramping-vus', startVUs: 0, stages: STAGES, exec: 'reads', gracefulRampDown: '5s' },
    // Few VUs on purpose: every iteration writes twice in the database of an API.
    writes: { executor: 'constant-vus', vus: 3, duration: '1m40s', exec: 'writes' },
  }),
  thresholds: moduleThresholds({
    http_req_failed: ['rate<0.01'], // < 1% of HTTP errors
    checks: ['rate>0.99'], // a redirect (307) is not an HTTP error: the checks catch it
    'http_req_duration{endpoint:page}': ['p(95)<800'], // Next.js page render of a section
    'http_req_duration{endpoint:health}': ['p(95)<150'], // same-origin proxy -> BFF /health
    'http_req_duration{endpoint:dashboard}': ['p(95)<1200'], // proxy + BFF aggregation + upstreams
    'http_req_duration{endpoint:projects}': ['p(95)<700'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:project-create}': ['p(95)<1000'], // proxy -> BFF -> Project API insert
    'http_req_duration{endpoint:project-delete}': ['p(95)<1000'], // proxy -> BFF -> Project API delete
    'http_req_duration{endpoint:session}': ['p(95)<500'], // /api/user/me -> BFF -> Core
    'http_req_duration{endpoint:calendar}': ['p(95)<600'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:event-create}': ['p(95)<1000'], // proxy -> BFF -> Calendar API insert
    'http_req_duration{endpoint:event-delete}': ['p(95)<1000'], // proxy -> BFF -> Calendar API delete
    'http_req_duration{endpoint:messaging}': ['p(95)<600'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:message-send}': ['p(95)<1000'], // proxy -> BFF -> Message API insert
    'http_req_duration{endpoint:elearning}': ['p(95)<600'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:course-start}': ['p(95)<1000'], // proxy -> BFF -> E-learning API
    'http_req_duration{endpoint:content-complete}': ['p(95)<1000'], // proxy -> BFF -> E-learning API
    'http_req_duration{endpoint:settings}': ['p(95)<600'], // proxy + BFF aggregation + upstream
    'http_req_duration{endpoint:settings-write}': ['p(95)<1000'], // proxy -> BFF -> Core API update
    'http_req_duration{endpoint:user}': ['p(95)<500'], // /me and /session/me -> BFF -> Core
    'http_req_duration{endpoint:group-create}': ['p(95)<1000'], // proxy -> BFF -> Core API insert
    'http_req_duration{endpoint:group-delete}': ['p(95)<1000'], // proxy -> BFF -> Core API delete
  }),
};

function sessionToken() {
  if (!ACCESS_TOKEN) throw new Error('ACCESS_TOKEN is not set: run ./performance_test.sh, which signs it.');
  return ACCESS_TOKEN;
}

export function setup() {
  return { token: sessionToken() };
}

/** The page of a section and the data reads of that page, with the session cookie. */
function sectionReads(data, { route, reads: paths, endpoint, session }) {
  const cookie = { Cookie: `__Host-accessToken=${data.token}` };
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

  if (session) {
    group('session', () => {
      const me = http.get(`${BASE_URL}${session}`, { headers: cookie, redirects: 0, tags: { endpoint: 'session' } });
      check(me, { [`${session} 200`]: (r) => r.status === 200 });
    });
  }

  group(`${endpoint} reads`, () => {
    // Browser paths of the page (the generated client calls the BFF path as is), not routes of the front.
    for (const path of paths) {
      const response = http.get(`${BASE_URL}${path}`, dataParams);
      check(response, { [`${path.split('?')[0]} 200`]: (r) => r.status === 200 });
    }
  });

  sleep(1);
}

function dashboardReads(data) {
  sectionReads(data, { route: '/', reads: ['/dashboard/bootstrap'], endpoint: 'dashboard' });
}

function projectsReads(data) {
  sectionReads(data, { route: '/projets', reads: ['/projects-page'], endpoint: 'projects' });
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

function projectsWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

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

/** First and last day of the current month, as the calendar page asks for them. */
function monthRange() {
  const now = new Date();
  const day = (date) => date.toISOString().slice(0, 10);
  return {
    from: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
    to: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))),
  };
}

function calendarReads(data) {
  const { from, to } = monthRange();
  sectionReads(data, {
    route: '/calendrier',
    session: '/api/user/me',
    reads: [`/calendar/bootstrap?from=${from}&to=${to}`, `/calendar/events?from=${from}&to=${to}`, '/calendar/categories', '/calendar/services'],
    endpoint: 'calendar',
  });
}

function calendarWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('event lifecycle', () => {
    const date = new Date().toISOString().slice(0, 10);
    const created = http.post(
      `${BASE_URL}/calendar/events`,
      JSON.stringify({
        title: `k6 ${__VU}-${__ITER}-${Date.now()}`,
        date,
        startTime: '09:00',
        endTime: '10:00',
        category: 'meeting',
        description: 'Temporary event of the k6 load test',
      }),
      { headers, redirects: 0, tags: { endpoint: 'event-create' } },
    );
    let id = null;
    try {
      const body = created.json();
      id = body && body.id !== undefined && body.id !== null ? String(body.id) : null;
    } catch {
      id = null;
    }
    const ok = check(created, {
      'POST /calendar/events 201': (r) => r.status === 201,
      'POST /calendar/events returns the event id': () => id !== null,
    });
    if (!ok) return;

    const deleted = http.del(`${BASE_URL}/calendar/events/${id}`, null, {
      headers: { Cookie: headers.Cookie, Accept: 'application/json' },
      redirects: 0,
      tags: { endpoint: 'event-delete' },
    });
    check(deleted, { 'DELETE /calendar/events/{id} 204': (r) => r.status === 204 });
  });

  sleep(1);
}

function messagingReads(data) {
  sectionReads(data, {
    route: '/messagerie',
    session: '/messaging/me',
    reads: ['/messaging/bootstrap', '/conversations', '/contacts'],
    endpoint: 'messaging',
  });
}

// Another user of init-test.sql: the recipient of the direct messages.
const CONTACT_ID = __ENV.PERF_CONTACT_ID || '3';

function messagingWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('message sending', () => {
    const sent = http.post(
      `${BASE_URL}/direct-messages`,
      JSON.stringify({ recipientId: CONTACT_ID, message: `k6 direct message ${__VU}-${__ITER}` }),
      { headers, redirects: 0, tags: { endpoint: 'message-send' } },
    );
    let id = null;
    try {
      const body = sent.json();
      id = body && body.conversation && body.conversation.id !== undefined && body.conversation.id !== null ? String(body.conversation.id) : null;
    } catch {
      id = null;
    }
    const ok = check(sent, {
      'POST /direct-messages 200 or 201': (r) => r.status === 200 || r.status === 201,
      'POST /direct-messages returns the conversation id': () => id !== null,
    });
    if (!ok) return;

    const reply = http.post(
      `${BASE_URL}/conversations/${id}/messages`,
      JSON.stringify({ content: `k6 reply ${__VU}-${__ITER}` }),
      { headers, redirects: 0, tags: { endpoint: 'message-send' } },
    );
    check(reply, { 'POST /conversations/{id}/messages 200 or 201': (r) => r.status === 200 || r.status === 201 });
  });

  sleep(1);
}

function elearningReads(data) {
  sectionReads(data, {
    route: '/e-learning',
    reads: ['/elearning/catalog', '/elearning/profile', `/elearning/training-time?year=${new Date().getFullYear()}`],
    endpoint: 'elearning',
  });
}

function firstCourseId(response) {
  try {
    const body = response.json();
    const courses = body && body.catalog && body.catalog.courses;
    const course = Array.isArray(courses) && courses.length ? courses[0] : null;
    return course && course.id !== undefined && course.id !== null ? String(course.id) : null;
  } catch {
    return null;
  }
}

function firstContent(response) {
  try {
    const chapters = response.json('course.details.chapters');
    const chapter = Array.isArray(chapters) && chapters.length ? chapters[0] : null;
    const content = chapter && Array.isArray(chapter.contents) && chapter.contents.length ? chapter.contents[0] : null;
    return content && content.id !== undefined ? { chapterId: String(chapter.id), contentId: String(content.id) } : null;
  } catch {
    return null;
  }
}

function elearningWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('course start', () => {
    const catalog = http.get(`${BASE_URL}/elearning/catalog`, { headers, redirects: 0, tags: { endpoint: 'elearning' } });
    const courseId = firstCourseId(catalog);
    if (!check(catalog, { '/elearning/catalog lists the seeded course': () => courseId !== null })) return;
    const started = http.post(`${BASE_URL}/elearning/courses/${courseId}/start`, JSON.stringify({ source: 'k6' }), {
      headers,
      redirects: 0,
      tags: { endpoint: 'course-start' },
    });
    const content = firstContent(started);
    const ok = check(started, {
      'POST /elearning/courses/{id}/start 200': (r) => r.status === 200,
      'POST /elearning/courses/{id}/start returns the course chapters': () => content !== null,
    });
    if (!ok) return;

    const completed = http.post(
      `${BASE_URL}/elearning/courses/${courseId}/contents/${content.contentId}/complete`,
      JSON.stringify({ chapterId: content.chapterId, completed: true }),
      { headers, redirects: 0, tags: { endpoint: 'content-complete' } },
    );
    check(completed, { 'POST /elearning/courses/{id}/contents/{contentId}/complete 200': (r) => r.status === 200 });
  });

  sleep(1);
}

function settingsReads(data) {
  sectionReads(data, { route: '/parametres', reads: ['/settings/bootstrap'], endpoint: 'settings' });
}

function settingsWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('settings write', () => {
    const timezone = __ITER % 2 === 0 ? 'Europe/Paris' : 'Europe/Brussels';
    const updated = http.patch(`${BASE_URL}/settings/general`, JSON.stringify({ timezone }), {
      headers,
      redirects: 0,
      tags: { endpoint: 'settings-write' },
    });
    check(updated, {
      'PATCH /settings/general 200': (r) => r.status === 200,
      'PATCH /settings/general echoes the timezone': (r) => {
        try {
          return r.json().timezone === timezone;
        } catch {
          return false;
        }
      },
    });
  });

  sleep(1);
}

function administrationReads(data) {
  sectionReads(data, { route: '/administration', session: '/api/user/me', reads: ['/me', '/session/me'], endpoint: 'user' });
}

function administrationWrites(data) {
  const headers = { Cookie: `__Host-accessToken=${data.token}`, Accept: 'application/json', 'Content-Type': 'application/json' };

  group('group lifecycle', () => {
    const name = `k6 ${__VU}-${__ITER}-${Date.now()}`;
    const created = http.post(
      `${BASE_URL}/admin/groups`,
      JSON.stringify({ name, description: 'Temporary group of the k6 load test' }),
      { headers, redirects: 0, tags: { endpoint: 'group-create' } },
    );
    let id = null;
    try {
      const body = created.json();
      const value = body && (body.id !== undefined ? body.id : body.group && body.group.id);
      id = value === undefined || value === null ? null : String(value);
    } catch {
      id = null;
    }
    const ok = check(created, {
      'POST /admin/groups 200': (r) => r.status === 200,
      'POST /admin/groups returns the group id': () => id !== null,
    });
    if (!ok) return;

    const deleted = http.del(`${BASE_URL}/admin/groups/${id}`, null, {
      headers: { Cookie: headers.Cookie, Accept: 'application/json' },
      redirects: 0,
      tags: { endpoint: 'group-delete' },
    });
    check(deleted, { 'DELETE /admin/groups/{id} 200 or 204': (r) => r.status === 200 || r.status === 204 });
  });

  sleep(1);
}

// The sections, taken in turn: a virtual user starts on its own section and moves to the next one at each
// iteration, so every section is read and written during the whole run.
const SECTION_READS = [dashboardReads, projectsReads, calendarReads, messagingReads, elearningReads, settingsReads, administrationReads];
const SECTION_WRITES = [projectsWrites, calendarWrites, messagingWrites, elearningWrites, settingsWrites, administrationWrites];
const turn = (journeys) => journeys[(__VU + __ITER) % journeys.length];

export function reads(data) {
  turn(MODULE ? MODULES[MODULE].reads : SECTION_READS)(data);
}

export function writes(data) {
  turn(MODULE ? MODULES[MODULE].writes : SECTION_WRITES)(data);
}
