const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const { root } = require('./support/typescript.cjs');

// MAIR-1479: /calendrier failed its server render on every load, and answered Next's error page while the BFF was
// slow: the route's loading screen reached `Skeleton.TextBlock` from a server component. Next gives the server a
// reference in place of a client component, and a property read on that reference is undefined. The graph of every
// route file is walked through its server modules, where no name imported from a client module may be dotted into.

const read = (file) => fs.readFileSync(file, 'utf8');
const parse = (text, file) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const isClient = (source) => {
  for (const statement of source.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
    if (statement.expression.text === 'use client') return true;
  }
  return false;
};

const routeFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  if (entry.isDirectory()) return routeFiles(file);
  return /^(page|loading|layout|error|not-found|template|default)\.tsx$/.test(entry.name) ? [file] : [];
});

function resolveModule(from, specifier) {
  const base = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) : specifier.startsWith('.') ? path.resolve(path.dirname(from), specifier) : null;
  if (base) return ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((suffix) => base + suffix).find((file) => fs.existsSync(file)) ?? null;
  const lib = /^@mairie360\/lib-components\/([\w-]+)$/.exec(specifier);
  return lib ? path.join(root, 'node_modules/@mairie360/lib-components/dist', `${lib[1]}.js`) : null;
}

/** Value imports and re-exports of a module: the target file and the local names it binds. */
function links(source, file) {
  return source.statements.flatMap((statement) => {
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) return [];
    const target = resolveModule(file, statement.moduleSpecifier.text);
    if (!target) return [];
    if (ts.isExportDeclaration(statement)) return statement.isTypeOnly ? [] : [{ target, names: [] }];
    const clause = statement.importClause;
    if (clause?.isTypeOnly) return [];
    const bindings = clause?.namedBindings;
    const named = bindings && ts.isNamedImports(bindings) ? bindings.elements.filter((element) => !element.isTypeOnly).map((element) => element.name.text) : [];
    return [{ target, names: [...(clause?.name ? [clause.name.text] : []), ...named] }];
  });
}

/** A barrel is a server module even when all it re-exports is client: the component behind the name decides. */
function bindsClient(file, name, seen = new Set()) {
  if (seen.has(file)) return false;
  seen.add(file);
  const source = parse(read(file), file);
  if (isClient(source)) return true;
  return source.statements.some((statement) => {
    if (!ts.isExportDeclaration(statement) || !statement.moduleSpecifier || statement.isTypeOnly) return false;
    const clause = statement.exportClause;
    if (clause && ts.isNamedExports(clause) && !clause.elements.some((element) => element.name.text === name)) return false;
    const target = resolveModule(file, statement.moduleSpecifier.text);
    if (!target) return false;
    const exported = parse(read(target), target);
    const declares = clause || new RegExp(`\\b${name}\\b`).test(exported.text) || exported.statements.some(ts.isExportDeclaration);
    return Boolean(declares) && bindsClient(target, name, seen);
  });
}

function dottedClientNames(text, file) {
  const source = parse(text, file);
  const client = new Set(links(source, file).flatMap(({ target, names }) => names.filter((name) => bindsClient(target, name))));
  const found = [];
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && client.has(node.expression.text)) found.push(node.getText(source));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Every module the server renders from a route: the walk stops at the client boundary. */
function serverGraph() {
  const queue = routeFiles(path.join(root, 'src/app'));
  const seen = new Set();
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file) || file.includes('node_modules')) continue;
    const source = parse(read(file), file);
    if (isClient(source)) continue;
    seen.add(file);
    queue.push(...links(source, file).map(({ target }) => target));
  }
  return [...seen];
}

test('MAIR-1479 no server module of a route reads a property of a client component', () => {
  const graph = serverGraph();
  const sidebar = path.join(root, 'src/modules/calendar/components/CalendarPage/components/CalendarSidebar/CalendarSidebar.tsx');
  assert.ok(graph.includes(sidebar), 'the panels of the calendar loading screen are walked');
  assert.deepEqual(graph.flatMap((file) => dottedClientNames(read(file), file).map((name) => `${path.relative(root, file)}: ${name}`)), []);
});

test('MAIR-1479 the guard sees the dotted component of the calendar skeleton without its directive', () => {
  const file = path.join(root, 'src/modules/calendar/components/CalendarPage/components/CalendarLoadingSkeleton/CalendarLoadingSkeleton.tsx');
  assert.equal(isClient(parse(read(file), file)), true);
  assert.deepEqual(dottedClientNames(read(file).replace(/^'use client';\s*/, ''), file), ['Skeleton.TextBlock']);
});
