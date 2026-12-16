const assert = require('node:assert/strict');
const { test, before, after, beforeEach, afterEach } = require('node:test');
const { installReactRuntime, mount } = require('./support/server-view.cjs');
const { router } = installReactRuntime({ pathname: '/calendrier' });
const React = require('react');
const { loadTs } = require('./support/calendar/load-ts.cjs');
const { FrontHarness, jwtFor } = require('./support/calendar/front-harness.cjs');
const { bootstrap, calendarEvent, installWindow, sessionResponse, apiError, hasPageStatus } = require('./support/calendar/calendar-fixtures.cjs');
const Client = require('./support/calendar/framed-calendar.cjs').framedCalendar();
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
  await view.settle();
  assert.deepEqual(front.calendarBff.sequence(), []);
  // MAIR-1380: the server read the month grid of the day: the next day needs no read.
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.settle();
  assert.deepEqual(front.calendarBff.sequence(), []);
  await view.act(() => view.props('CalendarToolbar').onViewChange('month'));
  await view.act(() => view.props('CalendarToolbar').onNext());
  await view.waitFor(() => front.calendarBff.requests.length === 1 && !hasPageStatus(view.html));
  assert.equal(front.calendarBff.sequence()[0], 'GET /calendar/period?from=2026-11-30&to=2027-01-03');
  await view.act(() => view.props('CalendarToolbar').onPrevious());
  await view.waitFor(() => view.text().includes('Confirmed server event') && !hasPageStatus(view.html));
  assert.equal(front.calendarBff.requests.length, 1);
});

test('foreground verification keeps an open event draft on both confirmed and refused reads', async () => {
  view = mount(React.createElement(Client, { initial: initial() }));
  await view.act(() => view.props('CalendarHeader').onCreate());
  await view.fire(props => props.id === 'event-title', 'onChange', { target: { value: 'Draft across foreground' } });
  front.calendarRead({ body: bootstrap({ events: [calendarEvent(5, { date: '2026-11-17', title: 'Foreground event' })] }) });
  await view.act(() => window.dispatchEvent({ type: 'focus' }));
  await view.waitFor(() => front.calendarBff.requests.length === 1 && view.text().includes('Foreground event'));
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Draft across foreground');
  front.calendarRead({ status: 503, body: apiError('UNAVAILABLE', 'Foreground read refused') });
  await view.act(() => window.dispatchEvent({ type: 'focus' }));
  await view.waitFor(() => view.text().includes('Le calendrier est temporairement indisponible.'));
  assert.equal(view.hostElements(props => props.id === 'event-title')[0].props.value, 'Draft across foreground');
  // MAIR-911: a refused read replaces the panels with their unavailable states, the open draft stays.
  assert.match(view.text(), /Statistiques indisponibles/);
});

test('an unavailable server receipt resumes through the existing browser bootstrap route', async () => {
  front.calendarRead({ body: data() });
  view = mount(React.createElement(Client, { initial: { status: 'unavailable', message: 'Initial server read unavailable' } }));
  await view.waitFor(() => view.text().includes('Confirmed server event') && !hasPageStatus(view.html));
  // MAIR-1380: the month grid of the day.
  assert.equal(front.calendarBff.sequence()[0], 'GET /calendar/bootstrap?from=2026-10-26&to=2026-12-06');
  assert.doesNotMatch(view.text(), /Initial server read unavailable/);
});
