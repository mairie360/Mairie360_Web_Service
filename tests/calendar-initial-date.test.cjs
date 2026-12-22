const assert = require('node:assert/strict');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { loadTs, stubModule, SRC } = require('./support/calendar/load-ts.cjs');
const { react, renderHook } = require('./support/calendar/hook-runner.cjs');

const RealDate = Date;
let clock = new RealDate(Date.UTC(2026, 8, 30, 23, 59)).getTime();
class ClockDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [clock])); }
  static now() { return clock; }
}
// Load once before the tested mount dates, as a long-lived server/tab would.
global.Date = ClockDate;
stubModule('react', react);
loadTs('app/calendar/date-utils');
const loads = [];
const upcomingLoads = [];
stubModule(path.join(SRC, 'modules/calendar/page/api.ts'), {
  loadCalendarData: async (range) => {
    // MAIR-1506: the 365 days of « À venir » are counted apart from the reads of the displayed period.
    const days = (Date.parse(range.to) - Date.parse(range.from)) / 864e5 + 1;
    (days === 365 ? upcomingLoads : loads).push({ from: range.from, to: range.to });
    return { events: [], people: [], categories: [], services: [] };
  },
});
const { useCalendarPage } = loadTs('app/calendar/use-calendar-page');
const { formatDateForQuery } = loadTs('app/calendar/date-utils');
global.Date = RealDate;
let page;

beforeEach(() => {
  global.Date = ClockDate;
  clock = new RealDate(Date.UTC(2026, 9, 1, 10)).getTime();
  global.window = { location: { search: '' } };
  loads.length = 0;
  upcomingLoads.length = 0;
});
afterEach(() => {
  page?.unmount();
  page = undefined;
  global.Date = RealDate;
  delete global.window;
});
const at = (...parts) => { clock = new RealDate(RealDate.UTC(...parts)).getTime(); };
async function mountPage() {
  page = renderHook(useCalendarPage);
  return page.waitFor((state) => !state.loading);
}

test('cached module initializes each mount from the current browser date/month', async () => {
  let state = await mountPage();
  assert.equal(formatDateForQuery(state.currentDate), '2026-10-01');
  assert.equal(formatDateForQuery(state.selectedDate), '2026-10-01');
  assert.deepEqual(loads, [{ from: '2026-09-28', to: '2026-11-01' }]);
  assert.deepEqual(upcomingLoads, [{ from: '2026-10-01', to: '2027-09-30' }], 'MAIR-1506: « À venir » starts today');
  page.unmount();
  at(2026, 10, 1, 10);
  state = await mountPage();
  assert.equal(formatDateForQuery(state.currentDate), '2026-11-01');
  assert.equal(formatDateForQuery(state.selectedDate), '2026-11-01');
  assert.equal(loads.length, 2, 'one bootstrap per mount, no stale-month request');
});

test('an unselected creation default refreshes after midnight and year rollover', async () => {
  at(2026, 11, 31, 23, 59);
  await mountPage();
  at(2027, 0, 1, 0, 1);
  page.result.current.openCreateModal();
  const state = await page.waitFor((current) => current.createModalOpen);
  assert.equal(state.createInitialValues.date, '01-01-2027');
  assert.equal(formatDateForQuery(state.currentDate), '2026-12-31', 'do not force the browsed period');
  assert.equal(loads.length, 1, 'opening a draft performs no data request');
});

test('a deliberately selected date survives midnight instead of becoming today', async () => {
  await mountPage();
  page.result.current.handleSelectDate(new ClockDate(2026, 8, 17));
  await page.waitFor((state) => formatDateForQuery(state.selectedDate) === '2026-09-17' && !state.loading);
  at(2026, 9, 2, 0, 1);
  page.result.current.openCreateModal();
  const state = await page.waitFor((current) => current.createModalOpen);
  assert.equal(state.createInitialValues.date, '17-09-2026');
});

for (const [mode, direction, expected] of [
  ['month', 'handleNext', '2027-01-01'],
  ['week', 'handlePrevious', '2026-12-24'],
  ['day', 'handleNext', '2027-01-01'],
]) {
  test(`${mode} ${direction} makes an implicit date deliberate before a later midnight`, async () => {
    at(2026, 11, 31, 23, 59);
    await mountPage();
    page.result.current.setView(mode);
    await page.waitFor((state) => state.view === mode && !state.loading);
    page.result.current[direction]();
    let state = await page.waitFor((current) => !current.loading && formatDateForQuery(current.currentDate) === expected);
    const reads = loads.length;
    at(2027, 0, 2, 0, 1);
    state.openCreateModal();
    state = await page.waitFor((current) => current.createModalOpen);
    assert.equal(formatDateForQuery(state.selectedDate), expected);
    assert.equal(formatDateForQuery(state.createInitialValues.date), expected);
    assert.equal(loads.length, reads, 'opening a navigated draft performs no data request');
  });
}

test('valid deep links and explicit time slots keep their own dates', async () => {
  window.location.search = '?date=2026-12-04';
  let state = await mountPage();
  assert.equal(formatDateForQuery(state.currentDate), '2026-12-04');
  at(2027, 0, 1, 0, 1);
  state.openCreateModal();
  state = await page.waitFor((current) => current.createModalOpen);
  assert.equal(state.createInitialValues.date, '04-12-2026');
  state.setCreateModalOpen(false);
  state.handleSelectSlot(new ClockDate(2027, 1, 5), '14:30');
  state = await page.waitFor((current) => current.createInitialValues.startTime === '14:30');
  assert.deepEqual(state.createInitialValues, { date: '05-02-2027', endDate: '', startTime: '14:30', endTime: '15:30' });
});

test('invalid links initialize today, never the module loading day', async () => {
  window.location.search = '?date=2026-02-31&event=missing';
  const state = await mountPage();
  assert.equal(formatDateForQuery(state.currentDate), '2026-10-01');
  assert.equal(state.selectedEvent, null);
  assert.equal(loads.length, 1);
});

test('an explicit creation date wins without changing the selected day', async () => {
  await mountPage();
  page.result.current.openCreateModal(new ClockDate(2026, 9, 14), '11:00');
  const state = await page.waitFor((current) => current.createModalOpen);
  assert.equal(state.createInitialValues.date, '14-10-2026');
  assert.equal(state.createInitialValues.startTime, '11:00');
  assert.equal(formatDateForQuery(state.selectedDate), '2026-10-01');
});
