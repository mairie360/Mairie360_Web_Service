const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { installReactRuntime, mount } = require('./support/server-view.cjs');
const { router } = installReactRuntime({ pathname: '/calendrier' });
const React = require('react');
const { loadTs } = require('./support/calendar/load-ts.cjs');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { bootstrap, calendarEvent, installWindow, sessionResponse, apiError, hasPageStatus } = require('./support/calendar/calendar-fixtures.cjs');
const Client = require('./support/calendar/framed-calendar.cjs').framedCalendar();
const { formatDateForQuery, getCalendarPeriodRange } = loadTs('app/calendar/date-utils');
// MAIR-1421 F42: the day view reads its whole month for the statistics.
const monthRange = getCalendarPeriodRange('month', '2026-11-17');
const MONTH_READ = `GET /calendar/period?from=${formatDateForQuery(monthRange.from)}&to=${formatDateForQuery(monthRange.to)}`;
const front = new FrontHarness();
let view;
const data = () => bootstrap({ events: [calendarEvent(5, { date: '2026-11-17', title: 'Confirmed server event' })] });
const initial = () => ({ status: 'confirmed', data: data(), query: { view: 'day', date: '2026-11-17', linkedDate: true, eventId: null } });
before(() => front.start());
after(() => front.stop());
beforeEach(() => {
  front.reset(); router.reset();
  const browser = installWindow(); browser.location.search = '?view=day&date=2026-11-17';
  front.cookies.set('accessToken', jwtFor(1));
  front.userBff.on('get', '/me', { body: sessionResponse() });
});
afterEach(() => { view?.unmount(); view = undefined; assert.deepEqual(front.allViolations(), []); });

test('hydration shows the confirmed period immediately and revisiting it reuses the seeded account cache', async () => {
  front.calendarRead({ body: data() });
  view = mount(React.createElement(Client, { initial: initial() }));
  assert.match(view.html, /Confirmed server event/);
  await view.waitFor(() => front.calendarBff.requests.length === 1);
  assert.deepEqual(front.calendarBff.sequence(), [MONTH_READ], 'the confirmed day is not read again, only its month for the statistics');
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.waitFor(() => front.calendarBff.requests.length === 2 && !hasPageStatus(view.html));
  assert.equal(front.calendarBff.sequence()[1], 'GET /calendar/period?from=2026-11-18&to=2026-11-18');
  await view.act(() => view.props('CalendarToolbar').onPrevious());
  await view.waitFor(() => view.text().includes('Confirmed server event') && !hasPageStatus(view.html));
  await view.settle();
  assert.equal(front.calendarBff.requests.length, 2, 'the seeded day and the month come from the cache');
});

test('foreground verification keeps an open event draft on both confirmed and refused reads', async () => {
  front.calendarRead({ body: data() });
  view = mount(React.createElement(Client, { initial: initial() }));
  await view.waitFor(() => front.calendarBff.sequence().includes(MONTH_READ));
  await view.act(() => view.props('CalendarHeader').onCreate());
  await view.fire(props => props.id === 'event-title', 'onChange', { target: { value: 'Draft across foreground' } });
  front.calendarRead({ body: bootstrap({ events: [calendarEvent(5, { date: '2026-11-17', title: 'Foreground event' })] }) });
  await view.act(() => window.dispatchEvent({ type: 'focus' }));
  await view.waitFor(() => front.calendarBff.sequence().some((call) => call.startsWith('GET /calendar/bootstrap?')) && view.text().includes('Foreground event'));
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Draft across foreground');
  front.calendarRead({ status: 503, body: apiError('UNAVAILABLE', 'Foreground read refused') });
  await view.act(() => window.dispatchEvent({ type: 'focus' }));
  await view.waitFor(() => view.text().includes('Foreground read refused'));
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Draft across foreground');
  // MAIR-911: a refused read replaces the panels with their unavailable states, the open draft stays.
  assert.match(view.text(), /Calendrier indisponible\./);
  assert.match(view.text(), /Statistiques indisponibles\./);
});

test('an unavailable server receipt resumes through the existing browser bootstrap route', async () => {
  front.calendarRead({ body: data() });
  view = mount(React.createElement(Client, { initial: { status: 'unavailable', message: 'Initial server read unavailable' } }));
  await view.waitFor(() => view.text().includes('Confirmed server event') && !hasPageStatus(view.html));
  assert.equal(front.calendarBff.sequence()[0], 'GET /calendar/bootstrap?from=2026-11-17&to=2026-11-17');
  assert.doesNotMatch(view.text(), /Initial server read unavailable/);
});
