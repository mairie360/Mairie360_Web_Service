const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const yaml = require('./support/yaml.cjs');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const cicdCommit = /frontend-cicd\.yml@([a-f0-9]{40})/.exec(read('.github/workflows/cicd.yml'))[1];

test('Dashboard calls the shared frontend workflow version with Semgrep', () => {
  const workflow = read('.github/workflows/cicd.yml');
  const reusableWorkflows = [...workflow.matchAll(/^\s+uses:\s+mairie360\/CICD\/\.github\/workflows\/frontend-cicd\.yml@([a-f0-9]{40}) # v\d+\.\d+\.\d+\s*$/gm)];
  assert.equal(reusableWorkflows.length, 1, 'Dashboard must call the shared frontend workflow once');
  const [, version] = reusableWorkflows[0];
  assert.equal(workflow.match(/cicd_version:\s*"([^"]+)"/)?.[1], version,
    'the reusable workflow ref and input must use the same version');
  assert.doesNotMatch(workflow, /semgrep_fail_on_findings:\s*false|semgrep_config:|continue-on-error:/);
});

test('third-party workflow actions use immutable commits', () => {
  const actions = ['contracts.yml'].flatMap((file) => [...read(`.github/workflows/${file}`)
    .matchAll(/uses:\s*([^\s@]+)@([^\s#]+)/g)]);
  assert.deepEqual(actions.map((match) => match[1]).sort(), [
    'actions/checkout', 'actions/setup-node'
  ]);
  for (const [, name, ref] of actions) {
    assert.match(ref, /^[a-f0-9]{40}$/, `${name} must use a full commit SHA`);
  }
});

test('the reusable workflow receives only its declared named secrets', () => {
  const workflow = read('.github/workflows/cicd.yml');
  assert.doesNotMatch(workflow, /secrets:\s*inherit/);
  const mappings = [...workflow.matchAll(/^ {6}([A-Z0-9_]+):[ \t]*\$\{\{[ \t]*secrets\.([A-Z0-9_]+)[ \t]*\}\}[ \t]*$/gm)];
  assert.deepEqual(mappings.map(([, name, source]) => [name, source]), [
    ['CODECOV_TOKEN', 'CODECOV_TOKEN'],
    ['N8N_WEBHOOK_SECRET', 'N8N_WEBHOOK_SECRET'],
    // MAIR-1374: the AI part of the dev RGAA check.
    ['ANTHROPIC_REVIEW_API_KEY', 'ANTHROPIC_REVIEW_API_KEY'],
    ['ANTHROPIC_WORKSPACE_ID', 'ANTHROPIC_WORKSPACE_ID'],
  ]);
});

test('npm release-age exceptions apply only to the internal shared component and contract packages', () => {
  const config = read('.npmrc');
  assert.match(config, /^min-release-age\s*=\s*7\s*$/m);
  const exclusions = [...config.matchAll(/^\s*min-release-age-exclude(?:\[\])?\s*=\s*(.+?)\s*$/gm)];
  assert.deepEqual(exclusions.map((match) => match[1]), ['@mairie360/lib-components', '@mairie360/bff-mairie360-openapi']);
  assert.doesNotMatch(config, /^\s*before\b/m);
});

test('CI and local toolchains support the npm release-age policy', () => {
  assert.match(read('.github/workflows/cicd.yml'), /node_version:\s*"24\.22\.1"/);
  assert.match(read('.github/workflows/contracts.yml'), /node-version:\s*'24\.22\.1'/);
  const version = execFileSync('npm', ['--version'], { cwd: root, encoding: 'utf8' }).trim();
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  assert.ok(match, 'npm must report a stable version');
  assert.ok(Number(match[1]) > 11 || (Number(match[1]) === 11 && Number(match[2]) >= 10),
    'npm >=11.10 is required for min-release-age');
});

const workflow = () => yaml.load(read('.github/workflows/cicd.yml'));
const digest = 'be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c';

test('production and development install the lock with a required ephemeral secret and readonly npm policy', () => {
  for (const file of ['Dockerfile', 'development.Dockerfile']) {
    const dockerfile = read(file);
    // The BuildKit frontend is dockerfile:1, optionally pinned by digest (Renovate pinDigests).
    assert.match(dockerfile, /^# syntax=docker\/dockerfile:1(?:@sha256:[0-9a-f]{64})?$/m);
    assert.doesNotMatch(dockerfile, /^(ARG|ENV)\s+NODE_AUTH_TOKEN\b/m);
    assert.doesNotMatch(dockerfile, /echo.*(_authToken|NODE_AUTH_TOKEN)|npm config set|\bnpm install\b|\/run\/secrets/);
    const target = file === 'Dockerfile' ? '/app/.npmrc' : '/usr/src/projects/.npmrc';
    assert.ok(dockerfile.includes('RUN --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN,required=true \\\n    --mount=type=bind,source=.npmrc,target=' + target + ' \\\n    npm ci\n'));
    assert.equal([...dockerfile.matchAll(/\bnpm ci\b/g)].length, 1);
  }
  assert.match(read('.npmrc'), /^\/\/npm\.pkg\.github\.com\/:_authToken=\$\{NODE_AUTH_TOKEN\}$/m);
  assert.match(read('.npmrc'), /^min-release-age=7$/m);
  assert.match(read('.npmrc'), /^min-release-age-exclude\[\]=@mairie360\/lib-components$/m);
  assert.match(read('.npmrc'), /^min-release-age-exclude\[\]=@mairie360\/bff-mairie360-openapi$/m);
});

test('production, development and both consumer workflows pin the same exact official Node LTS', () => {
  for (const file of ['Dockerfile', 'development.Dockerfile']) {
    const dockerfile = read(file);
    assert.match(dockerfile, /^ARG NODE_VERSION=24\.22\.1$/m);
    const images = [...dockerfile.matchAll(/^FROM node:\$\{NODE_VERSION\}-bookworm-slim@sha256:([a-f0-9]{64}) AS ([\w-]+)$/gm)];
    assert.deepEqual(images.map(([, sha]) => sha), file === 'Dockerfile' ? [digest, digest] : [digest]);
  }
  assert.equal(workflow().jobs.CICD.with.node_version, '24.22.1');
  assert.match(read('.github/workflows/contracts.yml'), /node-version: '24\.22\.1'/);
});

test('production keeps the non-root standalone Node and curl runtime without unused package managers', () => {
  const dockerfile = read('Dockerfile');
  const runner = dockerfile.split('FROM runtime-base AS runner\n')[1];
  assert.ok(runner);
  assert.match(runner, /^USER nextjs$/m);
  assert.match(runner, /^ENV PORT=5000$/m);
  // The Node server around Next (it relays the messaging WebSocket) starts the app; it is copied next to the
  // standalone output with what the trace does not include: its relay, the contract paths it reads and `ws`.
  assert.match(runner, /^CMD \["node", "server\.cjs"\]$/m);
  for (const copied of ['/app/server.cjs ./server.cjs', '/app/server ./server', '/app/contracts/contract-paths.json ./contracts/contract-paths.json', '/app/node_modules/ws ./node_modules/ws']) {
    assert.ok(runner.includes(`COPY --from=builder --chown=nextjs:nodejs ${copied}\n`), copied);
  }
  assert.doesNotMatch(runner, /NODE_AUTH_TOKEN|\.npmrc|npm|yarn|corepack|COPY \. \./);
  assert.match(dockerfile, /rm -rf \/usr\/local\/lib\/node_modules\/npm \/usr\/local\/lib\/node_modules\/corepack \/opt\/yarn-v1\.22\.22/);
  assert.match(dockerfile, /rm -f \/usr\/local\/bin\/npm \/usr\/local\/bin\/npx \/usr\/local\/bin\/corepack \/usr\/local\/bin\/yarn \/usr\/local\/bin\/yarnpkg/);
  const dev = read('development.Dockerfile');
  assert.match(dev, /^USER projects$/m);
  assert.match(dev, /^WORKDIR \/usr\/src\/projects$/m);
  assert.match(dev, /^ENV PORT=3000$/m);
  assert.match(dev, /^ENV NODE_ENV=development$/m);
  assert.match(dev, /^CMD \["npm", "run", "dev"\]$/m);
});

test('Docker excludes local environments and artifacts while retaining tracked npm policy', () => {
  const patterns = read('.dockerignore').split(/\r?\n/).map(line => line.trim());
  for (const item of ['node_modules', '.next', '.git', '.env*', '.npmrc.*', 'cicd-repo', 'rgaa-report', '.rgaa-ai-cache', 'rgaa.yaml', 'accessibility_test.sh', 'init-accessibility.sql', 'coverage', 'test-results', 'playwright-report']) assert.ok(patterns.includes(item), item);
  assert.ok(!patterns.includes('.npmrc') && !patterns.includes('.npmrc*'));
});

test('all four Compose frontend builds use the required secret without runtime credentials', () => {
  for (const file of ['docker-compose.yml', 'docker-compose-security.yml', 'docker-compose-performance.yml', 'docker-compose-e2e.yml']) {
    const compose = yaml.load(read(file));
    assert.deepEqual(compose.secrets, { node_auth_token: { environment: 'NODE_AUTH_TOKEN' } });
    assert.deepEqual(compose.services['mairie360-front'].build, {
      context: '.', dockerfile: 'Dockerfile', secrets: ['node_auth_token'],
    });
    for (const [name, service] of Object.entries(compose.services)) {
      assert.ok(!service.secrets, `${name}: no runtime secret`);
      assert.ok(!service.environment || !Object.hasOwn(service.environment, 'NODE_AUTH_TOKEN'), `${name}: no runtime token`);
      if (name !== 'mairie360-front') assert.ok(!service.build, `${name}: unchanged existing image`);
    }
  }
});

test('the exact required legacy status executes both real blocking scanners without extra access', () => {
  const checkout = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1';
  assert.deepEqual(workflow().jobs.required_security_scan, {
    name: 'CICD / Code Security Audit (Semgrep)',
    'runs-on': 'ubuntu-latest', 'timeout-minutes': 20, permissions: { contents: 'read' },
    steps: [
      { name: 'Checkout frontend history', uses: checkout, with: { 'fetch-depth': 0, 'persist-credentials': false } },
      { name: 'Checkout reviewed scanner actions', uses: checkout, with: {
        repository: 'mairie360/CICD', ref: 'ccf7d3acc8c6fb9d5f57b95347e6aceb94df6f69', path: 'cicd-repo', 'persist-credentials': false,
      } },
      { name: 'Run blocking Semgrep scan', uses: './cicd-repo/actions/security/semgrep-pypi', with: {
        config: 'p/typescript p/react p/owasp-top-ten p/secrets p/dockerfile p/github-actions', fail_on_findings: 'true', artifact_name: 'semgrep-required-check-sarif',
      } },
      { name: 'Run blocking redacted Gitleaks scan', uses: './cicd-repo/actions/security/gitleaks-binary', with: { fail_on_findings: 'true' } },
    ],
  });
});

test('the reusable frontend workflow retains blocking defaults and only declared secrets', () => {
  assert.deepEqual(workflow().jobs.CICD, {
    permissions: { contents: 'write', packages: 'write', 'id-token': 'write' },
    uses: `mairie360/CICD/.github/workflows/frontend-cicd.yml@${cicdCommit}`,
    with: {
      package_name: 'mairie360-front', node_version: '24.22.1', cicd_version: cicdCommit, main_gates: true,
      // MAIR-1388: the comparison with the artifact copy, informative until MAIR-1376.
      design_match_plan: 'design-match/design-match.json', design_match_mode: 'informative',
      // MAIR-1374: the RGAA engine before release-dev, report only until both fronts pass the threshold.
      rgaa_dev_gate: 'report',
      rgaa_min_rate: 20,
    },
    secrets: {
      CODECOV_TOKEN: '${{ secrets.CODECOV_TOKEN }}',
      N8N_WEBHOOK_SECRET: '${{ secrets.N8N_WEBHOOK_SECRET }}',
      ANTHROPIC_REVIEW_API_KEY: '${{ secrets.ANTHROPIC_REVIEW_API_KEY }}',
      ANTHROPIC_WORKSPACE_ID: '${{ secrets.ANTHROPIC_WORKSPACE_ID }}',
    },
  });
  assert.doesNotMatch(read('.github/workflows/cicd.yml'), /secrets:\s*inherit|continue-on-error:|image_scan_fail_on_findings:|semgrep_fail_on_findings:\s*false/);
});

test('the required scan runs for every existing event with a read-only default token', () => {
  const ci = workflow();
  // MAIR-436: push runs on main only and the workflow token is read-only by default.
  assert.deepEqual(ci.on, { push: { branches: ['main'] }, pull_request: null, workflow_dispatch: null });
  assert.deepEqual(ci.permissions, { contents: 'read' });
  assert.deepEqual(Object.keys(ci.jobs).sort(), ['CICD', 'required_security_scan']);
});

test('the reusable pipeline runs on main without a manual Dev approval (MAIR-518)', () => {
  const ci = workflow();
  assert.ok(!('dev_approval' in ci.jobs), 'the Preserve Dev approval job is gone: dev images are published automatically');
  assert.ok(!('needs' in ci.jobs.CICD) && !('if' in ci.jobs.CICD), 'CICD is not gated on main');
  assert.doesNotMatch(read('.github/workflows/cicd.yml'), /environment:\s*Dev/);
});

test('MAIR-316: the RGAA stack runs the image under test and the script builds it with a secret only', () => {
  const compose = read('docker-compose-accessibility.yml');
  const frontend = compose.split('  mairie360-front:\n')[1]?.split('\n  a11y:')[0];
  assert.ok(frontend, 'docker-compose-accessibility.yml must keep the frontend service');
  // promote-prod.yml exports IMAGE_REF=<image>@<staging digest>: the stack never rebuilds it.
  assert.match(frontend, /image: \$\{IMAGE_REF:\?/);
  assert.doesNotMatch(frontend, /build:|args:|NODE_AUTH_TOKEN|\/run\/secrets/);
  const code = compose.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n');
  assert.doesNotMatch(code, /NODE_AUTH_TOKEN|\bbuild-arg\b/);
  // The ZAP / k6 data stay as they are: the RGAA states get their own seed, loaded after it.
  assert.match(compose, /- \.\/init-test\.sql:\/init-test\.sql:ro/);
  assert.match(compose, /- \.\/init-accessibility\.sql:\/init-accessibility\.sql:ro/);
  for (const file of ['docker-compose-security.yml', 'docker-compose-performance.yml']) {
    assert.doesNotMatch(read(file), /init-accessibility\.sql|IMAGE_REF/, file);
  }
  const shell = read('accessibility_test.sh');
  assert.match(shell, /docker build -t mairie360-front:local --secret id=node_auth_token,env=NODE_AUTH_TOKEN \./);
  assert.doesNotMatch(shell, /--build-arg|up -d --build/);
});

test('MAIR-316: the RGAA seed users have no plaintext password (chk_users_password_hashed)', () => {
  const seed = read('init-accessibility.sql');
  const users = seed.split(/INSERT INTO users[^;]*VALUES/)[1]?.split('ON CONFLICT')[0];
  assert.ok(users, 'init-accessibility.sql must insert its users');
  for (const row of users.match(/\([^()]*\)/g) ?? []) {
    const password = row.split(',')[4]?.trim();
    assert.ok(password === 'NULL' || /^'\$argon2id\$/.test(password), `password must be NULL or an argon2id hash: ${row}`);
  }
});

test('MAIR-316: accessibility_test.sh fetches the RGAA engine at a pinned commit SHA, not only a tag', () => {
  const shell = read('accessibility_test.sh');
  // `git clone --branch` refuses a SHA, and cicd.yml pins mairie360/CICD by SHA.
  assert.doesNotMatch(shell, /git clone[^\n]*--branch/);
  assert.match(shell, /git -C "\$CICD_DIR" fetch --quiet --depth 1 https:\/\/github\.com\/mairie360\/CICD "\$CICD_VERSION"/);
  assert.match(shell, /checkout --quiet FETCH_HEAD/);
});

test('MAIR-316: promote-prod passes the secrets of the RGAA AI pre-audit by name', () => {
  const workflow = read('.github/workflows/promote-prod.yml');
  assert.doesNotMatch(workflow, /secrets:\s*inherit/);
  assert.match(workflow, /^\s+stack: fronts\s*$/m);
  for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_REVIEW_API_KEY', 'ANTHROPIC_WORKSPACE_ID']) {
    assert.match(workflow, new RegExp(`^ {6}${name}: \\$\\{\\{ secrets\\.${name} \\}\\}\\s*$`, 'm'), name);
  }
});

test('MAIR-316 / MAIR-768: a local engine copy is fetched again when the cicd_version pin changes', () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync: readAbs, existsSync, rmSync } = require('node:fs');
  const { execFileSync } = require('node:child_process');
  const { tmpdir } = require('node:os');
  const shell = read('accessibility_test.sh');
  const block = shell.slice(shell.indexOf('CICD_DIR="cicd-repo"'), shell.indexOf('A11Y_RUNNER_IMAGE="$(cat'));
  const run = (setup, githubActions = '') => {
    const dir = mkdtempSync(join(tmpdir(), 'rgaa-ref-'));
    try {
      mkdirSync(join(dir, '.github/workflows'), { recursive: true });
      writeFileSync(join(dir, '.github/workflows/cicd.yml'), '      cicd_version: "new-sha" # v9.9.9\n');
      mkdirSync(join(dir, 'bin'));
      // Fake git: records the calls; `checkout` lays out the engine like a real fetch would.
      writeFileSync(join(dir, 'bin/git'), '#!/bin/sh\necho "$*" >> "$LOG"\ncase "$*" in *checkout*) mkdir -p cicd-repo/tests/a11y && touch cicd-repo/tests/a11y/run.sh;; esac\n', { mode: 0o755 });
      setup(dir);
      let error = '';
      try {
        execFileSync('bash', ['-c', block], { cwd: dir, stdio: 'pipe', env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, LOG: join(dir, 'git.log'), CICD_VERSION: '', GITHUB_ACTIONS: githubActions } });
      } catch (failure) {
        error = String(failure.stderr);
      }
      const log = existsSync(join(dir, 'git.log')) ? readAbs(join(dir, 'git.log'), 'utf8') : '';
      const ref = existsSync(join(dir, 'cicd-repo/.rgaa-ref')) ? readAbs(join(dir, 'cicd-repo/.rgaa-ref'), 'utf8').trim() : null;
      const kept = existsSync(join(dir, 'cicd-repo/tests/a11y/run.sh'));
      return { log, ref, error, kept };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const engine = (dir, ref) => {
    mkdirSync(join(dir, 'cicd-repo/tests/a11y'), { recursive: true });
    writeFileSync(join(dir, 'cicd-repo/tests/a11y/run.sh'), '');
    if (ref) writeFileSync(join(dir, 'cicd-repo/.rgaa-ref'), `${ref}\n`);
  };
  // No copy: fetched at the pin, which is recorded.
  assert.deepEqual(run(() => {}).ref, 'new-sha');
  // A copy fetched for an older pin: fetched again.
  const stale = run((dir) => engine(dir, 'old-sha'));
  assert.match(stale.log, /fetch --quiet --depth 1 https:\/\/github\.com\/mairie360\/CICD new-sha/);
  assert.equal(stale.ref, 'new-sha');
  // Same pin: reused.
  assert.equal(run((dir) => engine(dir, 'new-sha')).log, '');
  // No marker: the CI's own checkout is reused in GitHub Actions; locally the script stops and
  // keeps the copy, which may be a clone holding local work (MAIR-768).
  assert.equal(run((dir) => engine(dir, null), 'true').log, '');
  const unmarked = run((dir) => engine(dir, null));
  assert.match(unmarked.error, /may hold local work/);
  assert.equal(unmarked.log, '');
  assert.ok(unmarked.kept, 'the unmarked copy is not deleted');
});

test('MAIR-768: the RGAA stack has its own project name and bounded readiness loops', () => {
  const compose = read('docker-compose-accessibility.yml');
  // The default project name (the folder) is shared with docker-compose.yml: `down -v` would
  // delete the dev stack's postgres-data / redis-data volumes.
  assert.match(compose, /^name: mairie360-front-a11y$/m);
  // An upstream that never starts must fail `up`, not hang it.
  assert.doesNotMatch(compose, /sh -c 'until curl/);
  for (const [, loop] of compose.matchAll(/sh -c '(i=0; until curl[\s\S]*?)'\n/g)) {
    assert.match(loop, /if \[ \$\$i -ge \d+ \]; then echo "[^"]+"; exit 1; fi;/);
  }
});

test('MAIR-768: each accessibility run starts from an empty report, before anything can fail', () => {
  const shell = read('accessibility_test.sh');
  const clear = shell.indexOf('{ rm -rf rgaa-report && mkdir -p rgaa-report .rgaa-ai-cache; } || {');
  assert.ok(clear >= 0, 'accessibility_test.sh clears rgaa-report/ and stops when it cannot');
  // A failed image build or engine fetch must not leave the previous summary.md behind.
  assert.ok(clear < shell.indexOf('docker build'), 'before the image build');
  assert.ok(clear < shell.indexOf('CICD_DIR="cicd-repo"'), 'before the engine fetch');
});

test('MAIR-768: one accessibility run at a time per checkout', () => {
  const shell = read('accessibility_test.sh');
  const lock = shell.indexOf('flock -n 9');
  assert.ok(lock >= 0, 'accessibility_test.sh takes .rgaa-run.lock');
  assert.match(shell, /exec 9>"\.rgaa-run\.lock"/);
  assert.ok(lock < shell.indexOf('rm -rf rgaa-report'), 'before emptying the report');
  for (const file of ['.gitignore', '.dockerignore']) assert.match(read(file), /^\/?\.rgaa-run\.lock$/m, file);
});

test('MAIR-768: every readiness probe of the RGAA stack is bounded in time', () => {
  const compose = read('docker-compose-accessibility.yml');
  const probes = [...compose.matchAll(/until curl ([^\n]*?) >\/dev\/null/g)].map(([, args]) => args);
  const loops = [...compose.matchAll(/sh -c 'i=0; until curl[\s\S]*?'\n/g)].map(([loop]) => loop);
  assert.ok(probes.length > 0, 'the stack waits for its upstreams');
  // Every probe sits in a counted loop, and one hung request cannot stall it.
  assert.equal(loops.length, probes.length);
  for (const loop of loops) assert.match(loop, /if \[ \$\$i -ge \d+ \]; then echo "[^"]+"; exit 1; fi;/);
  for (const args of probes) assert.match(args, /--max-time \d+/, args);
});

test('GHSA-mrwp-f3q8-3g9p: the lock resolves follow-redirects to a patched release', () => {
  // follow-redirects 1.16.0 - 1.16.1 (through axios) let custom credentials follow cross-origin
  // redirects; npm audit --omit=dev fails on it.
  const { packages } = JSON.parse(read('package-lock.json'));
  const copies = Object.entries(packages).filter(([path]) => path.endsWith('node_modules/follow-redirects'));
  assert.ok(copies.length > 0, 'follow-redirects is in the lock');
  for (const [path, { version }] of copies) {
    const [major, minor, patch] = version.split('.').map(Number);
    assert.ok(major > 1 || (major === 1 && (minor > 16 || (minor === 16 && patch >= 2))), `${path} ${version}`);
  }
});

