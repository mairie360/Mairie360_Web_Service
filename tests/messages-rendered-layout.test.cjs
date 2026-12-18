const assert = require('node:assert/strict');
const { test } = require('node:test');
const { messagesDom } = require('./support/messages/messages-dom.cjs');

test('MAIR-838 actual messaging shell keeps the lib typography and fills the main area through mainLayout', async (t) => {
  const dom = await messagesDom(t);
  assert.equal(dom.document.querySelector('.messages-app-root'), null, 'No local frame class');
  assert.notEqual(dom.style(dom.document.documentElement).fontSize, '17px', 'No local root font size');
  assert.notEqual(dom.style(dom.document.body).fontFamily, 'system-ui, sans-serif', 'No local body font family');
  const main = dom.document.querySelector('main');
  assert.equal(main.getAttribute('data-layout'), 'fill');
  assert.ok(main.querySelector('.messages-main-inner'));
});

test('MAIR-838 the lib fill layout bounds the main area (flex, no overflow, 20px / 24px padding)', () => {
  const postcss = require('postcss');
  const { readFileSync } = require('node:fs');
  const lib = postcss.parse(readFileSync(require.resolve('@mairie360/lib-components/styles.css'), 'utf8'));
  const declarations = {};
  lib.walkRules('.app-shell-main-area[data-layout="fill"]', (rule) => {
    if (rule.parent.type === 'atrule') return;
    rule.walkDecls((decl) => { declarations[decl.prop] = decl.value; });
  });
  assert.deepEqual(
    { display: declarations.display, overflow: declarations.overflow, minHeight: declarations['min-height'], padding: declarations.padding },
    { display: 'flex', overflow: 'hidden', minHeight: '0', padding: '20px 24px' },
  );
});

test('actual messaging desktop navigation lists the active modules without local overrides', async (t) => {
  const dom = await messagesDom(t), navigation = dom.document.querySelector('aside[aria-label="Navigation principale"]');
  assert.ok(navigation);
  assert.equal(dom.style(navigation).position, 'static', 'No local position override');
  // jsdom 31 serialises the initial box-shadow as « currentcolor none ».
  assert.match(dom.style(navigation).boxShadow, /^(|(currentcolor )?none)$/, 'No local shadow override');
  const buttons = [...navigation.querySelectorAll('nav button')];
  assert.deepEqual(buttons.map((button) => button.querySelector('.app-navigation-label').textContent), ['Tableau de bord', 'Projets', 'Calendrier', 'Messagerie', 'E-learning', 'Administration', 'Paramètres']);
  // MAIR-844 / MAIR-1156: « Messagerie » is the active entry and carries the unread total of the fixtures in the lib Counter.
  const active = navigation.querySelector('nav button[aria-current="page"]');
  assert.match(active.getAttribute('aria-label'), /^Messagerie (\d|9\+) à traiter$/);
  assert.ok(active.querySelector('.app-navigation-badge'), 'the lib Counter is rendered');
});

test('actual published messaging drawer opens and closes through its commands', async (t) => {
  const dom = await messagesDom(t); await dom.click(dom.button('Ouvrir la navigation'));
  assert.ok(dom.document.querySelector('[role="dialog"][aria-label="Navigation mobile"]'));
  await dom.click(dom.button('Fermer la navigation'));
  assert.equal(dom.document.querySelector('[role="dialog"][aria-label="Navigation mobile"]'), null);
});

test('actual messaging card fills its prepared space without clipping its outer shadow', async (t) => {
  const dom = await messagesDom(t);
  const inner = dom.document.querySelector('.messages-main-inner');
  assert.equal(dom.style(inner).width, '100%'); assert.equal(dom.style(inner).maxWidth, 'none');
  for (const selector of ['.messages-module-frame', '.messages-module-stack']) {
    const element = dom.document.querySelector(selector);
    assert.equal(Number.parseFloat(dom.style(element).minHeight), 0); assert.equal(dom.style(element).flexGrow, '1');
    // JSDOM omits the initial shorthand on the frame; any explicit clipping still fails.
    assert.equal(dom.style(element).overflow || 'visible', 'visible');
  }
  const module = dom.document.querySelector('.messages-module');
  assert.equal(dom.style(module).height, '100%'); assert.equal(Number.parseFloat(dom.style(module).minHeight), 0);
  assert.equal(dom.style(module).gridTemplateRows.replace(/\s+/g, '').replaceAll('(0px,', '(0,'), 'minmax(0,1fr)');
  // MAIR-1381 (artifact `.msg-module`): the shared light shadow of the lib, no deeper local one.
  const postcss = require('postcss');
  const { readFileSync } = require('node:fs');
  const declared = [];
  postcss.parse(readFileSync(require.resolve('../src/modules/messages/messages.css'), 'utf8'))
    .walkDecls('box-shadow', (decl) => declared.push([decl.parent.selector, decl.value]));
  assert.deepEqual(declared, [['.messages-module-frame > .messages-module', 'var(--mairie-shadow)']]);
});

test('actual pane switch changes list state while independent scroll regions and controls retain styles', async (t) => {
  const dom = await messagesDom(t);
  for (const name of ['Conversations', 'Messages de la conversation']) {
    const region = dom.document.querySelector(`[role="region"][aria-label="${name}"]`); assert.ok(region);
    assert.equal(region.tabIndex, 0); assert.equal(Number.parseFloat(dom.style(region).minHeight), 0);
    assert.equal(dom.style(region).overscrollBehavior, 'contain');
    if (name === 'Messages de la conversation') {
      assert.equal(dom.style(region).overflowX, 'hidden'); assert.equal(dom.style(region).overflowY, 'auto');
      assert.equal(dom.style(region).overflowWrap, 'anywhere');
    }
  }
  const controls = [...dom.document.querySelectorAll('.messages-module > div:nth-child(2) > :not(.flex-1)')];
  assert.ok(controls.length); for (const control of controls) assert.equal(dom.style(control).flexShrink, '0');
  // MAIR-1479: the list is first on a narrow screen.
  const button = dom.button('Retour à la conversation'); assert.equal(button.getAttribute('aria-pressed'), 'true'); assert.ok(dom.document.querySelector('.messages-list-open'));
  await dom.click(button); assert.equal(button.getAttribute('aria-pressed'), 'false'); assert.equal(dom.document.querySelector('.messages-list-open'), null);
  await dom.click(dom.button('Voir les conversations')); assert.ok(dom.document.querySelector('.messages-list-open'));
  assert.ok(dom.upstream.requests.every((request) => request.method === 'GET'), 'Presentation actions do not write or automatically acknowledge messages');
  // CSS media policies and native compiled panes remain separate from JSDOM.
});

test('MAIR-847 / MAIR-1381 actual unavailable bootstrap is a centred lib Card with an explicit retry', async (t) => {
  const dom = await messagesDom(t, { unavailable: true });
  const card = dom.document.querySelector('[data-m360-component~="Card"][aria-labelledby="messages-bootstrap-title"]');
  assert.ok(card, 'the state is a lib Card');
  // MAIR-1381 (artifact « error »): no red banner; MAIR-1479: the BFF's own message is not shown.
  assert.equal(card.querySelector('[data-m360-component~="ErrorAlert"]'), null);
  const error = card.querySelector('[role="alert"]');
  assert.ok(error); assert.ok(!card.textContent.includes('Lecture initiale refusée'));
  assert.equal(card.querySelector('h1').textContent, 'Messagerie indisponible');
  assert.equal(error.textContent, 'Les conversations n’ont pas pu être chargées. Réessayez dans un instant.');
  assert.doesNotMatch(card.outerHTML, /bg-white|bg-gray-|messages-error/);
  assert.ok(dom.button('Réessayer'));
  assert.equal(dom.document.querySelector('.messages-module'), null);
  assert.ok(dom.upstream.requests.every((request) => request.method === 'GET'));
  assert.ok(dom.fixtureExceptions.includes('Existing bootstrap503 fixture absent from published response statuses'));
});
