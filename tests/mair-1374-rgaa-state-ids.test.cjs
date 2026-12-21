const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const yaml = require('./support/yaml.cjs');

// MAIR-1374: the RGAA engine refuses a rgaa.yaml that declares one state id twice
// ("duplicate state id"), which failed the dev RGAA check of main.
test('every state of rgaa.yaml has its own id', () => {
  const { states } = yaml.load(readFileSync(join(__dirname, '..', 'rgaa.yaml'), 'utf8'));
  assert.ok(Array.isArray(states) && states.length > 0, 'no state found');
  const ids = states.map((state) => String(state.id));
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});
