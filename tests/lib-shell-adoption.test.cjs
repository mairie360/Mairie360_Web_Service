const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// MAIR-578: the shell, its desktop navigation, the page date and the sidebar
// preference all come from the published library; no front keeps a local copy.
test('MAIR-578 the dashboard renders the library shell, not a local copy', () => {
  for (const copy of ['src/modules/dashboard/components/accessible-shell.tsx', 'src/modules/dashboard/components/desktop-navigation.tsx', 'src/modules/dashboard/components/current-date.tsx', 'src/lib/sidebar-preference.ts']) {
    assert.equal(fs.existsSync(path.join(root, copy)), false, `${copy} must not exist`);
  }
  // MAIR-608: the page is composed under src/modules/dashboard/components/DashboardPage/; the date comes through the lib PageHeader.
  const page = read('src/modules/dashboard/components/DashboardPage/DashboardPage.tsx');
  // MAIR-1235: the one shell of the single front is the library shell, rendered by the root layout only.
  const frame = read('src/components/AppFrame/AppFrame.tsx');
  assert.match(frame, /import \{ AccessibleShell(, createBffSearchSource)?(, defaultSidebarItems)? \} from "@mairie360\/lib-components\/shell"/);
  assert.match(read('src/app/layout.tsx'), /<AppFrame [^>]*>\{children\}<\/AppFrame>/);
  assert.doesNotMatch(page, /AccessibleShell|AppShell/, 'a section never renders a shell of its own');
  assert.match(read('src/modules/dashboard/components/DashboardHeader/DashboardHeader.tsx'), /import \{ PageHeader \} from "@mairie360\/lib-components\/primitives"/);
  assert.doesNotMatch(page, /@\/components\/(accessible-shell|desktop-navigation|current-date)/);
  assert.match(read('src/lib/front-urls-provider.tsx'), /configureSidebarCookieDomain \} from "@mairie360\/lib-components\/shell"/);
  const shell = require('@mairie360/lib-components/shell');
  for (const name of ['AccessibleShell', 'CurrentDate', 'DesktopNavigation', 'SIDEBAR_COOKIE', 'configureSidebarCookieDomain']) assert.ok(name in shell, `shell entry exports ${name}`);
});
