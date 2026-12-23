const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { loadTs, stubModule } = require('./support/calendar/load-ts.cjs');
const { react, renderHook } = require('./support/calendar/hook-runner.cjs');
const { alice, apiError, bootstrap, calendarEvent, installWindow } = require('./support/calendar/calendar-fixtures.cjs');

// Hook de la page calendrier (src/modules/calendar/page/use-calendar-page.ts) rendu sans DOM : chaque action
// utilisateur doit se traduire par les seules opérations BFF_Calendar déclarées dans le contrat.

stubModule('react', react);
const { useCalendarPage } = loadTs('app/calendar/use-calendar-page');
const { formatDateForQuery, getCalendarPeriodRange } = loadTs('app/calendar/date-utils');
const initialDate = loadTs('app/calendar/date-utils').calendarToday();

const GONE = 'Cet événement n’existe plus ou ne vous est plus accessible.';
const front = new FrontHarness();
let page;

before(() => front.start());
after(() => front.stop());
beforeEach(() => {
  front.reset();
  front.cookies.set('accessToken', jwtFor(1));
});
afterEach(async () => {
  await front.idle();
  page?.unmount();
  page = undefined;
  assert.deepEqual(front.allViolations(), []);
});

function rangeQuery(view, date) {
  const { from, to } = getCalendarPeriodRange(view, date);
  return `from=${formatDateForQuery(from)}&to=${formatDateForQuery(to)}`;
}

/** MAIR-1506: 365 days, today included. */
function upcomingQuery() {
  const today = loadTs('app/calendar/date-utils').calendarToday();
  const last = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 364);
  return `from=${formatDateForQuery(today)}&to=${formatDateForQuery(last)}`;
}

async function renderLoadedPage(body = bootstrap()) {
  front.calendarRead({ body });
  page = renderHook(useCalendarPage);
  return page.waitFor((state) => !state.loading);
}

test('the first render loads the visible month through GET /calendar/bootstrap, then the events to come (MAIR-1506)', async () => {
  const state = await renderLoadedPage();

  // The month holds two events only: the horizon of « À venir » is read once.
  await page.waitFor(() => front.upcomingReads().length === 1);
  assert.deepEqual(front.calendarBff.sequence(), [`GET /calendar/bootstrap?${rangeQuery('month', initialDate)}`, `GET /calendar/period?${upcomingQuery()}`]);
  assert.deepEqual(front.browserRequests.map(({ path }) => path), [`/calendar/bootstrap?${rangeQuery('month', initialDate)}`, `/calendar/period?${upcomingQuery()}`]);
  assert.equal(state.error, null);
  assert.deepEqual(state.events.map((event) => event.id), [5, 6]);
  assert.equal(state.people.length, 3);
  assert.equal(state.categories.length, 2);
  assert.equal(state.services.length, 1);
  assert.deepEqual(state.stats.items.map((item) => item.label), ['Réunions', 'Autres']);
  assert.match(state.periodTitle, /\d{4}$/);
});

test('a dashboard link loads the linked month and opens its event after bootstrap', async () => {
  const linkedDate = new Date(initialDate.getFullYear(), initialDate.getMonth() + 2, 4);
  const date = formatDateForQuery(linkedDate);
  const window = installWindow();
  window.location.search = `?date=${date}&event=42`;
  try {
    await renderLoadedPage(bootstrap({ events: [calendarEvent(42, { date })] }));
    const state = await page.waitFor((current) => current.selectedEvent?.id === 42);

    assert.equal(formatDateForQuery(state.currentDate), date);
    assert.equal(formatDateForQuery(state.selectedDate), date);
    assert.equal(state.selectedEvent.title, 'Événement 42');
    // MAIR-557: the opened event is completed by its detail read.
    await page.waitFor(() => front.calendarBff.calls('/calendar/events/{id}', 'GET').length === 1);
    assert.deepEqual(front.pageSequence(), [`GET /calendar/bootstrap?${rangeQuery('month', linkedDate)}`, 'GET /calendar/events/42']);
  } finally {
    delete global.window;
  }
});

test('MAIR-1513: a linked event that no longer exists keeps its day and says so, without a retry', async () => {
  const linkedDate = new Date(initialDate.getFullYear(), initialDate.getMonth() + 1, 7);
  const date = formatDateForQuery(linkedDate);
  const window = installWindow();
  window.location.search = `?date=${date}&event=404`;
  try {
    const state = await renderLoadedPage(bootstrap({ events: [] }));
    assert.equal(formatDateForQuery(state.selectedDate), date);
    assert.equal(state.selectedEvent, null);
    const told = await page.waitFor((current) => current.notice);
    assert.equal(told.notice, GONE);
    assert.equal(told.mutationError, null);
    assert.equal(told.readError, null);
    assert.equal(formatDateForQuery(told.currentDate), date);
    assert.deepEqual(front.pageSequence(), [`GET /calendar/bootstrap?${rangeQuery('month', linkedDate)}`, 'GET /calendar/events/404']);
  } finally {
    delete global.window;
  }
});

/** Opens `?date=&event=42` on a month whose list is `events`; `detail` answers the read by id. */
async function openLink(date, events, detail) {
  const window = installWindow();
  window.location.search = `?date=${formatDateForQuery(date)}&event=42`;
  front.calendarRead({ body: bootstrap({ events }) });
  if (detail) front.calendarBff.on('get', '/calendar/events/{id}', detail);
  page = renderHook(useCalendarPage);
}
const detailReads = () => front.calendarBff.calls('/calendar/events/{id}', 'GET').length;
const inMonths = (months, day) => new Date(initialDate.getFullYear(), initialDate.getMonth() + months, day);
/** Lets a late answer land, so that « nothing happened » is really observed. */
const land = async () => { await front.idle(); await new Promise((resolve) => setTimeout(resolve, 30)); };

test('MAIR-1513: a linked event moved to another month is read once by id and opened on its real date, with its rights', async () => {
  const moved = formatDateForQuery(inMonths(3, 12));
  try {
    await openLink(inMonths(1, 7), [], { body: calendarEvent(42, { date: moved }) });
    const state = await page.waitFor((current) => !current.loading && current.selectedEvent?.id === 42 && formatDateForQuery(current.currentDate) === moved);
    assert.equal(state.selectedEvent.date, moved);
    assert.equal(state.selectedEvent.canEdit, true);
    assert.equal(formatDateForQuery(state.selectedOccurrence), moved);
    assert.equal(state.notice, null);
    await land();
    assert.equal(detailReads(), 1, 'the detail is not read a second time to open the event');
    assert.deepEqual(front.pageSequence().map((request) => request.replace(/^GET \/calendar\/(bootstrap|period)/, 'GET list')), [
      `GET list?${rangeQuery('month', inMonths(1, 7))}`, 'GET /calendar/events/42', `GET list?${rangeQuery('month', inMonths(3, 12))}`]);
  } finally {
    delete global.window;
  }
});

test('MAIR-1513: a linked event moved within the loaded month moves the calendar to its real date', async () => {
  const moved = formatDateForQuery(inMonths(1, 20));
  try {
    await openLink(inMonths(1, 7), [calendarEvent(42, { date: moved })]);
    const state = await page.waitFor((current) => current.selectedEvent?.id === 42 && formatDateForQuery(current.currentDate) === moved);
    assert.equal(formatDateForQuery(state.selectedOccurrence), moved);
    await land();
    assert.equal(detailReads(), 1);
  } finally {
    delete global.window;
  }
});

test('MAIR-1513: a linked occurrence of a series stays on the linked day, not on the start of the series', async () => {
  const start = inMonths(0, 10);
  const linked = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 35);
  try {
    await openLink(linked, [calendarEvent(42, { date: formatDateForQuery(start), recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [start.getDay()] } })]);
    const state = await page.waitFor((current) => current.selectedEvent?.id === 42);
    assert.equal(formatDateForQuery(state.currentDate), formatDateForQuery(linked));
    assert.equal(formatDateForQuery(state.selectedOccurrence), formatDateForQuery(linked));
  } finally {
    delete global.window;
  }
});

test('MAIR-1513: a linked event the agent may no longer read (403) gives the same message', async () => {
  try {
    await openLink(inMonths(1, 7), [], { status: 403, body: apiError('FORBIDDEN', 'Accès refusé'), outOfContract: true });
    const state = await page.waitFor((current) => current.notice);
    assert.equal(state.notice, GONE);
    assert.equal(state.mutationError, null);
    assert.equal(state.selectedEvent, null);
  } finally {
    delete global.window;
  }
});

test('MAIR-1513: any other failure of the read is an error, never « n’existe plus », and the period stays', async () => {
  try {
    await openLink(inMonths(1, 7), [calendarEvent(5, { date: formatDateForQuery(inMonths(1, 9)) })], { status: 503, body: apiError('SERVICE_UNAVAILABLE', 'Calendrier indisponible'), outOfContract: true });
    const state = await page.waitFor((current) => current.mutationError);
    assert.equal(state.mutationError, 'Calendrier indisponible');
    assert.equal(state.notice, null);
    assert.equal(state.readError, null);
    assert.equal(state.events.length, 1);
    await land();
    assert.equal(detailReads(), 1);
  } finally {
    delete global.window;
  }
});

for (const [action, act] of [
  ['another period', (state) => state.handleNext()],
  ['another day', (state) => state.handleSelectDate(inMonths(1, 9))],
  ['another event', (state) => state.handleEventClick(state.events[0])],
  ['a creation form', (state) => state.openCreateModal()],
]) {
  test(`MAIR-1513: the late answer of a link is ignored once the agent opened ${action}`, async () => {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const other = calendarEvent(5, { date: formatDateForQuery(inMonths(1, 9)) });
    try {
      await openLink(inMonths(1, 7), [other], async ({ pathParams }) => {
        if (pathParams.id !== '42') return { body: other };
        await held;
        return { body: calendarEvent(42, { date: formatDateForQuery(inMonths(4, 3)) }) };
      });
      const linkReads = () => front.calendarBff.calls('/calendar/events/{id}', 'GET').filter((call) => call.pathParams.id === '42').length;
      await page.waitFor((current) => !current.loading && linkReads() === 1);
      act(page.result.current);
      const after = await page.waitFor((current) => !current.loading);
      const date = formatDateForQuery(after.currentDate);
      release();
      await land();
      const state = page.result.current;
      assert.notEqual(state.selectedEvent?.id, 42);
      assert.equal(formatDateForQuery(state.currentDate), date);
      assert.equal(state.notice, null);
      assert.equal(state.mutationError, null);
      assert.equal(linkReads(), 1);
    } finally {
      release();
      delete global.window;
    }
  });
}

test('MAIR-1513: a link is given up when the agent leaves its period before the first read ends', async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const window = installWindow();
  window.location.search = `?date=${formatDateForQuery(inMonths(1, 7))}&event=42`;
  try {
    front.calendarRead(async () => { await held; return { body: bootstrap({ events: [] }) }; });
    page = renderHook(useCalendarPage);
    await page.waitFor((current) => current.ready && front.pageRequests().length === 1);
    page.result.current.handleNext();
    release();
    await page.waitFor((current) => !current.loading);
    await land();
    assert.equal(detailReads(), 0);
    assert.equal(page.result.current.notice, null);
  } finally {
    release();
    delete global.window;
  }
});

test('MAIR-1513: a refresh while the linked event is read does not read it twice', async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  try {
    await openLink(inMonths(1, 7), [], async () => { await held; return { body: calendarEvent(42, { date: formatDateForQuery(inMonths(1, 7)) }) }; });
    await page.waitFor((current) => !current.loading && detailReads() === 1);
    await page.result.current.refreshData();
    await page.waitFor((current) => !current.loading);
    assert.equal(detailReads(), 1);
    release();
    await page.waitFor((current) => current.selectedEvent?.id === 42);
    await land();
    assert.equal(detailReads(), 1);
  } finally {
    release();
    delete global.window;
  }
});

test('an invalid linked date falls back to the current month without opening an event', async () => {
  const window = installWindow();
  window.location.search = '?date=2026-02-31&event=5';
  try {
    const state = await renderLoadedPage();
    assert.equal(formatDateForQuery(state.selectedDate), formatDateForQuery(initialDate));
    assert.equal(state.selectedEvent, null);
    assert.deepEqual(front.pageSequence(), [`GET /calendar/bootstrap?${rangeQuery('month', initialDate)}`]);
  } finally {
    delete global.window;
  }
});

test('period navigation uses the period contract and a cached return avoids another read', async () => {
  const loaded = await renderLoadedPage();
  // MAIR-1380: every view reads the month grid of its date; the week and the day of the displayed month are read.
  page.result.current.setView('week');
  await page.waitFor(state => !state.loading && state.view === 'week');
  assert.equal(front.pageRequests().length, 1, 'the week of the displayed month needs no read');
  assert.deepEqual(page.result.current.stats, loaded.stats, 'the statistics do not change with the view');
  assert.deepEqual(page.result.current.upcoming, loaded.upcoming, '« À venir » does not change with the view');
  page.result.current.setView('day');
  await page.waitFor(state => !state.loading && state.view === 'day');
  assert.equal(front.pageRequests().length, 1, 'nor the day');
  assert.deepEqual(page.result.current.stats, loaded.stats);
  page.result.current.setView('month');
  await page.waitFor(state => !state.loading && state.view === 'month');
  const firstRange = rangeQuery('month', page.result.current.currentDate);
  page.result.current.handleNext();
  await page.waitFor(state => !state.loading && front.pageRequests().length === 2);
  const requests = front.pageRequests().length;
  page.result.current.handlePrevious();
  const state = await page.waitFor(state => !state.loading && rangeQuery('month', state.currentDate) === firstRange);
  assert.equal(front.pageRequests().length, requests, 'the previous period was cached');
  assert.ok(front.calendarBff.sequence()[0].startsWith('GET /calendar/bootstrap?'));
  assert.equal(front.upcomingReads().length, 1, 'MAIR-1506: « À venir » is read once for all these moves');
  assert.ok(front.calendarBff.sequence().slice(1).every(call => call.startsWith('GET /calendar/period?')));
});

test('MAIR-1123: « +N » of the week view opens the Day view on the date of the group, reading only', async () => {
  await renderLoadedPage();
  page.result.current.setView('week');
  await page.waitFor(state => !state.loading && state.view === 'week');
  const day = new Date(page.result.current.currentDate);
  day.setDate(day.getDate() + 1);
  page.result.current.handleShowDay(day);
  const state = await page.waitFor(state => !state.loading && state.view === 'day');
  assert.equal(formatDateForQuery(state.currentDate), formatDateForQuery(day));
  assert.equal(formatDateForQuery(state.selectedDate), formatDateForQuery(day));
  assert.equal(state.createModalOpen, false, '« +N » never opens the creation form');
  assert.ok(front.calendarBff.requests.every(request => request.method === 'GET'));
});

test('MAIR-911: skeletons cover the first read and an explicit refresh, never a period change', async () => {
  front.calendarRead({ body: bootstrap() });
  page = renderHook(useCalendarPage);
  await page.waitFor(state => state.loading);
  assert.equal(page.result.current.panelsLoading, true, 'the first read shows the panel skeletons');
  await page.waitFor(state => !state.loading);
  assert.equal(page.result.current.panelsLoading, false);

  let reply;
  front.calendarRead(() => new Promise(resolve => { reply = resolve; }), { upcoming: { body: bootstrap() } });
  page.result.current.handleNext();
  await page.waitFor(state => state.loading && Boolean(reply));
  assert.equal(page.result.current.panelsLoading, false, 'navigating keeps the grid in place');
  reply({ body: bootstrap() });
  await page.waitFor(state => !state.loading);

  front.calendarBff.on('get', '/calendar/bootstrap', () => new Promise(resolve => { reply = resolve; }));
  reply = undefined;
  const refreshed = page.result.current.refreshData();
  await page.waitFor(state => state.loading && Boolean(reply));
  assert.equal(page.result.current.panelsLoading, true, '« Actualiser » shows the skeletons');
  reply({ body: bootstrap() });
  await refreshed;
  const state = await page.waitFor(current => !current.loading);
  assert.equal(state.panelsLoading, false);
  assert.equal(state.readError, null);
});

test('refreshData and date selection do not call anything outside the contract', async () => {
  await renderLoadedPage();

  await page.result.current.refreshData();
  page.result.current.handleSelectSlot(new Date(2026, 8, 17), '14:30');
  const state = await page.waitFor((current) => current.createModalOpen);

  assert.deepEqual(state.createInitialValues, { date: '17-09-2026', endDate: '', startTime: '14:30', endTime: '15:30' });
  state.openCreateModal();
  state.setCreateModalOpen(false);
  state.handleEventClick(state.events[0]);
  state.setSelectedEvent(null);
  await page.waitFor((current) => !current.createModalOpen && current.selectedEvent === null);
  assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\/(bootstrap|period)\?/.test(call)));
});

test('day navigation keeps the selected day, statistics, read range and creation date aligned across the year boundary', async () => {
  const window = installWindow();
  window.location.search = '?date=2026-12-31';
  try {
    await renderLoadedPage(bootstrap({ events: [calendarEvent(42, { date: '2027-01-01' })] }));
    const initialRequests = front.pageRequests().length;
    page.result.current.setView('day');
    await page.waitFor((state) => !state.loading && state.view === 'day');
    assert.equal(front.pageRequests().length, initialRequests, 'MAIR-1380: the day of the displayed month is already read');
    page.result.current.handleNext();
    let state = await page.waitFor((current) => !current.loading && front.pageRequests().length === initialRequests + 1);
    assert.equal(formatDateForQuery(state.currentDate), '2027-01-01');
    assert.equal(formatDateForQuery(state.selectedDate), '2027-01-01');
    assert.deepEqual([state.stats.month, state.stats.total], ['janvier', 1], 'MAIR-918: statistics of the displayed month');
    // MAIR-1380: the new day is in another month: its month grid is read.
    assert.equal(front.pageSequence().at(-1), 'GET /calendar/period?from=2026-12-28&to=2027-01-31');
    state.openCreateModal();
    state = await page.waitFor((current) => current.createModalOpen);
    assert.equal(state.createInitialValues.date, '01-01-2027');
    state.setCreateModalOpen(false);
    page.result.current.handlePrevious();
    state = await page.waitFor((current) => !current.loading && formatDateForQuery(current.currentDate) === '2026-12-31');
    assert.equal(formatDateForQuery(state.selectedDate), '2026-12-31');
    assert.deepEqual([state.stats.month, state.stats.total], ['décembre', 0]);
    assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\/(bootstrap|period)\?/.test(call)));
  } finally {
    delete global.window;
  }
});

test('MAIR-1421 F42: the month statistics stay those of the displayed month in the month, week and day views', async () => {
  const window = installWindow();
  window.location.search = '?date=2027-03-17';
  try {
    // Three events of March 2027, in three different weeks; the period reads answer the same list.
    const events = [
      calendarEvent(1, { date: '2027-03-02' }),
      calendarEvent(2, { date: '2027-03-17' }),
      calendarEvent(3, { date: '2027-03-29' }),
    ];
    // Each read answers the events of its range, as the BFF does.
    front.calendarRead(({ url }) => {
      const query = new URL(url, 'http://calendar.test').searchParams;
      return { body: bootstrap({ events: events.filter((event) => event.date >= query.get('from') && event.date <= query.get('to')) }) };
    });
    page = renderHook(useCalendarPage);
    let state = await page.waitFor((current) => !current.loading);
    assert.deepEqual([state.view, state.stats.month, state.stats.total], ['month', 'mars', 3]);
    for (const mode of ['week', 'day']) {
      page.result.current.setView(mode);
      state = await page.waitFor((current) => !current.loading && current.view === mode);
      // Every view reads the month grid of its date (MAIR-1380), so the statistics count the whole month.
      assert.ok(front.pageSequence().every((call) => !call.startsWith('GET /calendar/period?') || call.endsWith('from=2027-03-01&to=2027-04-04')), mode);
      assert.deepEqual([state.stats.month, state.stats.total], ['mars', 3], mode);
    }
    page.result.current.setView('month');
    state = await page.waitFor((current) => !current.loading && current.view === 'month');
    assert.deepEqual([state.stats.month, state.stats.total], ['mars', 3]);
  } finally {
    delete global.window;
  }
});

for (const [mode, afterTwo, afterPrevious] of [
  ['month', '2026-03-01', '2026-02-01'],
  ['week', '2026-02-14', '2026-02-07'],
]) {
  test(`${mode} arrows preserve consecutive navigation and its deliberately selected creation date when switching to day`, async () => {
    const window = installWindow();
    window.location.search = '?date=2026-01-31';
    try {
      await renderLoadedPage(bootstrap({ events: [] }));
      page.result.current.setView(mode);
      await page.waitFor((state) => !state.loading && state.view === mode);
      const sameRenderNext = page.result.current.handleNext;
      sameRenderNext();
      sameRenderNext();
      let state = await page.waitFor((current) => !current.loading && formatDateForQuery(current.currentDate) === afterTwo);
      assert.equal(formatDateForQuery(state.selectedDate), afterTwo);
      state.handlePrevious();
      state = await page.waitFor((current) => !current.loading && formatDateForQuery(current.currentDate) === afterPrevious);
      assert.equal(formatDateForQuery(state.selectedDate), afterPrevious);
      state.setView('day');
      state = await page.waitFor((current) => !current.loading && current.view === 'day');
      assert.equal(formatDateForQuery(state.selectedDate), afterPrevious);
      state.openCreateModal();
      state = await page.waitFor((current) => current.createModalOpen);
      assert.equal(formatDateForQuery(state.createInitialValues.date), afterPrevious);
      assert.ok(front.calendarBff.sequence().every((call) => /^GET \/calendar\/(bootstrap|period)\?/.test(call)));
    } finally {
      delete global.window;
    }
  });
}

test('a BFF error on load is shown to the user', async () => {
  front.calendarRead({ status: 502, body: apiError('BAD_GATEWAY', 'Le service Calendar est indisponible.') });
  page = renderHook(useCalendarPage);

  const state = await page.waitFor((current) => !current.loading);

  assert.equal(state.error, 'Le service Calendar est indisponible.');
  assert.deepEqual(state.events, []);
});

test('opening and closing a form does not clear a failed calendar read without another GET', async () => {
  front.calendarRead({ status: 502, body: apiError('UNAVAILABLE', 'Read unavailable') });
  page = renderHook(useCalendarPage);
  const failed = await page.waitFor(current => !current.loading);
  failed.openCreateModal();
  const opened = await page.waitFor(current => current.createModalOpen);
  assert.equal(opened.error, 'Read unavailable');
  assert.equal(opened.readError, 'Read unavailable');
  assert.equal(opened.mutationError, null);
  opened.setCreateModalOpen(false);
  const closed = await page.waitFor(current => !current.createModalOpen);
  assert.equal(closed.readError, 'Read unavailable');
  assert.equal(front.pageRequests().length, 1);
});

for (const operation of ['create', 'edit', 'delete', 'approve']) {
  for (const readFails of [false, true]) {
    test(`a late ${readFails ? 'failed' : 'successful'} read preserves a refused ${operation}`, async () => {
      const state = await renderLoadedPage();
      state.handleEventClick(state.events[0]);
      await page.waitFor(current => Boolean(current.selectedEvent));
      let reply;
      front.calendarRead(() => new Promise(resolve => { reply = resolve; }), { upcoming: { body: bootstrap() } });
      const read = page.result.current.refreshData();
      await page.waitFor(() => Boolean(reply));
      const refused = { status: 403, body: apiError('FORBIDDEN', `${operation} refused`) };
      if (operation === 'create') {
        front.calendarBff.on('post', '/calendar/events', refused);
        await page.result.current.handleCreateEvent({ title: 'Draft', description: '', date: formatDateForQuery(state.currentDate), endDate: '', category: 'meeting', startTime: '09:00', endTime: '10:00', location: '', assigneeIds: [], recurrence: { frequency: 'none' } });
      } else if (operation === 'edit') {
        front.calendarBff.on('patch', '/calendar/events/{id}', refused);
        await page.result.current.handleSaveEvent({ ...state.events[0], title: 'Unsaved draft' });
      } else if (operation === 'delete') {
        front.calendarBff.on('delete', '/calendar/events/{id}', refused);
        await page.result.current.handleDeleteEvent(state.events[0]);
      } else {
        front.calendarBff.on('patch', '/calendar/events/{id}/approval', refused);
        await page.result.current.handleValidateEvent(state.events[0], 'approved');
      }
      // MAIR-931: a refused deletion is reported as « Suppression impossible — <reason> ».
      const expected = operation === 'delete' ? `Suppression impossible — ${operation} refused` : `${operation} refused`;
      assert.equal((await page.waitFor(current => !current.saving)).error, expected);
      reply(readFails ? { status: 502, body: apiError('UNAVAILABLE', 'Read unavailable') } : { body: bootstrap() });
      await read;
      const after = await page.waitFor(current => !current.loading);
      assert.equal(after.error, expected);
      assert.equal(after.mutationError, expected);
      assert.equal(after.readError, readFails ? 'Read unavailable' : null);
      assert.equal(after.selectedEvent.id, 5);
      assert.deepEqual(after.events.map(event => event.id), [5, 6]);
      assert.equal(front.calendarBff.requests.filter(call => call.method !== 'GET').length, 1);
    });
  }
}

test('read retry clears only its error, and an explicit new form clears only the previous mutation error', async () => {
  const state = await renderLoadedPage();
  front.calendarRead({ status: 502, body: apiError('UNAVAILABLE', 'Read unavailable') });
  await state.refreshData();
  state.handleEventClick(state.events[0]);
  front.calendarBff.on('patch', '/calendar/events/{id}', { status: 403, body: apiError('FORBIDDEN', 'Edit refused') });
  await page.result.current.handleSaveEvent({ ...state.events[0], title: 'Unsaved draft' });
  let failed = await page.waitFor(current => !current.saving);
  assert.equal(failed.readError, 'Read unavailable');
  assert.equal(failed.mutationError, 'Edit refused');
  front.calendarRead({ body: bootstrap() });
  await failed.refreshData();
  failed = await page.waitFor(current => !current.loading);
  assert.equal(failed.readError, null);
  assert.equal(failed.mutationError, 'Edit refused');
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').length, 1);
  failed.openCreateModal();
  const opened = await page.waitFor(current => current.createModalOpen);
  assert.equal(opened.mutationError, null);
  assert.equal(opened.error, null);
});

test('a session refused by the BFF navigates to Login without automatic revocation', async () => {
  const window = installWindow();
  front.calendarRead({ status: 401, body: apiError('UNAUTHORIZED', 'Session invalide.') });
  front.userBff.on('post', '/auth/logout', { status: 204 });
  try {
    page = renderHook(useCalendarPage);
    await page.waitFor(() => window.location.assigned.length === 1);

    assert.deepEqual(front.userBff.sequence(), []);
  assert.equal(front.ownerCalls.length,0);
  assert.equal(window.location.reloads,0);
  assert.equal(new URL(window.location.assigned[0]).searchParams.get('redirect'),window.location.href);
  assert.equal(new URL(window.location.assigned[0]).searchParams.has('returnUrl'),false);
    assert.deepEqual(page.result.current.events, []);
  } finally {
    delete global.window;
  }
});

test('handleCreateEvent posts the event, appends it and moves the calendar to its date', async () => {
  await renderLoadedPage();
  // Deux mois après la date initiale : la navigation vers l'événement recharge forcément le bootstrap.
  const eventDate = new Date(initialDate.getFullYear(), initialDate.getMonth() + 2, 4);
  front.calendarBff.on('post', '/calendar/events', ({ body }) => ({ status: 201, body: calendarEvent(42, body) }));

  await page.result.current.handleCreateEvent({
    title: 'Vœux du maire', description: '', date: formatDateForQuery(eventDate), endDate: '', category: 'ceremony', startTime: '18:00', endTime: '19:00',
    location: 'Mairie', assigneeIds: [alice.id], recurrence: { frequency: 'none' },
  });
  const state = await page.waitFor((current) => !current.saving && !current.loading);

  assert.deepEqual(front.calendarBff.calls('/calendar/events', 'POST').map((call) => call.body.title), ['Vœux du maire']);
  assert.equal(state.createModalOpen, false);
  assert.equal(state.error, null);
  assert.equal(formatDateForQuery(state.selectedDate), formatDateForQuery(eventDate));
  assert.equal(front.pageSequence().at(-1), `GET /calendar/period?${rangeQuery('month', eventDate)}`);
});

test('handleCreateEvent reports a refused creation', async () => {
  await renderLoadedPage();
  front.calendarBff.on('post', '/calendar/events', { status: 403, body: apiError('FORBIDDEN', 'Création interdite') });

  await page.result.current.handleCreateEvent({ title: 'X', description: '', date: '2026-09-16', endDate: '', category: 'other', startTime: '09:00', endTime: '10:00', location: '', assigneeIds: [], recurrence: { frequency: 'none' } });
  const state = await page.waitFor((current) => !current.saving);

  assert.equal(state.error, 'Création interdite');
  assert.deepEqual(state.events.map((event) => event.id), [5, 6]);
});

test('handleSaveEvent patches the event and merges the saved version', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ body, pathParams }) => ({ body: calendarEvent(Number(pathParams.id), { ...body, category: 'activity' }) }));

  state.handleEventClick(state.events[0]);
  assert.equal(await page.result.current.handleSaveEvent({ ...state.events[0], title: 'Conseil renommé' }), true);
  const saved = await page.waitFor((current) => !current.saving);

  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').map((call) => [call.pathParams.id, call.body.title]), [['5', 'Conseil renommé']]);
  assert.equal(saved.events[0].title, 'Conseil renommé');
  assert.equal(saved.events[0].colorClassName, 'border border-transparent bg-[var(--mairie-success-surface)] text-[var(--mairie-success-text)]');
  assert.equal(saved.selectedEvent, null);
  assert.equal(saved.feedback, 'Événement modifié');
});

test('MAIR-926 C6: a saved edit that moves the event takes the calendar to its new date', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ body, pathParams }) => ({ body: calendarEvent(Number(pathParams.id), { ...body, date: '2026-11-05', endDate: '2026-11-05' }) }));
  state.handleEventClick(state.events[0]);
  assert.equal(await page.result.current.handleSaveEvent({ ...state.events[0], date: '2026-11-05', endDate: '2026-11-05' }), true);
  const moved = await page.waitFor((current) => !current.saving && formatDateForQuery(current.currentDate) === '2026-11-05');
  assert.equal(moved.feedback, 'Événement modifié');
  assert.equal(moved.selectedEvent, null);
});

test('handleSaveEvent reports a missing event', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}', { status: 404, body: apiError('NOT_FOUND', 'Événement introuvable') });

  assert.equal(await page.result.current.handleSaveEvent(state.events[1]), false);

  assert.equal((await page.waitFor((current) => !current.saving)).error, 'Événement introuvable');
});

test('a confirmed edit does not close another event selected during its request', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { title: 'Confirmed event edit' }),
  }));
  state.handleEventClick(state.events[0]);
  const request = state.handleSaveEvent({ ...state.events[0], title: 'Confirmed event edit' });
  state.handleEventClick(state.events[1]);
  assert.equal(await request, false);
  const after = await page.waitFor(current => !current.saving);
  assert.equal(after.events[0].title, 'Confirmed event edit');
  assert.equal(after.selectedEvent?.id, state.events[1].id);
});

test('a confirmed edit does not close the same event reopened after explicit cancellation', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { title: 'Confirmed earlier edit' }),
  }));
  state.handleEventClick(state.events[0]);
  const request = state.handleSaveEvent({ ...state.events[0], title: 'Confirmed earlier edit' });
  state.setSelectedEvent(null);
  state.handleEventClick(state.events[0]);
  assert.equal(await request, false);
  const after = await page.waitFor(current => !current.saving);
  assert.equal(after.events[0].title, 'Confirmed earlier edit');
  assert.equal(after.selectedEvent?.id, state.events[0].id);
});

test('a confirmed deletion does not close another event selected during its request', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });
  state.handleEventClick(state.events[0]);
  const request = state.handleDeleteEvent(state.events[0]);
  state.handleEventClick(state.events[1]);
  await request;
  const after = await page.waitFor(current => !current.saving);
  assert.deepEqual(after.events.map(event => event.id), [state.events[1].id]);
  assert.equal(after.selectedEvent?.id, state.events[1].id);
});

test('a confirmed deletion closes even a reopened copy of the deleted event', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });
  state.handleEventClick(state.events[0]);
  const request = state.handleDeleteEvent(state.events[0]);
  state.setSelectedEvent(null);
  state.handleEventClick(state.events[0]);
  await request;
  const after = await page.waitFor(current => !current.saving);
  assert.deepEqual(after.events.map(event => event.id), [state.events[1].id]);
  assert.equal(after.selectedEvent, null);
});

test('a bootstrap response started before a confirmed edit cannot restore the earlier event', async () => {
  const state = await renderLoadedPage();
  let reply;
  front.calendarRead(() => new Promise(resolve => { reply = resolve; }), { upcoming: { body: bootstrap() } });
  const read = state.refreshData();
  await page.waitFor(() => Boolean(reply));
  front.calendarBff.on('patch', '/calendar/events/{id}', ({ pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { title: 'Confirmed after read started' }),
  }));
  state.handleEventClick(state.events[0]);
  await state.handleSaveEvent({ ...state.events[0], title: 'Confirmed after read started' });
  reply({ body: bootstrap() });
  await read;
  const after = await page.waitFor(current => !current.loading && !current.saving);
  assert.equal(after.events[0].title, 'Confirmed after read started');
});

test('MAIR-911: an earlier refresh that ends first keeps the skeletons of the newer refresh', async () => {
  const state = await renderLoadedPage();
  const replies = [];
  front.calendarRead(() => new Promise(resolve => { replies.push(resolve); }), { upcoming: { body: bootstrap() } });
  const first = state.refreshData();
  await page.waitFor(() => replies.length === 1);
  const latest = page.result.current.refreshData();
  await page.waitFor(() => replies.length === 2);
  replies[0]({ body: bootstrap() });
  await first;
  const waiting = await page.waitFor(current => current.loading);
  assert.equal(waiting.panelsLoading, true, 'the newer refresh still shows the skeletons');
  replies[1]({ body: bootstrap() });
  await latest;
  const after = await page.waitFor(current => !current.loading);
  assert.equal(after.panelsLoading, false);
});

test('only the latest retry may update events, errors or the loading state', async () => {
  const state = await renderLoadedPage();
  const replies = [];
  front.calendarRead(() => new Promise(resolve => { replies.push(resolve); }), { upcoming: { body: bootstrap() } });
  const first = state.refreshData();
  await page.waitFor(() => replies.length === 1);
  const latest = state.refreshData();
  await page.waitFor(() => replies.length === 2);
  replies[0]({ status: 500, body: apiError('UNAVAILABLE', 'Earlier retry failed') });
  await first;
  const waiting = await page.waitFor(current => current.loading);
  assert.equal(waiting.error, null);
  replies[1]({ body: bootstrap({ events: [calendarEvent(42)] }) });
  await latest;
  const after = await page.waitFor(current => !current.loading);
  assert.deepEqual(after.events.map(event => event.id), [42]);
  assert.equal(after.error, null);
});

test('an earlier bootstrap cannot erase a confirmed creation and a fresh read remains authoritative', async () => {
  const state = await renderLoadedPage();
  let reply;
  front.calendarRead(() => new Promise(resolve => { reply = resolve; }), { upcoming: { body: bootstrap() } });
  const read = state.refreshData();
  await page.waitFor(() => Boolean(reply));
  front.calendarBff.on('post', '/calendar/events', { status: 201, body: calendarEvent(42) });
  const date = formatDateForQuery(state.currentDate);
  await state.handleCreateEvent({ title: 'Confirmed creation', description: '', date, endDate: '', category: 'meeting', startTime: '09:00', endTime: '10:00', location: '', assigneeIds: [], recurrence: { frequency: 'none' } });
  reply({ body: bootstrap() });
  await read;
  assert.deepEqual((await page.waitFor(current => !current.loading)).events.map(event => event.id), [5, 6, 42]);
  front.calendarRead({ body: bootstrap({ events: [calendarEvent(42, { title: 'Fresh official version' })] }) });
  await page.result.current.refreshData();
  const after = await page.waitFor(current => !current.loading);
  assert.deepEqual(after.events.map(event => event.id), [42]);
  assert.equal(after.events[0].title, 'Fresh official version');
});

test('a stale read cannot resurrect a confirmed deletion or undo an approval', async () => {
  for (const operation of ['delete', 'approve']) {
    const state = await renderLoadedPage();
    let reply;
    front.calendarRead(() => new Promise(resolve => { reply = resolve; }), { upcoming: { body: bootstrap() } });
    const read = state.refreshData();
    await page.waitFor(() => Boolean(reply));
    state.handleEventClick(state.events[0]);
    if (operation === 'delete') {
      front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });
      await state.handleDeleteEvent(state.events[0]);
    } else {
      front.calendarBff.on('patch', '/calendar/events/{id}/approval', { body: calendarEvent(5, { approvalStatus: 'approved', canValidate: false }) });
      await state.handleValidateEvent(state.events[0], 'approved');
    }
    reply({ body: bootstrap() });
    await read;
    const after = await page.waitFor(current => !current.loading && !current.saving);
    if (operation === 'delete') assert.deepEqual(after.events.map(event => event.id), [6]);
    else assert.equal(after.events[0].approvalStatus, 'approved');
    page.unmount();
    page = undefined;
  }
});

test('a confirmed approval cannot replace another selection or reopen a closed event', async () => {
  for (const close of [false, true]) {
    const state = await renderLoadedPage();
    front.calendarBff.on('patch', '/calendar/events/{id}/approval', ({ pathParams }) => ({
      body: calendarEvent(Number(pathParams.id), { approvalStatus: 'approved', canValidate: false }),
    }));
    state.handleEventClick(state.events[0]);
    const request = state.handleValidateEvent(state.events[0], 'approved');
    if (close) state.setSelectedEvent(null);
    else state.handleEventClick(state.events[1]);
    await request;
    const after = await page.waitFor(current => !current.saving);
    assert.equal(after.events[0].approvalStatus, 'approved');
    assert.equal(after.selectedEvent?.id ?? null, close ? null : state.events[1].id);
    page.unmount();
    page = undefined;
  }
});

test('MAIR-931: handleDeleteEvent deletes the event, removes it locally, resolves true and announces « Événement supprimé »', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });

  assert.equal(await page.result.current.handleDeleteEvent(state.events[1]), true);
  const after = await page.waitFor((current) => !current.saving);
  assert.equal(after.feedback, 'Événement supprimé');

  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}', 'DELETE').map((call) => call.pathParams.id), ['6']);
  assert.deepEqual(after.events.map((event) => event.id), [5]);
});

test('a synchronous repeated create or edit dispatch makes only one write and preserves refused official data', async () => {
  const state = await renderLoadedPage();
  state.handleEventClick(state.events[0]);
  front.calendarBff.on('patch', '/calendar/events/{id}', { status: 403, body: apiError('FORBIDDEN', 'Réessayer la modification') });
  const payload = { ...state.events[0], title: 'Draft, not official' };
  const first = state.handleSaveEvent(payload);
  assert.equal(await state.handleSaveEvent(payload), false);
  assert.equal(await first, false);
  const refused = await page.waitFor(current => !current.saving);
  assert.equal(front.calendarBff.calls('/calendar/events/{id}', 'PATCH').length, 1);
  assert.equal(refused.selectedEvent.title, state.events[0].title);
  assert.deepEqual(refused.events, state.events);

  refused.openCreateModal();
  front.calendarBff.on('post', '/calendar/events', { status: 403, body: apiError('FORBIDDEN', 'Réessayer la création') });
  const values = { title: 'Draft', description: '', date: '2026-09-16', endDate: '', category: 'other', startTime: '09:00', endTime: '10:00', location: '', assigneeIds: [], recurrence: { frequency: 'none' } };
  await Promise.all([refused.handleCreateEvent(values), refused.handleCreateEvent(values)]);
  const after = await page.waitFor(current => !current.saving);
  assert.equal(front.calendarBff.calls('/calendar/events', 'POST').length, 1);
  assert.equal(after.createModalOpen, true);
  assert.deepEqual(after.events, state.events);
});

test('MAIR-931: handleDeleteEvent reports a refused deletion and resolves false', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 403, body: apiError('FORBIDDEN', 'Suppression interdite') });

  assert.equal(await page.result.current.handleDeleteEvent(state.events[1]), false);

  const after = await page.waitFor((current) => !current.saving);
  assert.equal(after.error, 'Suppression impossible — Suppression interdite');
  assert.equal(after.events.length, 2);
});

test('handleValidateEvent sends the approval only for events the user can validate', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}/approval', ({ body, pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { approvalStatus: body.approvalStatus, canValidate: false }),
  }));

  await page.result.current.handleValidateEvent(state.events[1], 'approved');
  assert.equal(front.calendarBff.calls('/calendar/events/{id}/approval').length, 0);

  state.handleEventClick(state.events[0]);
  await page.result.current.handleValidateEvent(state.events[0], 'rejected');
  const after = await page.waitFor((current) => !current.saving);

  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}/approval').map((call) => call.body), [{ approvalStatus: 'rejected' }]);
  assert.equal(after.events[0].approvalStatus, 'rejected');
  assert.equal(after.selectedEvent.id, 5);
});

test('handleValidateEvent reports a refused approval', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('patch', '/calendar/events/{id}/approval', { status: 403, body: apiError('FORBIDDEN', 'Validation interdite') });

  await page.result.current.handleValidateEvent(state.events[0], 'approved');

  assert.equal((await page.waitFor((current) => !current.saving)).error, 'Validation interdite');
});

// MAIR-557: BFF_Calendar lists no longer carry the rights, createdById or description of each event.
const listedWithoutDetail = (event) => {
  const { canEdit, canDelete, canValidate, createdById, description, ...listed } = event;
  return listed;
};

test('MAIR-557: opening an event reads its detail and shows the rights the lists no longer carry', async () => {
  const full = bootstrap();
  const state = await renderLoadedPage({ ...full, events: full.events.map(listedWithoutDetail) });
  front.calendarBff.on('get', '/calendar/events/{id}', ({ pathParams }) => ({ body: full.events.find((event) => String(event.id) === pathParams.id) }));

  state.handleEventClick(state.events[0]);
  assert.equal((await page.waitFor((current) => current.selectedEvent?.id === 5)).selectedEvent.canEdit, undefined);
  const opened = await page.waitFor((current) => current.selectedEvent?.canEdit === true);

  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}', 'GET').map((call) => call.pathParams.id), ['5']);
  assert.equal(opened.selectedEvent.canDelete, true);
  assert.equal(opened.selectedEvent.canValidate, true);
  assert.equal(opened.selectedEvent.description, 'Description 5');
  assert.equal(opened.selectedEvent.colorClassName, state.events[0].colorClassName);
  assert.equal(opened.error, null);
});

test('MAIR-557: a late detail of a previously opened event cannot replace the current selection', async () => {
  const full = bootstrap();
  const state = await renderLoadedPage({ ...full, events: full.events.map(listedWithoutDetail) });
  let releaseFirst;
  const firstHeld = new Promise((resolve) => { releaseFirst = resolve; });
  front.calendarBff.on('get', '/calendar/events/{id}', async ({ pathParams }) => {
    if (pathParams.id === '5') await firstHeld;
    return { body: full.events.find((event) => String(event.id) === pathParams.id) };
  });

  state.handleEventClick(state.events[0]);
  (await page.waitFor((current) => current.selectedEvent?.id === 5)).handleEventClick(state.events[1]);
  const second = await page.waitFor((current) => current.selectedEvent?.id === 6 && current.selectedEvent.canEdit === true);
  releaseFirst();
  await page.waitFor(() => front.calendarBff.calls('/calendar/events/{id}', 'GET').length === 2);
  await new Promise((resolve) => setTimeout(resolve, 50));

  assert.equal(page.result.current.selectedEvent.id, 6);
  assert.equal(page.result.current.selectedEvent.canValidate, false);
  assert.equal(second.error, null);
});

test('MAIR-557: a refused detail keeps the event visible without actions and reports the error', async () => {
  const full = bootstrap();
  const state = await renderLoadedPage({ ...full, events: full.events.map(listedWithoutDetail) });
  front.calendarBff.on('get', '/calendar/events/{id}', { status: 404, body: apiError('NOT_FOUND', 'Événement introuvable') });

  state.handleEventClick(state.events[0]);
  const refused = await page.waitFor((current) => current.error !== null);

  assert.equal(refused.error, 'Événement introuvable');
  assert.equal(refused.selectedEvent.id, 5);
  assert.equal(refused.selectedEvent.canEdit, undefined);
});

test('MAIR-557: a detail started before a confirmed approval cannot restore the earlier status', async () => {
  const full = bootstrap();
  const state = await renderLoadedPage();
  let releaseDetail;
  const detailHeld = new Promise((resolve) => { releaseDetail = resolve; });
  front.calendarBff.on('get', '/calendar/events/{id}', async () => { await detailHeld; return { body: full.events[0] }; });
  front.calendarBff.on('patch', '/calendar/events/{id}/approval', ({ body, pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { approvalStatus: body.approvalStatus }),
  }));

  state.handleEventClick(state.events[0]);
  const opened = await page.waitFor((current) => current.selectedEvent?.id === 5);
  // The opened event has no rights until its detail answers; this approval is dispatched for the listed event.
  await opened.handleValidateEvent(state.events[0], 'approved');
  await page.waitFor((current) => !current.saving && current.selectedEvent?.approvalStatus === 'approved');
  releaseDetail();
  await page.waitFor(() => front.calendarBff.calls('/calendar/events/{id}', 'GET').length === 1);
  await new Promise((resolve) => setTimeout(resolve, 50));

  assert.equal(page.result.current.selectedEvent.approvalStatus, 'approved');
});

test('MAIR-557: rights an older list still carries are not shown before the detail, nor kept when it is refused', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('get', '/calendar/events/{id}', { status: 403, body: apiError('FORBIDDEN', 'Accès refusé') });

  state.handleEventClick(state.events[0]);
  const opened = await page.waitFor((current) => current.selectedEvent?.id === 5);
  assert.equal(opened.selectedEvent.canEdit, undefined);
  const refused = await page.waitFor((current) => current.error !== null);

  assert.equal(refused.error, 'Accès refusé');
  assert.equal(refused.selectedEvent.canEdit, undefined);
  assert.equal(refused.selectedEvent.canDelete, undefined);
  assert.equal(refused.selectedEvent.canValidate, undefined);
});

test('MAIR-1122: an answer replaces the event at once with its new look and is acknowledged', async () => {
  const state = await renderLoadedPage();
  front.calendarBff.on('put', '/calendar/events/{id}/participation', ({ body, pathParams }) => ({
    body: calendarEvent(Number(pathParams.id), { category: 'meeting', myParticipation: body.status, canRespond: true }),
  }));

  await page.result.current.handleRespond({ ...state.events[1], canRespond: false }, 'accepted');
  assert.equal(front.calendarBff.calls('/calendar/events/{id}/participation').length, 0, 'display guard: no answer without canRespond');

  state.handleEventClick(state.events[0]);
  await page.result.current.handleRespond({ ...state.events[0], canRespond: true }, 'declined');
  const after = await page.waitFor((current) => !current.saving);

  assert.deepEqual(front.calendarBff.calls('/calendar/events/{id}/participation').map((call) => call.body), [{ status: 'declined' }]);
  assert.equal(after.events[0].myParticipation, 'declined');
  assert.match(after.events[0].colorClassName, /bg-transparent text-\[var\(--mairie-muted\)\]/, 'the pill takes the declined look without a reload');
  assert.equal(after.selectedEvent.myParticipation, 'declined');
  assert.equal(after.feedback, 'Réponse envoyée');
  assert.equal(after.mutationError, null);
});

test('MAIR-1122: a refused answer is an error and keeps the previous state', async () => {
  const state = await renderLoadedPage();
  const before = state.events[0];
  front.calendarBff.on('put', '/calendar/events/{id}/participation', { status: 403, body: apiError('FORBIDDEN', 'Réponse refusée') });

  await page.result.current.handleRespond({ ...before, canRespond: true }, 'accepted');
  const after = await page.waitFor((current) => !current.saving);

  assert.equal(after.mutationError, 'Réponse refusée');
  assert.equal(after.feedback, null);
  assert.equal(after.events[0].myParticipation, before.myParticipation);
  assert.equal(after.events[0].colorClassName, before.colorClassName);
});

// MAIR-1506: « À venir » lists the next three occurrences from today, whatever period the page displays.
const inDays = (days) => formatDateForQuery(new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate() + days));
const allDay = { startTime: '00:00', endTime: '23:59' };
const listed = (state) => state.upcoming.map(({ event, date }) => [event.id, formatDateForQuery(date)]);
/** Answers each read with the events of its period, a series being listed from its first day to its last one, as the BFF does. */
function serveEvents(events, options) {
  front.calendarRead(({ url }) => {
    const { searchParams } = new URL(url, 'http://calendar.test');
    return { body: bootstrap({ events: events.filter((event) => event.date <= searchParams.get('to')
      && (event.recurrence?.endsOn ?? event.endDate ?? event.date) >= searchParams.get('from')) }) };
  }, options);
}
const upcomingSettled = (state) => !state.loading && (state.upcomingState ?? 'default') === 'default' && state.upcoming.length === 3;

test('MAIR-1506: « À venir » keeps the same three events in any month, week or day, without a request on each navigation', async () => {
  serveEvents([
    calendarEvent(1, { ...allDay, date: inDays(0) }),
    calendarEvent(2, { ...allDay, date: inDays(1) }),
    // Weekly from three weeks ago: its past occurrences are not listed, the next one (in two days) is.
    calendarEvent(3, { ...allDay, date: inDays(-19), recurrence: { frequency: 'weekly', interval: 1, endsOn: inDays(120) } }),
    calendarEvent(4, { ...allDay, date: inDays(3) }),
  ]);
  page = renderHook(useCalendarPage);
  const expected = [[1, inDays(0)], [2, inDays(1)], [3, inDays(2)]];
  assert.deepEqual(listed(await page.waitFor(upcomingSettled)), expected);
  const reads = front.upcomingReads().length;
  assert.ok(reads <= 1);

  for (const view of ['month', 'week', 'day']) {
    page.result.current.setView(view);
    page.result.current.handleSelectDate(new Date(initialDate.getFullYear(), initialDate.getMonth() + 2, 15));
    for (const move of ['handleNext', 'handleNext', 'handlePrevious']) {
      page.result.current[move]();
      const state = await page.waitFor((current) => !current.loading && current.view === view);
      assert.deepEqual(listed(state), expected, `${view} ${move}`);
      assert.equal(state.upcomingState, 'default');
    }
  }
  page.result.current.handleSelectDate(new Date(initialDate.getFullYear(), initialDate.getMonth() - 3, 15));
  assert.deepEqual(listed(await page.waitFor((current) => !current.loading)), expected, 'a past month');
  assert.equal(front.upcomingReads().length, reads, 'navigating never reads the events to come again');
});

test('MAIR-1506: a page opened on another month reads the events to come from today', async () => {
  const window = installWindow();
  window.location.search = `?date=${inDays(100)}`;
  try {
    serveEvents([calendarEvent(1, { ...allDay, date: inDays(0) }), calendarEvent(2, { ...allDay, date: inDays(1) }), calendarEvent(3, { ...allDay, date: inDays(100) }), calendarEvent(4, { ...allDay, date: inDays(101) })]);
    page = renderHook(useCalendarPage);
    const state = await page.waitFor(upcomingSettled);
    assert.deepEqual(listed(state), [[1, inDays(0)], [2, inDays(1)], [3, inDays(100)]]);
    assert.deepEqual(front.upcomingReads(), [`GET /calendar/period?${upcomingQuery()}`]);
  } finally {
    delete global.window;
  }
});

test('MAIR-1506: a series of the displayed month never hides an event past the days that were read', async () => {
  // The two single events are after the grid of the month, which only gives the series: its second occurrence is later still.
  serveEvents([
    calendarEvent(1, { ...allDay, date: inDays(0), recurrence: { frequency: 'daily', interval: 60, endsOn: inDays(300) } }),
    calendarEvent(2, { ...allDay, date: inDays(50) }),
    calendarEvent(3, { ...allDay, date: inDays(55) }),
  ]);
  page = renderHook(useCalendarPage);
  assert.deepEqual(listed(await page.waitFor(upcomingSettled)), [[1, inDays(0)], [2, inDays(50)], [3, inDays(55)]]);
});

test('MAIR-1515: an event started before the first day read and not over is listed first, with its start date', async () => {
  const window = installWindow();
  // Another month is displayed: only the read that starts today can give the event.
  window.location.search = `?date=${inDays(100)}`;
  try {
    serveEvents([
      calendarEvent(1, { ...allDay, date: inDays(-1), endDate: inDays(0) }),
      calendarEvent(2, { ...allDay, date: inDays(-3), endDate: inDays(-1) }),
      calendarEvent(3, { ...allDay, date: inDays(2) }),
      calendarEvent(4, { ...allDay, date: inDays(5) }),
    ]);
    page = renderHook(useCalendarPage);
    assert.deepEqual(listed(await page.waitFor(upcomingSettled)), [[1, inDays(-1)], [3, inDays(2)], [4, inDays(5)]]);
  } finally {
    delete global.window;
  }
});

test('MAIR-1506: a month that already gives three events to come reads nothing more', async () => {
  await renderLoadedPage(bootstrap({ events: [1, 2, 3].map((id) => calendarEvent(id, allDay)) }));
  page.result.current.handleNext();
  const state = await page.waitFor((current) => !current.loading && front.pageRequests().length === 2);
  assert.deepEqual(listed(state), [1, 2, 3].map((id) => [id, inDays(0)]));
  assert.deepEqual(front.upcomingReads(), []);
});

test('MAIR-1506: fewer than three events within 365 days are all listed, none says so once the days are read', async () => {
  serveEvents([calendarEvent(1, { ...allDay, date: inDays(200) }), calendarEvent(2, { ...allDay, date: inDays(365) })]);
  page = renderHook(useCalendarPage);
  let state = await page.waitFor((current) => !current.loading && current.upcomingState === 'default');
  assert.deepEqual(listed(state), [[1, inDays(200)]], 'the 366th day is out of the horizon');
  page.unmount();

  let release;
  serveEvents([], { upcoming: () => new Promise((resolve) => { release = resolve; }) });
  page = renderHook(useCalendarPage);
  state = await page.waitFor((current) => !current.loading && Boolean(release));
  assert.equal(state.upcomingState, 'loading', 'not « Aucun événement prévu » before the read is confirmed');
  release({ body: bootstrap({ events: [] }) });
  state = await page.waitFor((current) => current.upcomingState === 'default');
  assert.deepEqual(state.upcoming, []);
});

test('MAIR-1506: a created, edited or deleted event updates « À venir » at once from another month', async () => {
  const events = [1, 2, 3].map((id) => calendarEvent(id, { ...allDay, date: inDays(id * 40) }));
  serveEvents(events);
  page = renderHook(useCalendarPage);
  await page.waitFor(upcomingSettled);

  front.calendarBff.on('post', '/calendar/events', () => ({ status: 201, body: calendarEvent(9, { ...allDay, date: inDays(1) }) }));
  await page.result.current.handleCreateEvent({ title: 'X', description: '', date: inDays(1), endDate: '', category: 'other', startTime: '00:00', endTime: '23:59', location: '', assigneeIds: [], recurrence: { frequency: 'none' } });
  let state = await page.waitFor((current) => !current.saving && upcomingSettled(current));
  assert.deepEqual(listed(state), [[9, inDays(1)], [1, inDays(40)], [2, inDays(80)]]);

  front.calendarBff.on('patch', '/calendar/events/{id}', () => ({ body: calendarEvent(3, { ...allDay, date: inDays(0) }) }));
  await page.result.current.handleSaveEvent({ ...events[2], date: inDays(0) });
  state = await page.waitFor((current) => !current.saving && upcomingSettled(current));
  assert.deepEqual(listed(state), [[3, inDays(0)], [9, inDays(1)], [1, inDays(40)]]);

  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });
  await page.result.current.handleDeleteEvent(events[0]);
  state = await page.waitFor((current) => !current.saving && upcomingSettled(current));
  assert.deepEqual(listed(state), [[3, inDays(0)], [9, inDays(1)], [2, inDays(80)]]);
});

test('MAIR-1506: an answer read before a deletion cannot bring the event back', async () => {
  const replies = [];
  serveEvents([calendarEvent(5, allDay)], { upcoming: () => new Promise((resolve) => { replies.push(resolve); }) });
  page = renderHook(useCalendarPage);
  await page.waitFor(() => replies.length === 1);
  front.calendarBff.on('delete', '/calendar/events/{id}', { status: 204 });
  await page.result.current.handleDeleteEvent(calendarEvent(5));
  await page.waitFor(() => replies.length === 2);
  replies[1]({ body: bootstrap({ events: [calendarEvent(6, { ...allDay, date: inDays(9) })] }) });
  replies[0]({ body: bootstrap({ events: [calendarEvent(5, allDay)] }) });
  await front.idle();
  const state = await page.waitFor((current) => current.upcomingState === 'default');
  assert.deepEqual(listed(state), [[6, inDays(9)]]);
});

test('MAIR-1506: a refused read of the events to come leaves the calendar usable, « Réessayer » reads them again', async () => {
  serveEvents([], { upcoming: { status: 502, body: apiError('BAD_GATEWAY', 'Indisponible') } });
  page = renderHook(useCalendarPage);
  let state = await page.waitFor((current) => current.upcomingState === 'unavailable');
  assert.equal(state.readError, null);
  page.result.current.handleNext();
  await page.waitFor((current) => !current.loading && front.pageRequests().length === 2);
  assert.equal(front.upcomingReads().length, 1, 'a refusal is not retried on each navigation');
  serveEvents([calendarEvent(1, { ...allDay, date: inDays(100) })]);
  await page.result.current.refreshData();
  state = await page.waitFor((current) => current.upcomingState === 'default' && current.upcoming.length === 1);
  assert.deepEqual(listed(state), [[1, inDays(100)]]);
});
