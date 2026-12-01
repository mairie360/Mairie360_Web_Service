'use strict';
// MAIR-1235: every section of the single front is a route of one origin. A link or a script opening another section
// goes through the client router, so the shared shell stays in place; anything else is left to the browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
require('./support/load-ts.cjs');

const router = { pushes: [], push(href) { this.pushes.push(href); } };
const previousLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'next/navigation') return { useRouter: () => router };
  // The hook is called as a plain function here: no component, so no memoisation either.
  if (request === 'react') return { useCallback: (callback) => callback };
  return previousLoad.call(this, request, ...rest);
};
const { isSectionPath, sectionLinkRoute, sectionRoute, useSectionNavigation } = require('../src/lib/section-navigation.ts');
Module._load = previousLoad;

const PAGE = 'https://mairie.example/projets?project=4';

test('a section path is the dashboard or a route of a section, not a proxied BFF path', () => {
  for (const path of ['/', '/projets', '/projets/12', '/calendrier', '/messagerie', '/e-learning/lecture', '/parametres', '/administration']) {
    assert.equal(isSectionPath(path), true, path);
  }
  for (const path of ['/projects', '/messages/attachments/3', '/api/auth/role', '/projetsx', '/favicon.ico']) {
    assert.equal(isSectionPath(path), false, path);
  }
});

test('MAIR-1235 a destination of this origin in a section becomes its client route', () => {
  assert.equal(sectionRoute('/calendrier?date=2026-12-01#evenement-3', PAGE), '/calendrier?date=2026-12-01#evenement-3');
  assert.equal(sectionRoute('https://mairie.example/messagerie?conversation=5', PAGE), '/messagerie?conversation=5');
  assert.equal(sectionRoute('?project=7', PAGE), '/projets?project=7');
  assert.equal(sectionRoute('/projets#taches', PAGE), '/projets#taches', 'another query of the same section is a navigation');
});

test('another origin, a non-section path, an anchor of the page or no usable value is left to the browser', () => {
  assert.equal(sectionRoute('https://login.example/', PAGE), null);
  assert.equal(sectionRoute('/messages/attachments/3', PAGE), null);
  assert.equal(sectionRoute('#contenu', PAGE), null);
  assert.equal(sectionRoute('#', PAGE), null, 'a bare fragment is an anchor of the page too');
  assert.equal(sectionRoute('', PAGE), null);
  assert.equal(sectionRoute(undefined, PAGE), null);
  assert.equal(sectionRoute('/projets', 'not a url'), null);
  assert.equal(sectionRoute('http://[::1', PAGE), null);
});

const link = (attributes) => ({ getAttribute: (name) => attributes[name] ?? null, hasAttribute: (name) => name in attributes });
const click = (anchor, extra = {}) => ({
  button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false,
  target: { closest: (selector) => (selector === 'a[href]' ? anchor : null) }, ...extra,
});

test('a plain click on a link to a section is opened by the router', () => {
  assert.equal(sectionLinkRoute(click(link({ href: '/calendrier' })), PAGE), '/calendrier');
  assert.equal(sectionLinkRoute(click(link({ href: '/calendrier', target: '_self' })), PAGE), '/calendrier');
});

test('a click the browser or a component must handle is left alone', () => {
  const anchor = link({ href: '/calendrier' });
  for (const extra of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    assert.equal(sectionLinkRoute(click(anchor, extra), PAGE), null, JSON.stringify(extra));
  }
  assert.equal(sectionLinkRoute(click(link({ href: '/calendrier', target: '_blank' })), PAGE), null);
  assert.equal(sectionLinkRoute(click(link({ href: '/calendrier', download: '' })), PAGE), null);
  assert.equal(sectionLinkRoute(click(link({ href: '#' })), PAGE), null, 'a bare fragment link stays with the browser');
  assert.equal(sectionLinkRoute(click(null), PAGE), null, 'a click outside any link');
  assert.equal(sectionLinkRoute({ ...click(anchor), target: null }, PAGE), null, 'no target element');
  assert.equal(sectionLinkRoute({ ...click(anchor), target: {} }, PAGE), null, 'a target that is not an element');
});

test('MAIR-1235 a script opens a section through the router and anything else as a full page', () => {
  const assigned = [];
  const previousWindow = global.window;
  global.window = { location: { href: PAGE, assign: (href) => assigned.push(href) } };
  try {
    const open = useSectionNavigation();
    open('/parametres');
    open('https://mairie.example/?source=dashboard');
    open('https://login.example/');
    open(undefined);
    open('');
    assert.deepEqual(router.pushes, ['/parametres', '/?source=dashboard']);
    assert.deepEqual(assigned, ['https://login.example/']);
  } finally {
    global.window = previousWindow;
  }
});
