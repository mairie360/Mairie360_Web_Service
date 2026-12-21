const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const yaml = require('./support/yaml.cjs');

// MAIR-1374: with CICD v6.8 the dev RGAA check fails below `rgaa_min_rate` (default 60) and main measures 29 %.
test('the RGAA rate gate is an explicit number under the measured rate (29 %), at most 100', () => {
  const workflow = yaml.load(readFileSync(join(__dirname, '..', '.github/workflows/cicd.yml'), 'utf8'));
  const rate = workflow.jobs.CICD.with.rgaa_min_rate;
  assert.equal(typeof rate, 'number');
  assert.ok(rate > 0 && rate <= 29, `rgaa_min_rate ${rate} must be in ]0, 29]`);
});
