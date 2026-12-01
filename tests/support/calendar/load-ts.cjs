const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

// Charge des modules src/**/*.ts sans build : transpilation à la volée en CommonJS, résolution de
// l'alias `@/*` du tsconfig et source maps en ligne pour que la couverture pointe sur les lignes TS.

const SRC = path.resolve(__dirname, '..', '..', '..', 'src');
const COMPILER_OPTIONS = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2020,
  esModuleInterop: true,
  resolveJsonModule: true,
  inlineSourceMap: true,
  inlineSources: true,
  jsx: ts.JsxEmit.ReactJSX,
};

function compile(module, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: COMPILER_OPTIONS, fileName: filename });
  module._compile(outputText, filename);
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  require.extensions['.ts'] = compile;
  require.extensions['.tsx'] = compile;
  const resolveFilename = Module._resolveFilename;
  Module._resolveFilename = function resolveAlias(request, ...rest) {
    return resolveFilename.call(this, request.startsWith('@/') ? path.join(SRC, request.slice(2)) : request, ...rest);
  };
}

// The calendar tests name their sources as in the calendar front (`lib/…`, `components/…`, `app/calendar/…`):
// this maps those names onto the section's place in the single front.
const SHARED_LIB = new Set(['bff-proxy', 'commune', 'front-url', 'front-urls', 'front-urls-provider', 'navigation', 'page-return', 'page-url-state', 'section-navigation', 'session-owner', 'trusted-client-ip', 'use-page-url-state']);
function sectionPath(relativePath) {
  if (relativePath.startsWith('modules/')) return relativePath;
  if (relativePath.startsWith('app/calendar/')) return `modules/calendar/page/${relativePath.slice('app/calendar/'.length)}`;
  if (/^app\/navigation(\.ts)?$/.test(relativePath)) return 'lib/navigation.ts';
  if (/^app\/(page|loading)(\.tsx)?$/.test(relativePath)) return relativePath.replace(/^app\//, 'app/calendrier/');
  if (relativePath.startsWith('components/CalendarPage')) return `modules/calendar/${relativePath}`;
  const lib = /^lib\/([^/.]+)/.exec(relativePath);
  if (lib && !SHARED_LIB.has(lib[1])) return `modules/calendar/${relativePath}`;
  return relativePath;
}

/** `loadTs('lib/bff-client')` loads the section's `bff-client.ts` (or `.tsx` when only that file exists). */
function loadTs(formerPath) {
  install();
  const relativePath = sectionPath(formerPath);
  if (/\.tsx?$/.test(relativePath)) return require(path.join(SRC, relativePath));
  const ts = path.join(SRC, `${relativePath}.ts`);
  return require(fs.existsSync(ts) ? ts : path.join(SRC, `${relativePath}.tsx`));
}

/** Remplace un paquet (ex. `react`) par une implémentation de test pour tous les modules chargés ensuite. */
function stubModule(request, exports) {
  const filename = require.resolve(request);
  const stub = new Module(filename);
  stub.filename = filename;
  stub.exports = exports;
  stub.loaded = true;
  require.cache[filename] = stub;
}

module.exports = { loadTs, stubModule, sectionPath, SRC };
