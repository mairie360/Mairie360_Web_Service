// MAIR-1423: with @mairie360/lib-components 2.15.1 the open desktop navigation pushed the module
// 11rem aside, and closing it pulled the module back under the pointer: a click on a project card's
// menu ended on another element, so the prod RGAA states card-menu-open and delete-confirmation were
// never reached. 2.15.2 overlays the module instead (mairie360/lib-components#615), and 2.15.3 opens
// the band only on a real pointer move and keeps its commands in place while it opens (#617): without
// them the states empty-month and user-record failed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function atLeast(version, minimum) {
  const a = version.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

test('MAIR-1423 the front pins a lib-components whose navigation overlays the module', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const pin = pkg.dependencies['@mairie360/lib-components'];
  assert.match(pin, /^\d+\.\d+\.\d+$/, 'exact version expected');
  assert.ok(atLeast(pin, '2.15.3'), `lib-components ${pin} still pushes the module aside`);
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/@mairie360/lib-components'].version, pin);
});

test('MAIR-1423 the installed theme keeps the navigation footprint when it opens', (t) => {
  const dir = path.join(root, 'node_modules', '@mairie360', 'lib-components');
  if (!fs.existsSync(dir)) {
    t.skip('dependencies not installed');
    return;
  }
  const css = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory() && entry.name !== 'node_modules') walk(p);
      else if (entry.name.endsWith('.css')) css.push(fs.readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  const open = css.join('\n').match(/\.app-desktop-navigation:is\(\[data-expanded="true"\],\s*:has\(:focus-visible\)\)\s*\{([^}]*)\}/);
  assert.ok(open, 'open navigation rule not found');
  assert.match(open[1], /width:\s*15\.5rem/);
  assert.match(open[1], /margin-right:\s*-11rem/);
  // 2.15.3: the brand and the menu are laid out at the open width while the band opens.
  assert.match(css.join('\n'), /min-width:\s*calc\(15\.5rem - 1px\)/);
});
