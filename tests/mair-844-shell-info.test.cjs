const assert = require('node:assert/strict');
const { test } = require('node:test');
const { requireSrc } = require('./support/messages/load-ts.cjs');

const { totalUnread } = requireSrc('components/MessagesPage/components/MessagesWorkspace/components/MessagingShell/navigation-items.ts');
const { frameSidebarItems } = requireSrc('components/AppFrame/AppFrame.tsx');

test('MAIR-844 « Messagerie » carries the unread total of the conversations as its counter', () => {
  assert.equal(totalUnread([{ unreadCount: 2 }, { unreadCount: 3 }, {}, { unreadCount: -1 }, { unreadCount: 1.5 }]), 5);
  const ids = frameSidebarItems(0).map((item) => item.id);
  assert.deepEqual(ids, ['dashboard', 'projects', 'calendar', 'messages', 'training', 'admin', 'settings']);
  assert.equal(frameSidebarItems(0).find((item) => item.id === 'messages').count, undefined);
  assert.equal(frameSidebarItems(4).find((item) => item.id === 'messages').count, 4);
  assert.equal(frameSidebarItems(120).find((item) => item.id === 'messages').count, 120);
  assert.equal(frameSidebarItems(4).filter((item) => item.count || item.badge).length, 1);
});

test('MAIR-1156 the navigation counter is the lib count (its Counter shows « 9+ »), the administration stays role-gated and there is no Workflows', () => {
  assert.equal(frameSidebarItems(-3).find((item) => item.id === 'messages').count, undefined);
  assert.equal(frameSidebarItems(Number.NaN).find((item) => item.id === 'messages').count, undefined);
  const items = frameSidebarItems(12);
  assert.equal(items.find((item) => item.id === 'messages').count, 12);
  assert.equal(items.find((item) => item.id === 'admin').adminOnly, true);
  assert.equal(items.some((item) => /workflow/i.test(item.id + item.label)), false);
});
