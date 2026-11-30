const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./support/load-ts.cjs');
const { setBrowserFrontUrls } = require('../src/lib/front-urls.ts');
const { getActiveFrontHrefs } = require('../src/lib/navigation.ts');
const { SECTIONS } = require('../src/lib/sections.ts');

// The destinations do not depend on which sections are mounted yet: a mounted section is its route, any other one
// the valid, configured URL of its former front.
test('shared shell includes only valid, configured active front destinations', () => {
  global.window = {};
  try {
    const unsafe = ['javascript:alert(1)', 'https://name:secret@front.example.test/'];
    const configured = Object.fromEntries(SECTIONS.map((section, index) => [
      section.urlKey,
      index % 3 === 2 ? unsafe[index % 2] : `https://${section.id}.example.test/`,
    ]));
    setBrowserFrontUrls({ ...configured, SETTINGS_FRONT_URL: 'https://settings.example.test/', EMAIL_FRONT_URL: 'https://archived.example.test/' });

    const expected = Object.fromEntries(SECTIONS.map((section, index) => [
      section.id,
      section.mounted ? section.route : section.id === 'settings' ? 'https://settings.example.test/' : index % 3 === 2 ? undefined : `https://${section.id}.example.test/`,
    ]));
    const hrefs = getActiveFrontHrefs();
    assert.deepEqual(hrefs, { ...expected, profile: expected.settings });
    assert.equal(hrefs.dashboard, '/');
    assert.equal(Object.values(hrefs).includes('https://archived.example.test/'), false, 'an archived front is never offered');
  } finally {
    setBrowserFrontUrls({});
    delete global.window;
  }
});
