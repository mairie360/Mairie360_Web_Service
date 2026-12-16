const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const { requireTs, root } = require('./support/typescript.cjs');

// MAIR-1215: the course screen (/e-learning/lecture?play=<id>) answered Next's server error page for every agent:
// `loadElearningRoute`, run by the server render, called `courseHref()` of a 'use client' module, and Next refuses
// a call to a client function from the server. Plain node does not enforce the directive, so the boundary is
// checked on the imports: a server module of the front imports no value from a client module.

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
/** Reads the directive prologue, so a `'use client'` after a header comment counts too. */
const isClientSource = (text, file = 'module.ts') => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  for (const statement of source.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
    if (statement.expression.text === 'use client') return true;
  }
  return false;
};
const isClientModule = (file) => isClientSource(read(file), file);
const sources = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  if (entry.isDirectory()) return sources(file);
  return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [file] : [];
});

/** The server modules: what the server render of a section and the session reads go through. */
const serverModules = () => [
  ...sources('src/modules').filter((file) => /[\\/]lib[\\/]initial-[^\\/]+\.ts$/.test(file)),
  ...sources('src/lib').filter((file) => /[\\/]server-[^\\/]+\.ts$/.test(file)),
];

function resolveLocal(from, specifier) {
  const base = specifier.startsWith('@/') ? path.join('src', specifier.slice(2)) : specifier.startsWith('.') ? path.join(path.dirname(from), specifier) : null;
  if (!base) return null;
  const candidates = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((suffix) => base + suffix);
  return candidates.find((file) => fs.existsSync(path.join(root, file))) ?? null;
}

/** Imports and re-exports that bring a value (not `import type`, not only type specifiers). */
function valueImports(file) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  return source.statements.flatMap((statement) => {
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) return [];
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) return [];
      const named = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [];
      if (!clause.name && named.length > 0 && named.every((element) => element.isTypeOnly)) return [];
    } else if (statement.isTypeOnly) return [];
    return [statement.moduleSpecifier.text];
  });
}

test('MAIR-1215 a server module of the front imports no value from a client module', () => {
  const modules = serverModules();
  assert.ok(modules.includes(path.join('src', 'modules', 'elearning', 'lib', 'initial-catalog.ts')), 'the e-learning server read is checked');
  const offenders = modules.flatMap((file) => valueImports(file)
    .map((specifier) => [specifier, resolveLocal(file, specifier)])
    .filter(([, target]) => target && isClientModule(target))
    .map(([specifier]) => `${file} imports ${specifier}`));
  assert.deepEqual(offenders, []);
});

test('MAIR-1215 the course routes live in a server-safe module the client model re-exports', () => {
  const routes = path.join('src', 'modules', 'elearning', 'lib', 'course-routes.ts');
  assert.equal(isClientModule(routes), false);
  const { courseHref, catalogHref, COURSE_ROUTE, CATALOG_ROUTE } = requireTs(routes);
  assert.equal(courseHref('1', 'category=Accueil'), `${COURSE_ROUTE}?category=Accueil&play=1`);
  assert.equal(catalogHref('category=Accueil&play=1'), `${CATALOG_ROUTE}?category=Accueil`);
  assert.equal(catalogHref('play=1'), CATALOG_ROUTE);
  assert.match(read(path.join('src', 'modules', 'elearning', 'components', 'ElearningModule', 'module-model.ts')), /from '\.\.\/\.\.\/lib\/course-routes'/);
});

test('MAIR-1215 the boundary check finds a client directive after a header comment, and only in the prologue', () => {
  assert.equal(isClientSource("// Course routes.\n/* shared */\n'use client';\nexport const a = 1;\n"), true);
  assert.equal(isClientSource('"use strict";\n"use client";\nexport {};\n'), true);
  assert.equal(isClientSource("export const a = 1;\n'use client';\n"), false);
  assert.equal(isClientSource("// 'use client' is not needed here.\nexport const a = 1;\n"), false);
});
