// The release-dev Trivy gate refuses the image for shadow-utils (CVE-2026-150246, HIGH, fixed in
// 1:4.13.1+dfsg1-0+deb12u1 of bookworm-security), shipped by the node bookworm-slim base as the login and
// passwd packages. The runtime stage must upgrade both through the signed Debian repositories and fail the
// build when either is older than the fix.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const runtimeBase = () => {
  const dockerfile = readFileSync(join(__dirname, '..', 'Dockerfile'), 'utf8');
  const stage = dockerfile.split(/ AS runtime-base\n/)[1];
  assert.ok(stage, 'Dockerfile has a runtime-base stage');
  return stage.split(/\nFROM /)[0];
};

test('the runtime image upgrades login and passwd past CVE-2026-150246', () => {
  const stage = runtimeBase();
  const install = stage.match(/apt-get -o Acquire::Retries=0 install -y --no-install-recommends ([^]*?)\n\s*&&/);
  assert.ok(install, 'the runtime stage installs its packages in one apt-get call');
  for (const name of ['login', 'passwd']) {
    assert.match(install[1], new RegExp(`(^|\\s)${name}(\\s|\\\\|$)`), `${name} is upgraded`);
    assert.ok(
      stage.includes(`dpkg-query -W -f='\${Version}' ${name})" ge '1:4.13.1+dfsg1-0+deb12u1'`),
      `${name} is checked against the fixed version`,
    );
  }
});
