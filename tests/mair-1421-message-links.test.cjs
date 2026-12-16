const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { requireSrc } = require('./support/messages/load-ts.cjs');
const { installReactRuntime, mount } = require('./support/messages/server-view.cjs');

// MAIR-1421 (ATP acceptance on dev): the `#` references of the messages open their page in this front (F52), and a
// chosen `#` reference closes the suggestions so that Entrée sends the message.
globalThis.window ??= {};
installReactRuntime();
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const tags = requireSrc('components/MessagesPage/components/MessagesWorkspace/components/Messaging/use-tag-suggestions.ts');
const { toLinkReference } = requireSrc('lib/messaging-state.ts');
const { presentMessageAuthors } = requireSrc('lib/message-authors.tsx');
const { businessReferenceHref } = requireSrc('lib/business-links.ts');

let view;
afterEach(() => { view?.unmount(); view = undefined; });

const decode = (html) => html.replace(/&amp;/g, '&');
const render = (message) => decode(renderToStaticMarkup(React.createElement('div', null, presentMessageAuthors([{
  id: 'message-1', conversationId: 'conversation-4', authorId: 'user-3', authorName: 'Sophie Leroy', ...message,
}], 'user-2', [], [])[0].content)));

test('MAIR-1421 F52 a `#` project of a message is a link to the project in this front, even without a page from the BFF', () => {
  const html = render({ content: 'Voir #Médiathèque', links: [{ id: 'project-12', kind: 'project', title: 'Médiathèque' }] });
  assert.match(html, /<a[^>]*href="\/projets\?project=12"[^>]*>#Médiathèque<\/a>/);
  assert.doesNotMatch(html, /<strong[^>]*>#Médiathèque/, 'no longer plain emphasised text');
});

test('MAIR-1421 F52 a `#` task or event with the page of a retired front opens it on the route of this front', () => {
  const html = render({
    content: 'Voir #Devis et #Conseil',
    links: [
      { id: 'task-5', kind: 'task', title: 'Devis', url: 'https://project.dev.mairie360-eip.fr/?project=12&task=5' },
      { id: 'event-7', kind: 'event', title: 'Conseil', url: 'https://calendar.dev.mairie360-eip.fr/?date=2026-06-02&event=7' },
    ],
  });
  assert.match(html, /<a[^>]*href="\/projets\?project=12&task=5"[^>]*>#Devis<\/a>/);
  assert.match(html, /<a[^>]*href="\/calendrier\?date=2026-06-02&event=7"[^>]*>#Conseil<\/a>/);
});

test('MAIR-1421 F52 the page of a reference: section route of this front, the URL itself otherwise', () => {
  assert.equal(businessReferenceHref({ id: 'project-12', kind: 'project' }), '/projets?project=12');
  assert.equal(businessReferenceHref({ id: 'task-5', kind: 'task', href: 'https://p.test/projets/?project=12&task=5' }), '/projets?project=12&task=5');
  assert.equal(businessReferenceHref({ id: 'event-7', kind: 'event', url: '/calendrier?date=2026-06-02&event=7' }), '/calendrier?date=2026-06-02&event=7');
  // A task or an event without its page cannot be opened: the projects section needs its project, the calendar its day.
  assert.equal(businessReferenceHref({ id: 'task-5', kind: 'task' }), undefined);
  assert.equal(businessReferenceHref({ id: 'event-7', kind: 'event' }), undefined);
  assert.equal(businessReferenceHref({ id: 'project:42', kind: 'project' }), undefined);
  assert.equal(businessReferenceHref({ id: 'task-5', kind: 'task', href: 'https://other.test/page' }), 'https://other.test/page');
  assert.equal(businessReferenceHref({ id: 'task-5', kind: 'task', href: 'http://[bad' }), 'http://[bad');
  // The `#` suggestions of the composer (and the context of a message written from a project) carry it too.
  assert.deepEqual(toLinkReference({ id: 'project-12', kind: 'project', title: 'Médiathèque' }), { id: 'project-12', kind: 'project', title: 'Médiathèque', href: '/projets?project=12' });
});

test('MAIR-1421 after choosing a `#` reference the suggestions close and Entrée sends the message', async () => {
  const asked = [];
  const sources = {
    links: async (query) => { asked.push(query); return [{ id: 'project-12', title: 'Conseil municipal', kind: 'project' }]; },
  };
  let state; let setValue;
  const Probe = () => {
    const [value, update] = React.useState('');
    setValue = update;
    state = tags.useTagSuggestions(value, { mentions: [], references: [] }, sources);
    return React.createElement('p', null, String(state.open));
  };
  view = mount(React.createElement(Probe));
  await view.act(() => setValue('Voir #con'));
  await view.waitFor(() => state.open);
  const chosen = tags.insertTag('Voir #con', state.match, tags.tagLabel(state.activeOption));
  assert.equal(chosen, 'Voir #Conseil municipal ');
  await view.act(() => setValue(chosen));
  await view.settle();
  await new Promise((resolve) => setTimeout(resolve, tags.TAG_SUGGESTION_DEBOUNCE_MS + 50));
  await view.settle();
  assert.equal(state.match, null, 'the chosen title is a frozen tag');
  assert.equal(state.open, false, 'the list is closed: Entrée is no longer taken by the suggestions');
  assert.deepEqual(asked, ['con'], 'no request for the chosen title');
  // A title still being typed (with a space) keeps its suggestions.
  await view.act(() => setValue('Voir #Conseil '));
  assert.equal(state.match?.query, 'Conseil');
});
