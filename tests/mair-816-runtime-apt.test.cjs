// MAIR-816: the release-dev Trivy gate refused the image for apt 2.6.1 (CVE-2026-109518, fixed in
// 2.6.2), still shipped by the node bookworm-slim base. The runtime stage must upgrade apt through
// the signed Debian repositories and fail the build if the installed version is older than the fix.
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

test('MAIR-816 the runtime image upgrades apt past CVE-2026-109518', () => {
  const stage = runtimeBase();
  assert.match(stage, /apt-get -o Acquire::Retries=0 install -y --no-install-recommends [^\n]*\bapt\b/);
  // The download runs with the vulnerable apt: no retry may reach the vulnerable code path.
  assert.match(stage, /apt-get -o Acquire::Retries=0 update/);
  assert.doesNotMatch(stage, /apt-get (update|install)/);
  assert.match(stage, /dpkg-query -W -f='\$\{Version\}' apt\)" ge '2\.6\.2'/);
});

// MAIR-1255: the release-dev Trivy gate refused the image for libzstd1 1.5.4+dfsg2-5 (CVE-2026-124851, HIGH,
// fixed in 1.5.4+dfsg2-5+deb12u1), still shipped by the node bookworm-slim base.
test('MAIR-1255 the runtime image upgrades libzstd1 past CVE-2026-124851', () => {
  const stage = runtimeBase();
  assert.match(stage, /apt-get -o Acquire::Retries=0 install -y --no-install-recommends [^]*?\blibzstd1\b[^]*?\n\s*&&/);
  assert.match(stage, /dpkg-query -W -f='\$\{Version\}' libzstd1\)" ge '1\.5\.4\+dfsg2-5\+deb12u1'/);
});

// The release-dev Trivy gate refused the image for zlib1g 1:1.2.13.dfsg-1 (CVE-2026-85091, HIGH, fixed in
// 1:1.2.13.dfsg-1+deb12u1), still shipped by the node bookworm-slim base.
test('the runtime image upgrades zlib1g past CVE-2026-85091', () => {
  const stage = runtimeBase();
  assert.match(stage, /apt-get -o Acquire::Retries=0 install -y --no-install-recommends [^]*?\bzlib1g\b[^]*?\n\s*&&/);
  assert.match(stage, /dpkg-query -W -f='\$\{Version\}' zlib1g\)" ge '1:1\.2\.13\.dfsg-1\+deb12u1'/);
});

// MAIR-1391: the release-dev Trivy gate refused the image for util-linux 2.38.1-5+deb12u3 (CVE-2026-53613, HIGH,
// fixed in 2.38.1-5+deb12u4) and glibc 2.36-9+deb12u14 (CVE-2026-136270, fixed in 2.36-9+deb12u15), still shipped by
// the node bookworm-slim base.
test('MAIR-1391 the runtime image upgrades util-linux past CVE-2026-53613 and glibc past CVE-2026-136270', () => {
  const stage = runtimeBase();
  for (const pkg of ['bsdutils', 'libmount1', 'util-linux', 'libc6', 'libc-bin']) {
    assert.match(stage, new RegExp(`apt-get -o Acquire::Retries=0 install -y --no-install-recommends [^]*?\\b${pkg}\\b[^]*?\\n\\s*&&`), pkg);
  }
  assert.match(stage, /dpkg-query -W -f='\$\{Version\}' libmount1\)" ge '2\.38\.1-5\+deb12u4'/);
  assert.match(stage, /dpkg-query -W -f='\$\{Version\}' libc6\)" ge '2\.36-9\+deb12u15'/);
});
