const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

/**
 * Keeps the settings as a former front for a test file: its journeys follow « Paramètres » and the profile entry to
 * the configured `SETTINGS_FRONT_URL` (a full page navigation), the path a deployment still takes while a section is
 * not mounted. Call it once the file's TypeScript loader is installed. The mounted route is covered by
 * `tests/settings-route.test.cjs` and the shell tests.
 */
function formerSettings() {
  // The registry is plain TypeScript: load it even before the file's own loader has been used once.
  if (!require.extensions['.ts']) {
    require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, inlineSourceMap: true, inlineSources: true },
    }).outputText, filename);
  }
  const { SECTIONS } = require(path.join(__dirname, '..', '..', 'src', 'lib', 'sections.ts'));
  SECTIONS.find((section) => section.id === 'settings').mounted = false;
}

module.exports = { formerSettings };
