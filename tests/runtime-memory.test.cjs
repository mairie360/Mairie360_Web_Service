// The front runs under 256 MiB (pod limit in Devops/Deploiment, memory gate of the k6 runs in mairie360/CICD).
// Without a cap on glibc's malloc arenas, the RSS of the Next server keeps growing under load (fragmented
// per-thread arenas, outside the V8 heap) until the container is OOM-killed. The runner image sets it.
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
