const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

// Charge les modules TypeScript de src/ dans node:test : transpilation à la volée et résolution de
// l'alias `@/*` de tsconfig (sans quoi les routes Next.js, qui l'utilisent, ne se chargent pas).

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'src');
const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2020,
  esModuleInterop: true,
  resolveJsonModule: true,
  jsx: ts.JsxEmit.ReactJSX,
  // Avec --enable-source-maps, la couverture est rapportée sur les lignes du TypeScript d'origine.
  inlineSourceMap: true,
  inlineSources: true,
};

let installed = false;

function install() {
  if (installed) return;
  installed = true;
  const compile = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions, fileName: filename }).outputText, filename);
  require.extensions['.ts'] = compile;
  require.extensions['.tsx'] = compile;
  const resolveFilename = Module._resolveFilename;
  Module._resolveFilename = function resolveAlias(request, ...rest) {
    return resolveFilename.call(this, request.startsWith('@/') ? path.join(SRC, request.slice(2)) : request, ...rest);
  };
}

// The messaging tests name their sources as in the messaging front (`lib/…`, `clients/…`, `components/MessagesPage/…`,
// `app/page.tsx`): this maps those names onto the section's place in the single front.
const SHARED_LIB = new Set(['bff-proxy', 'front-urls', 'front-urls-provider', 'navigation', 'page-return', 'page-url-state', 'section-navigation', 'session-owner', 'trusted-client-ip', 'use-page-url-state']);
function sectionPath(relativePath) {
  if (relativePath.startsWith('modules/')) return relativePath;
  if (/^app\/(page|loading)\.tsx$/.test(relativePath)) return relativePath.replace(/^app\//, 'app/messagerie/');
  if (relativePath.startsWith('components/MessagesPage') || relativePath.startsWith('clients/')) return `modules/messages/${relativePath}`;
  const lib = /^lib\/([^/.]+)/.exec(relativePath);
  if (lib && !SHARED_LIB.has(lib[1])) return `modules/messages/${relativePath}`;
  return relativePath;
}

/** `requireSrc('lib/messaging-state.ts')` loads a module of the section (path as in the messaging front). */
function requireSrc(relativePath) {
  install();
  return require(path.join(SRC, sectionPath(relativePath)));
}

module.exports = { ROOT, SRC, install, requireSrc, sectionPath };
