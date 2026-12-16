const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const postcss = createRequire(require.resolve('next/package.json'))('postcss');
const { JSDOM } = require('jsdom');

const select = text => text.replace(/\s+/g, ' ').trim();
const compact = text => text.replace(/\s+/g, '');
function policy() {
  const parsed = postcss.parse(readFileSync(path.join(__dirname, '../src/modules/settings/settings.css'), 'utf8'));
  const rows = [];
  parsed.walkRules(rule => {
    const media = [];
    for (let parent = rule.parent; parent; parent = parent.parent) if (parent.type === 'atrule' && parent.name === 'media') media.unshift(compact(parent.params));
    rows.push({ rule, selectors: rule.selectors.map(select), media: media.join(' and ') || null });
  });
  const declaration = (selector, property, media = null) => {
    let found;
    for (const row of rows.filter(row => row.selectors.includes(select(selector)) && row.media === (media ? compact(media) : null))) {
      row.rule.walkDecls(property, decl => { found = decl.value; });
    }
    assert.ok(found, `Keep ${selector} / ${property} / ${media || 'base'}`); return found;
  };
  return { parsed, rows, declaration };
}

test('parsed media policies retain the desktop profile columns and mobile main inset (the lib Tabs own their layout, MAIR-608)', () => {
  const { declaration, rows } = policy();
  assert.equal(rows.some(row => row.selectors.includes('.settings-tab')), false, 'no local tab styling remains');
  assert.equal(compact(declaration('.settings-profile-fields', 'grid-template-columns', '(min-width: 1024px)')), 'repeat(2,minmax(0,1fr))');
  assert.equal(declaration('.settings-app-shell main', 'padding', '(max-width: 767px)').replace(/\s+/g, ' '), '20px 14px');
  // Parsed configuration does not evaluate media queries or native geometry.
});

test('parsed typography policy retains the approved Geist font token without global small-text/header overrides', () => {
  const { rows } = policy(); let font;
  // The font token belongs to the shared sheet of the front.
  const parsed = postcss.parse(readFileSync(path.join(__dirname, '../src/app/globals.css'), 'utf8'));
  parsed.walkDecls(declaration => {
    assert.equal(['--text-xs', '--text-sm'].includes(declaration.prop), false);
    if (declaration.prop === '--font-sans' && declaration.parent.type === 'atrule' && declaration.parent.name === 'theme') font = declaration.value.split(',').map(name => name.trim());
  });
  assert.deepEqual(font, ['var(--font-geist-sans)', 'system-ui', 'sans-serif']);
  for (const { rule, selectors } of rows) rule.walkDecls(declaration => {
    if (['height', 'min-height', 'max-height'].includes(declaration.prop)) assert.equal(selectors.some(selector => ['header', '.h-16'].includes(selector)), false);
  });
});

test('parsed focus and backdrop policies retain their scoped widths and colors', t => {
  const { declaration } = policy(); const dom = new JSDOM('<!doctype html><body></body>'); t.after(() => dom.window.close());
  const tokens = declaration('.settings-page :is(button, input, textarea, summary):focus-visible', 'outline').trim().split(/\s+(?![^()]*\))/);
  assert.ok(tokens.includes('solid')); assert.deepEqual(tokens.filter(token => Number.isFinite(Number.parseFloat(token))), ['2px']);
  const colors = tokens.filter(token => token !== 'solid' && !Number.isFinite(Number.parseFloat(token))); assert.equal(colors.length, 1);
  const probe = dom.window.document.createElement('span'); dom.window.document.body.append(probe);
  probe.style.color = colors[0]; assert.equal(dom.window.getComputedStyle(probe).color, 'rgb(18, 86, 166)');
  probe.style.color = declaration('.settings-assistance-dialog::backdrop', 'background');
  assert.equal(dom.window.getComputedStyle(probe).color, 'rgba(0, 0, 0, 0.4)');
  assert.equal(declaration('.settings-page :is(button, input, textarea, summary):focus-visible', 'outline-offset'), '2px');
  // Native focus visibility, backdrop rendering and modal isolation remain separate.
});

test('MAIR-1258 parsed layout policy keeps the artifact profile on two columns, its fields on three and the save bar off the form edge', () => {
  const { declaration } = policy();
  assert.equal(compact(declaration('.settings-profile-grid', 'grid-template-columns', '(min-width: 1180px)')), 'minmax(0,4fr)minmax(0,8fr)');
  assert.equal(compact(declaration('.settings-profile-fields', 'grid-template-columns', '(min-width: 1180px)')), 'repeat(3,minmax(0,1fr))');
  assert.equal(declaration('.settings-profile-actions', 'bottom'), 'var(--mairie-space-m)');
  assert.equal(declaration('.settings-app-shell main:has(.settings-profile-actions)', 'scroll-padding-bottom'), '96px');
  assert.equal(declaration('.settings-tabs [role="tablist"]', 'width'), 'fit-content');
  assert.equal(declaration('.settings-page', 'max-width'), '1440px');
});

test('MAIR-1258 (29/11 pass) panels keep 24 px inner margins and the passkeys table sentence-case headers and 62 px rows', () => {
  const { declaration } = policy();
  assert.equal(declaration('.settings-page [data-m360-component~="Panel"] > header', 'padding-inline'), 'var(--mairie-space-l)');
  assert.equal(declaration('.settings-page [data-m360-component~="Panel"] > header', 'padding-top'), 'var(--mairie-space-l)');
  assert.equal(declaration('.settings-page [data-m360-component~="Panel"] > header + div[class*="px-5"]', 'padding-inline'), 'var(--mairie-space-l)');
  assert.equal(declaration('.settings-page [data-m360-component~="Panel"] > header + div[class*="px-5"]', 'padding-bottom'), 'var(--mairie-space-l)');
  assert.equal(declaration('.settings-passkeys thead th', 'text-transform'), 'none');
  assert.equal(declaration('.settings-passkeys tbody td', 'height'), '62px');
  assert.equal(declaration('.settings-protection-score [data-m360-component~="ProgressMeter"] > :first-child', 'clip-path'), 'inset(50%)');
});

test('MAIR-1384 the section sets no text size, weight or colour on the lib components and follows the artifact rhythm', () => {
  const { parsed, declaration } = policy();
  const offenders = [];
  parsed.walkDecls(decl => {
    const selector = decl.parent.selector ?? '';
    if (/^(\.app-skip-link|\.settings-assistance-dialog)/.test(selector)) return;
    if (['font-size', 'font-weight', 'font-family', 'line-height'].includes(decl.prop)) offenders.push(`${selector} { ${decl.prop} }`);
  });
  assert.deepEqual(offenders, [], 'the lib owns the typography (no 17 px, 25 px or 650 overrides)');
  assert.equal(declaration('.settings-app-shell main', 'padding'), '20px 32px 40px');
  assert.equal(declaration('.settings-tabs', 'margin-block'), '20px');
  assert.equal(declaration('.settings-stack', 'gap'), 'var(--mairie-space-l)');
  assert.equal(declaration('.settings-profile-fields', 'gap'), '12px 16px');
  assert.equal(declaration('.settings-security-grid', 'align-items'), 'stretch');
  assert.equal(compact(declaration('.settings-security-grid', 'grid-template-columns', '(min-width: 1180px)')), 'minmax(0,7fr)minmax(0,5fr)');
  assert.equal(compact(declaration('.settings-field-grid', 'grid-template-columns')), 'repeat(auto-fit,minmax(min(100%,320px),1fr))');
});
