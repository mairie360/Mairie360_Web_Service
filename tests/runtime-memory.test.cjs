// The front runs under 256 MiB (pod limit in Devops/Deploiment, memory gate of the k6 runs in mairie360/CICD).
// Node does not size the V8 heap from that limit, so the young generation grows past it under load, and
// glibc's per-thread malloc arenas fragment outside the heap: the runner image sets both, or the container is
// OOM-killed.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

test('the runner image caps the glibc malloc arenas', () => {
  const dockerfile = readFileSync(join(__dirname, '..', 'Dockerfile'), 'utf8');
  const runner = dockerfile.split(/ AS runner\n/)[1];
  assert.ok(runner, 'Dockerfile has a runner stage');
  assert.match(runner, /^ENV MALLOC_ARENA_MAX=2$/m);
  assert.ok(runner.indexOf('MALLOC_ARENA_MAX') < runner.indexOf('CMD '), 'set before the server starts');
});

test('the runner image sizes the V8 heap for a 256 MiB container', () => {
  const dockerfile = readFileSync(join(__dirname, '..', 'Dockerfile'), 'utf8');
  const runner = dockerfile.split(/ AS runner\n/)[1];
  const options = /^ENV NODE_OPTIONS="([^"]*)"$/m.exec(runner);
  assert.ok(options, 'NODE_OPTIONS is set in the runner stage');
  const flag = (name) => Number(new RegExp(`--${name}=(\\d+)`).exec(options[1])?.[1]);
  assert.ok(flag('max-old-space-size') > 0 && flag('max-old-space-size') <= 128, 'old space capped at 128 MiB');
  assert.ok(flag('max-semi-space-size') > 0 && flag('max-semi-space-size') <= 8, 'young generation capped');
  assert.ok(runner.indexOf('NODE_OPTIONS') < runner.indexOf('CMD '), 'set before the server starts');
});
