import React from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

import CalendarPage from '@/modules/calendar/components/CalendarPage';
import MessagesPage from '@/modules/messages/components/MessagesPage';

// MAIR-1471: the server renders the messaging and the calendar with its own clock. A browser on another day (a page
// rendered around midnight, the RGAA engine's fixed date) or at another hour got other « Aujourd'hui » / « Hier » labels
// or other next events: React threw the server HTML away (minified error #418).

type Hydrated = { serverHtml: string; container: HTMLElement; recoverable: ReturnType<typeof vi.fn> };
let root: Root | undefined;

async function hydrate(element: React.ReactElement, serverTime: string, browserTime: string): Promise<Hydrated> {
  vi.setSystemTime(new Date(serverTime));
  const container = document.createElement('div');
  container.innerHTML = renderToString(element);
  document.body.appendChild(container);
  const serverHtml = container.innerHTML;
  vi.setSystemTime(new Date(browserTime));
  const recoverable = vi.fn();
  await act(async () => { root = hydrateRoot(container, element, { onRecoverableError: recoverable }); });
  return { serverHtml, container, recoverable };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // The section reads again once mounted: these reads stay pending, the page shows what the server confirmed.
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  vi.stubGlobal('WebSocket', class { addEventListener() {} removeEventListener() {} close() {} });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MAIR-1471 messaging hydration', () => {
  const agent = { id: 'user-2', name: 'Agent Mairie', email: 'agent@mairie.test', role: 'Responsable', service: 'Voirie' };
  const sophie = { id: 'user-7', name: 'Sophie Leroy', email: 'sophie@mairie.test', department: 'Voirie', initials: 'SL', presence: 'online' };
  const message = (id: number, sentAt: string) => ({
    id: `message-${id}`, conversationId: 'conversation-4', content: `Message ${id}`, sentAt, authorId: sophie.id, authorName: sophie.name,
    direction: 'incoming', kind: 'user', deleted: false, mentionsEveryone: false, groupMentions: [], links: [], reactions: [],
  });
  const conversation = (id: number, name: string, lastMessageAt: string) => (
    { id: `conversation-${id}`, name, kind: 'group', initials: 'EC', unreadCount: 0, lastMessage: 'Bonjour', lastMessageAt });
  const initial = {
    status: 'confirmed', requested: '',
    data: {
      currentUser: agent, contacts: [sophie], activeConversationId: 'conversation-4',
      conversations: [conversation(4, 'Équipe communication', '2026-12-15T10:00:00Z'), conversation(5, 'Voirie', '2026-12-14T10:00:00Z')],
      messages: [message(1, '2026-12-14T10:00:00Z'), message(2, '2026-12-15T10:00:00Z')],
    },
  } as unknown as React.ComponentProps<typeof MessagesPage>['initial'];

  it.each([
    ['the day after', '2026-12-15T22:59:00Z', '2026-12-16T09:00:00Z'],
    ['45 days later', '2026-12-15T12:00:00Z', '2027-01-29T12:00:00Z'],
  ])('keeps the server HTML in a browser %s', async (_, serverTime, browserTime) => {
    const { serverHtml, recoverable } = await hydrate(<MessagesPage initial={initial} />, serverTime, browserTime);
    expect(serverHtml).toContain('Message 2');
    expect(serverHtml).toMatch(/15 déc\. 2026/);
    expect(serverHtml).not.toMatch(/Aujourd’hui|Hier/);
    expect(recoverable).not.toHaveBeenCalled();
  });

  it('names the days from the browser clock once hydrated', async () => {
    const { container } = await hydrate(<MessagesPage initial={initial} />, '2026-12-14T12:00:00Z', '2026-12-15T12:00:00Z');
    expect(container).toHaveTextContent('Aujourd’hui');
    expect(container).toHaveTextContent('Hier');
    expect(container).not.toHaveTextContent('déc. 2026');
  });
});

describe('MAIR-1471 calendar hydration', () => {
  const admin = { id: 'user-1', name: 'Admin Mairie', email: 'admin@mairie.test', role: 'Admin' };
  const event = (id: number, date: string, startTime: string, endTime: string) => ({
    id, title: `Événement ${id}`, date, category: 'meeting', service: 'direction', startTime, endTime, location: 'Mairie', description: '',
    assigneeIds: [admin.id], assignees: [admin], approvalStatus: 'approved', createdById: admin.id,
  });
  const initial = {
    status: 'confirmed', query: { view: 'month', date: '2026-12-15', linkedDate: false, eventId: null },
    data: {
      events: [event(1, '2026-12-15', '09:00', '10:00'), event(2, '2026-12-16', '09:00', '10:00'), event(3, '2026-12-17', '09:00', '10:00'), event(4, '2026-12-18', '09:00', '10:00')],
      users: { [admin.id]: admin }, assignees: [admin], categories: [{ label: 'Réunion', value: 'meeting' }], services: [{ label: 'Direction', value: 'direction' }],
      currentUser: { ...admin, groupIds: [] }, assigneeScope: 'all',
    },
  } as unknown as React.ComponentProps<typeof CalendarPage>['initial'];

  it.each([
    ['later the same day, an event having ended meanwhile', '2026-12-15T08:00:00Z', '2026-12-15T15:00:00Z'],
    ['the day after', '2026-12-15T22:59:00Z', '2026-12-16T07:00:00Z'],
    ['45 days later', '2026-12-15T12:00:00Z', '2027-01-29T12:00:00Z'],
  ])('keeps the server HTML in a browser %s', async (_, serverTime, browserTime) => {
    const { serverHtml, recoverable } = await hydrate(<CalendarPage initial={initial} />, serverTime, browserTime);
    expect(serverHtml).toContain('Événement 2');
    expect(serverHtml).not.toMatch(/calendar-upcoming-item/);
    expect(recoverable).not.toHaveBeenCalled();
  });

  it('lists the next events from the browser clock once hydrated', async () => {
    const { container } = await hydrate(<CalendarPage initial={initial} />, '2026-12-15T08:00:00Z', '2026-12-15T15:00:00Z');
    const upcoming = [...container.querySelectorAll('.calendar-upcoming-item')].map((item) => item.textContent);
    expect(upcoming).toHaveLength(3);
    expect(upcoming[0]).toMatch(/Événement 2.*Demain/);
    expect(upcoming[2]).toMatch(/Événement 4.*Ven\. 18 déc\./);
  });

  it('keeps the server HTML when the server could not read the calendar', async () => {
    const unavailable = { status: 'unavailable', message: 'Lecture impossible' } as React.ComponentProps<typeof CalendarPage>['initial'];
    const { recoverable } = await hydrate(<CalendarPage initial={unavailable} />, '2026-12-31T12:00:00Z', '2027-01-29T12:00:00Z');
    expect(recoverable).not.toHaveBeenCalled();
  });
});
