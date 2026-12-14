// The k6 load of the single front must not grow with the number of sections: one set of scenarios per section
// tripled the virtual users on the CI runner and the `/health` threshold of a single front was crossed. The
// readers and the writers therefore take the sections in turn, inside two scenarios of a fixed size.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const script = readFileSync(join(__dirname, '..', 'load-test.js'), 'utf8');
const list = (name) => new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(script)?.[1].split(',').map((entry) => entry.trim()).filter(Boolean);

test('the load test runs two scenarios of a fixed size, whatever the number of sections', () => {
  // MAIR-1406: moduleScenarios only drops `writes` for a module pass without write journey (LOAD_TEST_MODULE).
  const scenarios = /scenarios: moduleScenarios\(\{([^]*?)\n  \}\),\n  thresholds/.exec(script)?.[1] ?? '';
  assert.deepEqual([...scenarios.matchAll(/^\s{4}(\w+): \{/gm)].map((match) => match[1]), ['reads', 'writes']);
  assert.match(scenarios, /reads: \{ executor: 'ramping-vus', startVUs: 0, stages: STAGES, exec: 'reads'/);
  assert.match(scenarios, /writes: \{ executor: 'constant-vus', vus: 3, duration: '1m40s', exec: 'writes' \}/);
  assert.deepEqual([...script.matchAll(/^export function (\w+)\(/gm)].map((match) => match[1]).sort(), ['reads', 'setup', 'writes']);
});

test('every section journey of the script is taken in turn by a scenario', () => {
  const journeys = [...script.matchAll(/^function (\w+(?:Reads|Writes))\(data\)/gm)].map((match) => match[1]);
  assert.ok(journeys.length >= 5, 'the section journeys are found');
  assert.deepEqual(list('SECTION_READS').sort(), journeys.filter((name) => name.endsWith('Reads')).sort());
  assert.deepEqual(list('SECTION_WRITES').sort(), journeys.filter((name) => name.endsWith('Writes')).sort());
  assert.match(script, /const turn = \(journeys\) => journeys\[\(__VU \+ __ITER\) % journeys\.length\];/);
});
