const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./support/load-ts.cjs');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');
const { getActiveFrontHrefs } = require('../src/lib/navigation.ts');
const { SECTIONS } = require('../src/lib/sections.ts');

// MAIR-1235: every section is a route of the single front. The URLs of the former fronts, valid or not, no longer
// decide any destination of the shell, and an archived front is never offered.
test('MAIR-1235 the shared shell offers every section by its route, whatever the former front URLs say', () => {
  global.window = {};
  try {
    const unsafe = ['javascript:alert(1)', 'https://name:secret@front.example.test/'];
    const configured = Object.fromEntries(SECTIONS.map((section, index) => [
      section.urlKey,
      index % 3 === 2 ? unsafe[index % 2] : `https://${section.id}.example.test/`,
    ]));
    setBrowserFrontUrls({ ...configured, SETTINGS_FRONT_URL: 'https://settings.example.test/', EMAIL_FRONT_URL: 'https://archived.example.test/' });

    const expected = Object.fromEntries(SECTIONS.map((section) => [section.id, section.route]));
    const hrefs = getActiveFrontHrefs();
    assert.deepEqual(hrefs, { ...expected, profile: expected.settings });
    assert.equal(hrefs.dashboard, '/');
    assert.equal(Object.values(hrefs).includes('https://archived.example.test/'), false, 'an archived front is never offered');
  } finally {
    setBrowserFrontUrls({});
    delete global.window;
  }
});
