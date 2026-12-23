const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { loadTs } = require('./support/calendar/load-ts.cjs');

// Logique pure du calendrier (dates, statistiques, couleurs) et navigation entre modules : aucune requête réseau.

const dates = loadTs('app/calendar/date-utils');
const { buildStats, eventOccursOnDate, getUpcomingOccurrences } = loadTs('app/calendar/stats');
const { getEventColor, getEventTone, resolveAssignees } = loadTs('app/calendar/constants');
const { applyEventSearch, matchesEventSearch } = loadTs('app/calendar/search');
const filters = loadTs('app/calendar/filters');
const { countOccurrencesBetween } = loadTs('app/calendar/stats');
const calendarDate = loadTs('components/CalendarPage/calendar-date');

const ymd = (date) => dates.formatDateForQuery(date);

test('parseDateInput accepts Date, YYYY-MM-DD, DD-MM-YYYY and DD/MM/YYYY at local midnight', () => {
  assert.equal(ymd(dates.parseDateInput(new Date(2026, 8, 16, 18, 30))), '2026-09-16');
  assert.equal(ymd(dates.parseDateInput(' 2026-09-16 ')), '2026-09-16');
  assert.equal(ymd(dates.parseDateInput('16-09-2026')), '2026-09-16');
  assert.equal(ymd(dates.parseDateInput('16/09/2026')), '2026-09-16');
  assert.equal(ymd(dates.parseDateInput('September 16, 2026 10:00')), '2026-09-16');
  assert.equal(dates.parseDateInput(new Date(2026, 8, 16, 18)).getHours(), 0);
  assert.ok(dates.parseDateInput() instanceof Date);
});

test('date formatting matches the server (DD-MM-YYYY) and the contract query (YYYY-MM-DD) formats', () => {
  assert.equal(dates.formatDateForServer('2026-01-05'), '05-01-2026');
  assert.equal(dates.formatDateForQuery('05-01-2026'), '2026-01-05');
  assert.equal(dates.formatMonthYear('2026-09-16'), 'Septembre 2026');
  assert.equal(dates.formatFullDate('2026-09-16'), '16 septembre 2026');
});

test('period ranges cover whole weeks starting on Monday', () => {
  assert.deepEqual(Object.values(dates.getCalendarPeriodRange('month', '2026-09-16')).map(ymd), ['2026-08-31', '2026-10-04']);
  assert.deepEqual(Object.values(dates.getCalendarPeriodRange('week', '2026-09-20')).map(ymd), ['2026-09-14', '2026-09-20']);
  assert.deepEqual(Object.values(dates.getCalendarPeriodRange('day', '2026-09-16')).map(ymd), ['2026-09-16', '2026-09-16']);
  assert.equal(ymd(dates.startOfWeek('2026-09-20')), '2026-09-14');
  assert.equal(ymd(dates.endOfWeek('2026-09-14')), '2026-09-20');
});

test('period navigation and titles follow the view', () => {
  assert.equal(ymd(dates.getNextPeriod('2026-01-31', 'month')), '2026-02-01');
  assert.equal(ymd(dates.getPreviousPeriod('2026-01-31', 'month')), '2025-12-01');
  assert.equal(ymd(dates.getNextPeriod('2026-09-16', 'week')), '2026-09-23');
  assert.equal(ymd(dates.getPreviousPeriod('2026-09-16', 'week')), '2026-09-09');
  assert.equal(ymd(dates.getNextPeriod('2026-12-31', 'day')), '2027-01-01');
  assert.equal(ymd(dates.getPreviousPeriod('2026-03-01', 'day')), '2026-02-28');
  assert.equal(dates.getPeriodTitle('month', '2026-09-16'), 'Septembre 2026');
  // MAIR-893: the mockup titles of the calendar panel.
  assert.equal(dates.getPeriodTitle('week', '2026-09-16'), '14 – 20 septembre 2026');
  assert.equal(dates.getPeriodTitle('week', '2026-12-02'), '30 novembre – 6 décembre 2026');
  assert.equal(dates.getPeriodTitle('week', '2026-12-30'), '28 décembre 2026 – 3 janvier 2027');
  assert.equal(dates.getPeriodTitle('day', '2026-09-16'), 'Mercredi 16 septembre 2026');
  assert.equal(dates.getPeriodTitle('day', '2026-11-12'), 'Jeudi 12 novembre 2026');
});

test('buildCreateInitialValues prefills a one-hour slot', () => {
  assert.deepEqual(dates.buildCreateInitialValues('2026-09-16'), { date: '16-09-2026', endDate: '', startTime: '09:00', endTime: '10:00' });
  assert.deepEqual(dates.buildCreateInitialValues(new Date(2026, 8, 16), '23:30'), { date: '16-09-2026', endDate: '', startTime: '23:30', endTime: '00:30' });
});

test('eventOccursOnDate handles multi-day events and daily, weekly and monthly recurrences', () => {
  const multiDay = { id: 1, title: 'Salon', date: '2026-09-16', endDate: '2026-09-18' };
  assert.equal(eventOccursOnDate(multiDay, '2026-09-17'), true);
  assert.equal(eventOccursOnDate(multiDay, '2026-09-19'), false);

  const daily = { id: 2, title: 'Point', date: '2026-09-01', recurrence: { frequency: 'daily', interval: 2, endsOn: '2026-09-09' } };
  assert.equal(eventOccursOnDate(daily, '2026-09-05'), true);
  assert.equal(eventOccursOnDate(daily, '2026-09-06'), false);
  assert.equal(eventOccursOnDate(daily, '2026-09-11'), false);
  assert.equal(eventOccursOnDate(daily, '2026-08-30'), false);

  const weekly = { id: 3, title: 'Marché', date: '2026-09-02', recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [3, 6] } };
  assert.equal(eventOccursOnDate(weekly, '2026-09-12'), true);
  assert.equal(eventOccursOnDate(weekly, '2026-09-13'), false);
  const weeklyDefault = { id: 4, title: 'Permanence', date: '2026-09-02', recurrence: { frequency: 'weekly', interval: 2 } };
  assert.equal(eventOccursOnDate(weeklyDefault, '2026-09-16'), true);
  assert.equal(eventOccursOnDate(weeklyDefault, '2026-09-09'), false);

  const monthly = { id: 5, title: 'Conseil', date: '2026-01-15', recurrence: { frequency: 'monthly', interval: 3 } };
  assert.equal(eventOccursOnDate(monthly, '2026-04-15'), true);
  assert.equal(eventOccursOnDate(monthly, '2026-05-15'), false);
  assert.equal(eventOccursOnDate({ ...monthly, recurrence: { frequency: 'none' } }, '2026-04-15'), false);
});

test('MAIR-918: buildStats counts the occurrences of the displayed month per API category', () => {
  const events = [
    { id: 1, title: 'A', date: '2026-09-16', category: 'meeting' },
    { id: 2, title: 'B', date: '2026-09-14', endDate: '2026-09-15', category: 'activity' },
    { id: 3, title: 'C', date: '2026-09-01', category: 'ceremony', recurrence: { frequency: 'weekly', daysOfWeek: [3] } },
    { id: 4, title: 'D', date: '2026-10-02', category: 'meeting' },
  ];
  const categories = [{ value: 'meeting', label: 'Réunion' }, { value: 'activity', label: 'Animation' }, { value: 'ceremony', label: 'Cérémonie' }, { value: 'other', label: 'Autre' }, { value: 'vote', label: 'Scrutin' }];
  // September: A, B once (an occurrence counts once, on its first day), C on Tuesday 1st (base date) and the 5 Wednesdays.
  assert.deepEqual(buildStats(events, new Date(2026, 8, 16), categories), {
    month: 'septembre', year: 2026, total: 8,
    items: [
      { category: 'meeting', label: 'Réunions', value: 1 }, { category: 'activity', label: 'Animations', value: 1 },
      { category: 'ceremony', label: 'Cérémonies', value: 6 }, { category: 'other', label: 'Autres', value: 0 },
      { category: 'vote', label: 'Scrutin', value: 0 },
    ],
  });
  // F3: moving to October recomputes them.
  const october = buildStats(events, new Date(2026, 9, 1), categories);
  assert.equal(october.month, 'octobre');
  assert.equal(october.items.find((item) => item.category === 'meeting').value, 1);
  assert.equal(buildStats([], new Date(2026, 8, 16)).total, 0);
});

test('MAIR-918: getUpcomingOccurrences lists the next three occurrences from now, recurrences included', () => {
  const events = [
    { id: 1, title: 'Fini', date: '2026-11-18', startTime: '08:00', endTime: '09:00' },
    { id: 2, title: 'En cours', date: '2026-11-18', startTime: '09:30', endTime: '11:00' },
    { id: 3, title: 'Permanence', date: '2026-11-02', startTime: '14:00', endTime: '16:00', recurrence: { frequency: 'weekly', daysOfWeek: [4] } },
    { id: 4, title: 'Passé', date: '2026-11-10' },
  ];
  const now = new Date(2026, 10, 18, 10, 0), today = new Date(2026, 10, 18);
  const upcoming = getUpcomingOccurrences(events, now, today);
  assert.deepEqual(upcoming.map(({ event, date }) => [event.title, date.getDate()]), [['En cours', 18], ['Permanence', 19], ['Permanence', 26]]);
  assert.deepEqual(getUpcomingOccurrences([], now, today), []);
});

describe('MAIR-1515: « À venir » keeps an event until it is over', () => {
  const now = new Date(2026, 11, 23, 13, 0), today = new Date(2026, 11, 23);
  const list = (events, limit) => getUpcomingOccurrences(events, now, today, limit).map(({ event, date }) => [event.id, `${date.getMonth() + 1}-${date.getDate()}`]);
  const hours = { startTime: '09:00', endTime: '17:00' };

  test('one that started on a former day comes first, with its own first day', () => {
    assert.deepEqual(list([
      { id: 'today', date: '2026-12-23', startTime: '15:00', endTime: '16:00' },
      { id: 'running', date: '2026-12-22', endDate: '2026-12-23', ...hours },
      { id: 'long', date: '2026-11-20', endDate: '2027-01-05', ...hours },
    ]), [['long', '11-20'], ['running', '12-22'], ['today', '12-23']]);
  });

  test('one that ended earlier today or on a former day is not listed, one that ends on a later day is', () => {
    assert.deepEqual(list([
      { id: 'ended-at-noon', date: '2026-12-22', endDate: '2026-12-23', startTime: '09:00', endTime: '12:00' },
      { id: 'ended-at-midnight', date: '2026-12-22', endDate: '2026-12-23', startTime: '20:00', endTime: '00:00' },
      { id: 'ended-yesterday', date: '2026-12-20', endDate: '2026-12-22', ...hours },
      // Started today, over tomorrow at ten: its end time is not one of today.
      { id: 'over-tomorrow', date: '2026-12-23', endDate: '2026-12-24', startTime: '08:00', endTime: '10:00' },
      { id: 'no-hours', date: '2026-12-22', endDate: '2026-12-23' },
    ]), [['no-hours', '12-22'], ['over-tomorrow', '12-23']]);
  });

  test('the running occurrence of a series is listed before the next ones', () => {
    const series = { id: 'series', date: '2026-12-01', endDate: '2026-12-02', ...hours, recurrence: { frequency: 'weekly', interval: 1 } };
    assert.deepEqual(list([series]), [['series', '12-22'], ['series', '12-29'], ['series', '1-5']]);
    assert.deepEqual(list([{ ...series, recurrence: { ...series.recurrence, endsOn: '2026-12-22' } }]), [['series', '12-22']], 'its last occurrence too');
  });

  test('a series longer than its interval lists each running occurrence once, its first one included', () => {
    const series = { id: 's', date: '2026-12-21', endDate: '2026-12-24', ...hours, recurrence: { frequency: 'daily', interval: 1 } };
    assert.deepEqual(list([series], 4), [['s', '12-21'], ['s', '12-22'], ['s', '12-23'], ['s', '12-24']]);
    assert.deepEqual(list([{ ...series, occurrenceWindow: { from: '2026-12-25' } }], 1), [['s', '12-22']], 'within the date filter');
  });

  test('an event of ten years is found without walking through its days', () => {
    const long = { id: 'decade', date: '2020-01-01', endDate: '2030-01-01', ...hours };
    const started = performance.now();
    assert.deepEqual(list(Array.from({ length: 20 }, () => long)), [['decade', '1-1'], ['decade', '1-1'], ['decade', '1-1']]);
    assert.ok(performance.now() - started < 2_000);
  });

  test('at most the asked number is listed', () => {
    const running = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, date: `2026-12-1${index}`, endDate: '2026-12-30', ...hours }));
    assert.deepEqual(list(running).map(([id]) => id), ['a', 'b', 'c']);
  });
});

test('event colours and assignee resolution', () => {
  // MAIR-905: one tone per category (Figma Calendrier/EventPill), on the mairie-* tokens.
  // MAIR-1121: no grey nor neutral event: meetings navy, « Autre » (and any unknown category) purple.
  assert.deepEqual(['meeting', 'activity', 'ceremony', 'other', 'unknown', undefined].map(getEventTone), ['secondary-strong', 'success', 'warning', 'purple', 'purple', 'purple']);
  assert.equal(getEventColor('meeting'), 'border border-transparent bg-[var(--mairie-secondary)] text-[var(--mairie-on-secondary)]');
  assert.equal(getEventColor('other'), 'border border-transparent bg-[var(--mairie-purple-surface)] text-[var(--mairie-purple-text)]');
  for (const category of ['meeting', 'activity', 'ceremony', 'other']) assert.doesNotMatch(getEventColor(category), /neutral|surface-raised|muted/);
  // MAIR-1122: a meeting follows the current user's answer; other categories never do.
  assert.equal(getEventColor('meeting', 'accepted'), getEventColor('meeting'));
  // MAIR-1380 (artifact `.ev.rsvp-*`): pending on the info surface with a dashed navy border, declined without
  // background, muted text and the border colour.
  assert.match(getEventColor('meeting', 'pending'), /border-dashed border-\[var\(--mairie-secondary\)\] bg-\[var\(--mairie-info-surface\)\] text-\[var\(--mairie-info-text\)\]/);
  assert.match(getEventColor('meeting', 'declined'), /^border border-\[var\(--mairie-border\)\] bg-transparent text-\[var\(--mairie-muted\)\]/);
  assert.doesNotMatch(getEventColor('meeting', 'declined'), /dashed/);
  for (const state of ['pending', 'declined']) assert.equal(getEventColor('ceremony', state), getEventColor('ceremony'));
  assert.equal(getEventColor('ceremony'), 'border border-transparent bg-[var(--mairie-warning-surface)] text-[var(--mairie-warning-text)]');
  assert.equal(getEventColor('unknown'), getEventColor('other'));
  assert.equal(getEventColor(), getEventColor('other'));
  const people = [{ id: 7, name: 'Alice' }, { id: 'user-3', name: 'Marie' }];
  assert.deepEqual(resolveAssignees(['7', 'user-3', 'missing'], people), people);
});

test('addDays crosses leap years and calendar boundaries without changing the source date', () => {
  const source = new Date(2024, 1, 28, 23, 30);
  const next = dates.addDays(source, 1);
  assert.deepEqual([next.getFullYear(), next.getMonth(), next.getDate(), next.getHours()], [2024, 1, 29, 0]);
  assert.equal(source.getDate(), 28); assert.equal(source.getHours(), 23);
  const previous = dates.addDays('2026-01-01', -1);
  assert.deepEqual([previous.getFullYear(), previous.getMonth(), previous.getDate()], [2025, 11, 31]);
});
test('addMonths anchors navigation on the first day across year and short-month boundaries', () => {
  const source = new Date(2024, 0, 31);
  const next = dates.addMonths(source, 1);
  assert.deepEqual([next.getFullYear(), next.getMonth(), next.getDate()], [2024, 1, 1]);
  assert.equal(source.getDate(), 31);
  const previous = dates.addMonths('2026-01-31', -13);
  assert.deepEqual([previous.getFullYear(), previous.getMonth(), previous.getDate()], [2024, 11, 1]);
});

test('MAIR-935: the search matches title and location, ignoring case and accents, and dims the others', () => {
  const council = { id: 1, title: 'Réunion du Conseil', date: '2026-09-16', location: 'Mairie' };
  const market = { id: 2, title: 'Marché', date: '2026-09-16', location: 'Place de l’Église' };
  assert.equal(matchesEventSearch(council, 'REUNION'), true);
  assert.equal(matchesEventSearch(market, 'eglise'), true);
  assert.equal(matchesEventSearch(market, 'conseil'), false);
  assert.equal(matchesEventSearch({ id: 3, title: 'Sans lieu', date: '2026-09-16' }, 'mairie'), false);
  const events = [council, market];
  assert.equal(applyEventSearch(events, '  '), events, 'C3: an empty query keeps every event');
  assert.deepEqual(applyEventSearch(events, 'conseil').map((event) => Boolean(event.searchDimmed)), [false, true]);
  assert.deepEqual(applyEventSearch(events, 'introuvable').map((event) => event.searchDimmed), [true, true], 'C2: no match dims everything');
  assert.equal(council.searchDimmed, undefined, 'the source events are not mutated');
});

const noFilter = { from: '', to: '', categories: [], service: '' };

test('MAIR-1180: type and service filters hide the other events; an event without service passes only without service filter', () => {
  const meeting = { id: 1, title: 'Conseil', date: '2026-09-16', category: 'meeting', service: 'direction' };
  const fair = { id: 2, title: 'Fête', date: '2026-09-17', category: 'activity', service: 'culture' };
  const loose = { id: 3, title: 'Sans service', date: '2026-09-18', category: 'meeting' };
  const untyped = { id: 4, title: 'Sans type', date: '2026-09-18' };
  const events = [meeting, fair, loose, untyped];
  assert.equal(filters.applyEventFilters(events, noFilter), events, 'no filter keeps the same list');
  const ids = (list) => list.map((event) => event.id);
  assert.deepEqual(ids(filters.applyEventFilters(events, { ...noFilter, categories: ['meeting'] })), [1, 3]);
  assert.deepEqual(ids(filters.applyEventFilters(events, { ...noFilter, categories: ['meeting', 'activity'] })), [1, 2, 3]);
  assert.deepEqual(ids(filters.applyEventFilters(events, { ...noFilter, categories: ['other'] })), [4], 'an event without category is « Autre »');
  assert.deepEqual(ids(filters.applyEventFilters(events, { ...noFilter, service: 'direction' })), [1]);
  assert.deepEqual(ids(filters.applyEventFilters(events, { ...noFilter, categories: ['activity'], service: 'direction' })), [], 'filters combine (AND)');
  assert.equal(filters.countActiveFilters({ from: '2026-09-01', to: '2026-09-30', categories: ['meeting', 'activity'], service: 'culture' }), 4);
  assert.equal(filters.countActiveFilters(noFilter), 0);
});

test('MAIR-1180: the date range keeps only the occurrences overlapping it, recurrences included', () => {
  const daily = { id: 1, title: 'Point', date: '2026-09-01', recurrence: { frequency: 'daily', interval: 1, endsOn: '2026-09-30' } };
  const multiDay = { id: 2, title: 'Salon', date: '2026-09-09', endDate: '2026-09-11' };
  const [windowedDaily, windowedMulti] = filters.applyEventFilters([daily, multiDay], { ...noFilter, from: '2026-09-10', to: '2026-09-12' });
  assert.deepEqual(windowedDaily.occurrenceWindow, { from: '2026-09-10', to: '2026-09-12' });
  assert.equal(daily.occurrenceWindow, undefined, 'the source events are not mutated');
  for (const [day, expected] of [['2026-09-09', false], ['2026-09-10', true], ['2026-09-12', true], ['2026-09-13', false]]) {
    assert.equal(eventOccursOnDate(windowedDaily, day), expected, `stats copy, ${day}`);
    assert.equal(calendarDate.eventOccursOnDate(windowedDaily, day), expected, `grid copy, ${day}`);
  }
  assert.equal(eventOccursOnDate(windowedMulti, '2026-09-09'), true, 'an occurrence overlapping the range is shown whole');
  const [fromOnly] = filters.applyEventFilters([daily], { ...noFilter, from: '2026-09-29' });
  assert.equal(eventOccursOnDate(fromOnly, '2026-09-28'), false);
  assert.equal(eventOccursOnDate(fromOnly, '2026-09-30'), true);
  const [toOnly] = filters.applyEventFilters([daily], { ...noFilter, to: '2026-09-02' });
  assert.equal(countOccurrencesBetween([toOnly], new Date(2026, 8, 1), new Date(2026, 8, 30)), 2);
  assert.equal(countOccurrencesBetween([daily], new Date(2026, 8, 1), new Date(2026, 8, 30)), 30);
});

test('MAIR-1180: filters round-trip through the URL; unknown values and a reversed range are corrected', () => {
  const categories = [{ value: 'meeting' }, { value: 'activity' }];
  const services = [{ value: 'direction' }];
  const read = filters.readCalendarFilters({ from: '2026-09-30', to: '2026-09-01', type: 'activity,meeting,activity,ghost', service: 'nowhere' }, categories, services);
  assert.deepEqual(read, { from: '2026-09-01', to: '2026-09-30', categories: ['activity', 'meeting'], service: '' });
  assert.deepEqual(filters.calendarFiltersToUrl(read), { from: '2026-09-01', to: '2026-09-30', type: 'activity,meeting', service: '' });
  assert.deepEqual(filters.readCalendarFilters({ type: 'meeting', service: 'direction' }), { from: '', to: '', categories: ['meeting'], service: 'direction' },
    'before the lists load, the URL values are kept');
  const { type, service } = filters.calendarFilterUrlSchema;
  assert.equal(type.accept('meeting,activity'), true);
  assert.equal(type.accept('meeting;drop'), false);
  assert.equal(service.accept('<script>'), false);
});

test('MAIR-1180: a date range outside the displayed period moves the view to it', () => {
  assert.equal(filters.filterRangeOutsidePeriod({ ...noFilter, from: '2026-12-01', to: '2026-12-10' }, '2026-08-31', '2026-10-04'), '2026-12-01');
  assert.equal(filters.filterRangeOutsidePeriod({ ...noFilter, to: '2026-01-10' }, '2026-08-31', '2026-10-04'), '2026-01-10');
  assert.equal(filters.filterRangeOutsidePeriod({ ...noFilter, from: '2026-09-20', to: '2026-12-01' }, '2026-08-31', '2026-10-04'), null, 'an overlapping range stays');
  assert.equal(filters.filterRangeOutsidePeriod(noFilter, '2026-08-31', '2026-10-04'), null);
});

test('MAIR-1180: a multi-day recurrence still covers a day after the range end, and counts as one occurrence of a period it overlaps', () => {
  // Three-day occurrences starting every day: the one of the 12th covers the 13th and 14th.
  const daily = { id: 1, title: 'Garde', date: '2026-09-01', endDate: '2026-09-03', recurrence: { frequency: 'daily', interval: 1, endsOn: '2026-09-30' } };
  const [windowed] = filters.applyEventFilters([daily], { ...noFilter, from: '2026-09-10', to: '2026-09-12' });
  assert.equal(eventOccursOnDate(windowed, '2026-09-13'), true, 'stats copy keeps scanning past a start outside the range');
  assert.equal(calendarDate.eventOccursOnDate(windowed, '2026-09-13'), true, 'grid copy keeps scanning past a start outside the range');
  assert.equal(eventOccursOnDate(windowed, '2026-09-15'), false);
  const salon = { id: 2, title: 'Salon', date: '2026-09-09', endDate: '2026-09-11' };
  assert.equal(countOccurrencesBetween([salon], new Date(2026, 8, 10), new Date(2026, 8, 10)), 1, 'an occurrence started before the period counts');
  assert.equal(countOccurrencesBetween([salon], new Date(2026, 8, 9), new Date(2026, 8, 11)), 1, 'counted once over its days');
});
