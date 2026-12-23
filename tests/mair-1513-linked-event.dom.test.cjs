const assert = require('node:assert/strict');
const { test } = require('node:test');
const { calendarDom } = require('./support/calendar/calendar-dom.cjs');
const { apiError, bootstrap, calendarEvent } = require('./support/calendar/calendar-fixtures.cjs');

// MAIR-1513: the link of a notification, `/calendrier?date=…&event=<id>`, on the mounted page. The clock of the DOM
// harness is 2026-10-09.

const GONE = 'Cet événement n’existe plus ou ne vous est plus accessible.';
const liveRegion = (dom, role) => dom.document.querySelector(`[data-m360-component="ToastProvider"][role="${role}"]`);
const toasts = (dom) => dom.document.querySelector('section[aria-label="Notifications du calendrier"]')?.textContent ?? '';
const detailReads = (dom) => dom.front.calendarBff.calls('/calendar/events/{id}', 'GET').length;
const address = (dom) => `${dom.window.location.pathname}${dom.window.location.search}`;

for (const strict of [false, true]) {
  test(`a deleted event is told in a visible toast, announced, and its link is cleared${strict ? ' (StrictMode)' : ''}`, async (t) => {
    const dom = await calendarDom(t, {
      strict, search: '?date=2026-10-14&event=42',
      setup: (front) => {
        front.calendarRead({ body: bootstrap({ events: [] }) });
        front.calendarBff.on('get', '/calendar/events/{id}', { status: 404, body: apiError('NOT_FOUND', 'Unknown event.'), outOfContract: true });
      },
    });
    await dom.waitFor(() => toasts(dom).includes(GONE));
    assert.equal(liveRegion(dom, 'status').textContent, GONE, 'announced by the live region mounted with the page');
    assert.equal(liveRegion(dom, 'alert').textContent, '');
    assert.doesNotMatch(dom.document.body.textContent, /Unknown event/);
    assert.equal(dom.document.querySelector('[role="dialog"]'), null);
    assert.equal(address(dom), '/calendrier?date=2026-10-14');
    assert.equal(detailReads(dom), 1);
  });
}

test('a moved event opens on its real date, which replaces the one of the link in the address', async (t) => {
  const moved = calendarEvent(42, { title: 'Conseil déplacé', date: '18-12-2026' });
  const dom = await calendarDom(t, {
    search: '?date=2026-10-14&event=42',
    setup: (front) => {
      front.calendarRead(({ url }) => ({ body: bootstrap({ events: url.searchParams.get('to') >= '2026-12-18' && url.searchParams.get('from') <= '2026-12-18' ? [moved] : [] }) }));
      front.calendarBff.on('get', '/calendar/events/{id}', { body: moved });
    },
  });
  const entries = dom.window.history.length;
  await dom.waitFor(() => dom.document.querySelector('[role="dialog"]')?.textContent.includes('Conseil déplacé')
    && dom.document.getElementById('calendar-period-title')?.textContent.includes('Décembre 2026'));
  assert.match(dom.document.querySelector('[role="dialog"]').textContent, /18 décembre 2026/);
  assert.equal(address(dom), '/calendrier?date=2026-12-18');
  assert.equal(dom.window.history.length, entries, 'no history entry that would bring the dead link back');
  assert.equal(detailReads(dom), 1);
  assert.equal(toasts(dom), '');
});

test('another failure is announced as an error, without « n’existe plus »', async (t) => {
  const dom = await calendarDom(t, {
    search: '?date=2026-10-14&event=42',
    setup: (front) => {
      front.calendarRead({ body: bootstrap({ events: [] }) });
      front.calendarBff.on('get', '/calendar/events/{id}', { status: 503, body: apiError('SERVICE_UNAVAILABLE', 'Calendrier indisponible'), outOfContract: true });
    },
  });
  await dom.waitFor(() => toasts(dom).includes('Calendrier indisponible'));
  assert.equal(liveRegion(dom, 'alert').textContent, 'Calendrier indisponible');
  assert.doesNotMatch(dom.document.body.textContent, /n’existe plus/);
  assert.equal(address(dom), '/calendrier?date=2026-10-14');
});
