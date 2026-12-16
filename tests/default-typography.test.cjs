const { test } = require('node:test');
const assert = require('node:assert/strict');
const { referenceDocument } = require('./support/document-styles.cjs');

test('Dashboard applies the reference scale and body font while retaining global style policies', (t) => {
  const window = referenceDocument(t);
  assert.equal(window.getComputedStyle(window.document.documentElement).fontSize, '16px'); // MAIR-1255: root size of the artifacts
  // next/font sets this variable at run time; the body font must be built from it.
  window.document.documentElement.style.setProperty('--font-geist-sans', 'GeistSentinel');
  assert.equal(window.getComputedStyle(window.document.body).fontFamily, 'GeistSentinel, system-ui, sans-serif');
});
