const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

// MAIR-1374: the RGAA engine refuses a rgaa.yaml that declares one state id twice
// ("duplicate state id"), which failed the dev RGAA check of main.
test('every state of rgaa.yaml has its own id', () => {
  const text = readFileSync(join(__dirname, '..', 'rgaa.yaml'), 'utf8');
  const ids = [...text.matchAll(/^ {2}- id: (\S+)/gm)].map((match) => match[1]);
  assert.ok(ids.length > 0, 'no state found');
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});
