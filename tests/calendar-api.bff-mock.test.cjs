const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { unreachableUrl } = require('./support/calendar/contract-mock-server.cjs');
const { loadTs } = require('./support/calendar/load-ts.cjs');
const { admin, alice, marie, apiError, bootstrap, calendarEvent, installWindow } = require('./support/calendar/calendar-fixtures.cjs');

// Client calendrier (src/modules/calendar/page/api.ts) -> serveur du front -> proxy -> BFF_Calendar simulé
// depuis contracts/openapi.json : chaque requête et chaque réponse est validée contre le contrat.

const front = new FrontHarness();
const api = loadTs('app/calendar/api');
const { BffRequestError, requestBff } = loadTs('lib/bff-client');
const token = jwtFor(1);
let window;

before(() => front.start());
after(() => front.stop());
beforeEach(() => {
  front.reset();
  front.cookies.set('accessToken', token);
  window = installWindow();
  process.env.MAIRIE360_BFF_URL = front.calendarBff.url;
});
afterEach(() => {
  delete global.window;
  assert.deepEqual(front.allViolations(), []);
});

const people = [admin, alice, marie];
const createValues = (overrides = {}) => ({
  title: 'Conseil municipal',
  description: 'Ordre du jour',
  date: '2026-09-16',
  endDate: '',
  category: 'meeting',
  service: 'direction',
  startTime: '18:00',
  endTime: '20:00',
  location: 'Salle du conseil',
  assigneeIds: [alice.id, marie.id],
  recurrence: { frequency: 'weekly', interval: 2, daysOfWeek: [3], endsOn: '2026-12-16' },
  ...overrides,
});

test('loadCalendarData reads GET /calendar/bootstrap once with the declared from/to and the session cookie as Bearer', async () => {
  front.calendarRead({ body: bootstrap() });

  const data = await api.loadCalendarData({ from: '2026-08-31', to: '2026-10-04' });

  assert.deepEqual(front.calendarBff.sequence(), ['GET /calendar/bootstrap?from=2026-08-31&to=2026-10-04']);
  const [call] = front.calendarBff.requests;
  assert.equal(call.headers.authorization, `Bearer ${token}`);
  assert.equal(call.headers.cookie, undefined);
  assert.deepEqual(data.categories, [{ label: 'Réunion', value: 'meeting' }, { label: 'Autre', value: 'other' }]);
  assert.deepEqual(data.services, [{ label: 'Direction générale', value: 'direction' }]);
  assert.deepEqual(data.people.map((person) => person.id), [admin.id, alice.id, marie.id]);
  assert.deepEqual(data.currentUser, { id: admin.id, name: admin.name, email: admin.email, role: 'Admin', groupIds: [1, 2] });
  assert.equal(data.assigneeScope, 'all');
  assert.equal(data.events.length, 2);
  // L'événement du BFF est repris tel quel (droits compris), seule la couleur d'affichage est ajoutée.
  assert.deepEqual(data.events[0], { ...calendarEvent(5), colorClassName: 'border border-transparent bg-[var(--mairie-secondary)] text-[var(--mairie-on-secondary)]' /* MAIR-1121: meetings navy */ });
  // Sans objets `assignees`, le front les reconstruit depuis l'annuaire du bootstrap.
  assert.deepEqual(data.events[1].assignees, [marie]);
  assert.equal(data.events[1].colorClassName, 'border border-transparent bg-[var(--mairie-purple-surface)] text-[var(--mairie-purple-text)]' /* MAIR-1121: « Autre » purple, no grey */);
});

test('loadCalendarData keeps optional bootstrap data as the BFF returns it', async () => {
  front.calendarRead({
    body: {
      events: [
        calendarEvent(8, { recurrence: { frequency: 'daily', interval: 1, daysOfWeek: [1, 5] }, approvalStatus: 'approved', endDate: '2026-09-18' }),
        calendarEvent(9, { recurrence: { frequency: 'none' }, approvalStatus: 'rejected', canEdit: false, canDelete: false }),
      ],
      users: {},
      assignees: [],
      categories: [],
      services: [],
    },
  });

  const data = await api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' });

  assert.deepEqual(data.events[0].recurrence, { frequency: 'daily', interval: 1, daysOfWeek: [1, 5] });
  assert.equal(data.events[0].endDate, '2026-09-18');
  assert.deepEqual([data.events[1].approvalStatus, data.events[1].canEdit, data.events[1].canDelete], ['rejected', false, false]);
  assert.equal(data.currentUser, undefined);
  assert.equal(data.assigneeScope, undefined);
});

test('MAIR-553: an event member outside the assignable people is resolved from the users index of the bootstrap', async () => {
  const guest = { id: 'user-12', name: 'Paul Invité', email: 'paul@mairie.test', role: 'User' };
  const { assignees, ...event } = calendarEvent(5, { assigneeIds: [guest.id, alice.id] });
  front.calendarRead({
    body: bootstrap({
      events: [event],
      users: Object.fromEntries([admin, alice, marie, guest].map((person) => [person.id, person])),
      assignees: [admin, alice],
    }),
  });

  const data = await api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' });

  assert.deepEqual(data.events[0].assignees.map((person) => person.id).sort(), [alice.id, guest.id].sort());
  // The assignable people stay the referential of the forms: the users index does not widen it.
  assert.deepEqual(data.people, [admin, alice]);
});

test('a client Authorization header never replaces the HttpOnly session cookie', async () => {
  front.calendarRead({ body: bootstrap() });
  window.localStorage.setItem('mairie360.auth.jwt', 'stored-token');

  await api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' });
  await fetch('/calendar/bootstrap?from=2026-09-01&to=2026-09-30', { headers: { Authorization: 'Bearer forged' } });

  assert.deepEqual(front.calendarBff.requests.map((call) => call.headers.authorization), [`Bearer ${token}`, `Bearer ${token}`]);
});

test('createCalendarEvent posts a CreateCalendarEventBody and normalises the 201 CalendarEvent', async () => {
  front.calendarBff.on('post', '/calendar/events', ({ body }) => ({ status: 201, body: calendarEvent(42, { ...body, assignees: [alice, marie] }) }));

  const created = await api.createCalendarEvent(createValues(), people);

  assert.deepEqual(front.calendarBff.sequence(), ['POST /calendar/events']);
  const [call] = front.calendarBff.requests;
  assert.equal(call.headers['content-type'], 'application/json');
  assert.deepEqual(call.body, {
    title: 'Conseil municipal', description: 'Ordre du jour', date: '2026-09-16', category: 'meeting', service: 'direction',
    startTime: '18:00', endTime: '20:00', location: 'Salle du conseil', assigneeIds: [alice.id, marie.id],
    recurrence: { frequency: 'weekly', interval: 2, daysOfWeek: [3], endsOn: '2026-12-16' },
  });
  assert.equal(created.id, 42);
  assert.deepEqual(created.recurrence, { frequency: 'weekly', interval: 2, daysOfWeek: [3], endsOn: '2026-12-16' });
});

test('createCalendarEvent omits an empty category and end date instead of sending values outside the contract', async () => {
  front.calendarBff.on('post', '/calendar/events', ({ body }) => ({ status: 201, body: calendarEvent(43, body) }));

  await api.createCalendarEvent(createValues({ category: '', endDate: '', service: undefined }), people);

  const [{ body }] = front.calendarBff.requests;
  assert.equal('category' in body, false);
  assert.equal('endDate' in body, false);
  assert.equal('service' in body, false);
});

test('updateCalendarEvent patches /calendar/events/{id} with an UpdateCalendarEventBody', async () => {
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ body, pathParams }) => ({ body: calendarEvent(Number(pathParams.id), body) }));
  // Dates locales (sélection dans le calendrier) : envoyées en YYYY-MM-DD local, pas en UTC.
  const event = { ...calendarEvent(12), date: new Date(2026, 8, 20), endDate: new Date(2026, 8, 21), recurrence: { frequency: 'weekly', endsOn: new Date(2026, 11, 31) }, colorClassName: 'x' };

  const saved = await api.updateCalendarEvent(event, people);

  assert.deepEqual(front.calendarBff.sequence(), ['PATCH /calendar/events/12']);
  assert.equal(front.calendarBff.requests[0].body.date, '2026-09-20');
  assert.equal(front.calendarBff.requests[0].body.endDate, '2026-09-21');
  assert.deepEqual(front.calendarBff.requests[0].body.recurrence, { frequency: 'weekly', endsOn: '2026-12-31' });
  assert.equal('colorClassName' in front.calendarBff.requests[0].body, false);
  assert.equal(saved.date, '2026-09-20');
});

test('MAIR-1179 createCalendarEvent sends the chosen visibility and keeps the one the BFF returns', async () => {
  front.calendarBff.on('post', '/calendar/events', ({ body }) => ({ status: 201, body: calendarEvent(44, body) }));

  const created = await api.createCalendarEvent(createValues({ visibility: 'private' }), people);
  await api.createCalendarEvent(createValues({ visibility: 'public' }), people);

  assert.deepEqual(front.calendarBff.requests.map((call) => call.body.visibility), ['private', 'public']);
  assert.equal(created.visibility, 'private');
});

test('MAIR-1179 updateCalendarEvent sends the visibility of the form and omits it for an event read without one', async () => {
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ body, pathParams }) => ({ body: calendarEvent(Number(pathParams.id), { ...body, visibility: body.visibility ?? 'private' }) }));

  const saved = await api.updateCalendarEvent({ ...calendarEvent(12), visibility: 'public' }, people);
  const kept = await api.updateCalendarEvent(calendarEvent(13), people);

  assert.equal(front.calendarBff.requests[0].body.visibility, 'public');
  assert.equal(saved.visibility, 'public');
  // Absent: the BFF keeps the stored value instead of making the event public.
  assert.equal('visibility' in front.calendarBff.requests[1].body, false);
  assert.equal(kept.visibility, 'private');
});

test('MAIR-1179 the bootstrap, period and detail reads keep the visibility of each event', async () => {
  const events = [calendarEvent(5, { visibility: 'private' }), calendarEvent(6, { visibility: 'public' })];
  front.calendarRead({ body: bootstrap({ events }) });
  const data = await api.loadCalendarData({ from: '2026-08-31', to: '2026-10-04' });
  assert.deepEqual(data.events.map((event) => event.visibility), ['private', 'public']);

  front.calendarBff.on('get', '/calendar/period', { body: { events: [calendarEvent(7, { visibility: 'private', assignees: undefined })], users: {} } });
  const period = await api.loadCalendarPeriodData({ from: '2026-10-01', to: '2026-10-31' }, data);
  assert.deepEqual(period.events.map((event) => event.visibility), ['private']);

  front.calendarBff.on('get', '/calendar/events/{id}', { body: calendarEvent(8, { visibility: 'private' }) });
  assert.equal((await api.loadCalendarEvent(8, people)).visibility, 'private');
});

test('deleteCalendarEvent sends DELETE /calendar/events/{id} and accepts the empty 204', async () => {
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });

  assert.equal(await api.deleteCalendarEvent(12), undefined);

  assert.deepEqual(front.calendarBff.sequence(), ['DELETE /calendar/events/12']);
  assert.equal(front.calendarBff.requests[0].body, undefined);
});

test('updateCalendarEventApproval patches /calendar/events/{id}/approval with UpdateCalendarEventApprovalBody', async () => {
  front.calendarBff.on('patch', '/calendar/events/{id}/approval', ({ body, pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { approvalStatus: body.approvalStatus, canValidate: false }),
  }));

  const saved = await api.updateCalendarEventApproval(12, 'approved', people);

  assert.deepEqual(front.calendarBff.requests.map((call) => [call.template, call.body]), [['/calendar/events/{id}/approval', { approvalStatus: 'approved' }]]);
  assert.equal(saved.approvalStatus, 'approved');
  assert.equal(saved.canValidate, false);
});

for (const [status, operation, call] of [
  [400, ['get', '/calendar/bootstrap'], () => api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' })],
  [403, ['post', '/calendar/events'], () => api.createCalendarEvent(createValues(), people)],
  [404, ['patch', '/calendar/events/{id}'], () => api.updateCalendarEvent(calendarEvent(99), people)],
  [403, ['delete', '/calendar/events/{id}'], () => api.deleteCalendarEvent(12)],
  [404, ['patch', '/calendar/events/{id}/approval'], () => api.updateCalendarEventApproval(12, 'rejected', people)],
  [502, ['get', '/calendar/bootstrap'], () => api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' })],
]) {
  test(`a documented ${status} ApiError from ${operation[0].toUpperCase()} ${operation[1]} becomes a BffRequestError with its message`, async () => {
    front.calendarBff.on(...operation, { status, body: apiError('ERROR', `Refus ${status}`) });

    const error = await call().then(() => assert.fail('la requête aurait dû échouer'), (reason) => reason);

    assert.ok(error instanceof BffRequestError);
    assert.equal(error.status, status);
    assert.equal(error.message, `Refus ${status}`);
    assert.deepEqual(error.details, apiError('ERROR', `Refus ${status}`));
    assert.equal(api.formatCalendarApiError(error), `Refus ${status}`);
  });
}

test('a final401 returns to Login without revoking the shared session', async () => {
  front.calendarRead({ status: 401, body: apiError('UNAUTHORIZED', 'Session invalide.') });
  front.userBff.on('post', '/auth/logout', { status: 204 });

  const error = await api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' }).catch((reason) => reason);
  assert.equal(window.location.assigned.length,1);

  assert.ok(error instanceof BffRequestError);
  assert.equal(error.status, 401);
  assert.deepEqual(front.userBff.sequence(), []);
  assert.equal(front.ownerCalls.length,0);
  assert.equal(window.location.reloads,0);
  assert.equal(new URL(window.location.assigned[0]).searchParams.get('redirect'),window.location.href);
  assert.equal(new URL(window.location.assigned[0]).searchParams.has('returnUrl'),false);
  assert.equal(window.location.reloads, 0);
});

test('an unreachable BFF surfaces the proxy 502 message', async () => {
  process.env.MAIRIE360_BFF_URL = await unreachableUrl();
  front.allowServerOrigin(process.env.MAIRIE360_BFF_URL);

  const error = await api.loadCalendarData({ from: '2026-09-01', to: '2026-09-30' }).catch((reason) => reason);

  assert.ok(error instanceof BffRequestError);
  assert.equal(error.status, 502);
  assert.equal(api.formatCalendarApiError(error), 'Le service est indisponible.');
});

test('formatCalendarApiError falls back to a generic message', () => {
  assert.equal(api.formatCalendarApiError(new Error('  ')), 'Le service calendrier est injoignable.');
  assert.equal(api.formatCalendarApiError('boom'), 'Le service calendrier est injoignable.');
});

test('HTTP failures without an error body use readable messages', async () => {
  const fetchWithContractGuard = global.fetch;

  try {
    for (const [status, message] of [
      [400, 'La demande au calendrier n’a pas pu aboutir.'],
      [503, 'Le service calendrier est temporairement indisponible.'],
    ]) {
      global.fetch = async () => new Response(null, { status });
      const error = await requestBff('/calendar/bootstrap').catch((reason) => reason);

      assert.ok(error instanceof BffRequestError);
      assert.equal(error.status, status);
      assert.equal(error.details, undefined);
      assert.equal(api.formatCalendarApiError(error), message);
    }
  } finally {
    global.fetch = fetchWithContractGuard;
  }
});

// MAIR-514: a BFF 400 with `error.details[]` is explained per refused field.
test('formatCalendarApiError lists the refused fields of a BFF 400 and keeps other messages', () => {
  const body = { error: { code: 'BAD_REQUEST', message: 'Validation failed', details: [
    { path: 'body.title', message: 'Must not contain < or >' },
    { path: 'body.recurrence.endsOn', message: 'Invalid date' },
    { path: 'body.assigneeIds.0', message: 'Required' },
    { path: 'body.description', message: 'String must contain at most 2000 character(s)' },
    { message: 'Context only' },
    'junk',
  ] } };
  assert.equal(api.formatCalendarApiError(new BffRequestError(400, 'Validation failed', body)),
    'Vérifiez les champs signalés : Titre : ne doit pas contenir les caractères < ou > ; Récurrence › Fin de récurrence : Invalid date ; Participants : ne doit pas être vide ; Description : 2000 caractères maximum ; Context only.');
  assert.equal(api.formatCalendarApiError(new BffRequestError(400, 'Validation failed', { error: { details: [] } })), 'Validation failed');
  assert.equal(api.formatCalendarApiError(new BffRequestError(400, 'Validation failed', 'not json')), 'Validation failed');
  assert.equal(api.formatCalendarApiError(new BffRequestError(403, 'Accès refusé', body)), 'Accès refusé');
  assert.equal(api.describeValidationDetail({ path: 'body', message: 'Unrecognized key' }), 'Unrecognized key');
  assert.equal(api.describeValidationDetail({ path: 'body.title' }), null);
});
