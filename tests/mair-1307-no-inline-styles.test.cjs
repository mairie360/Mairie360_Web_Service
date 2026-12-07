const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

// MAIR-1307: the CSP of every page refuses style attributes (`style-src-attr 'none'`), so a server-rendered
// `style` prop is blocked by the browser. The front styles through classes and sets computed geometry
// through the CSSOM (`useCssProperties` / `useChildrenCssProperties` of @mairie360/lib-components/react).
const SRC = path.resolve(__dirname, '..', 'src');

function sources(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function inlineStyles(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const visit = (node) => {
    const name = (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && node.name.getText(source);
    const jsxStyle = ts.isJsxAttribute(node) && name === 'style';
    // `style: { … }` beside a className is a props object spread onto an element.
    const objectStyle = ts.isPropertyAssignment(node) && name === 'style' && ts.isObjectLiteralExpression(node.initializer);
    if (jsxStyle || objectStyle) found.push(`${path.relative(SRC, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test('MAIR-1307 no component of the front renders a style attribute', () => {
  const files = sources(SRC);
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap((file) => inlineStyles(file, fs.readFileSync(file, 'utf8'))), []);
});

test('MAIR-1307 the guard sees a style prop, a style object and leaves Intl style options alone', () => {
  assert.equal(inlineStyles('Probe.tsx', 'const a = <div style={{ width: 1 }} />; const b = <div style={geometry} />;').length, 2);
  assert.equal(inlineStyles('Probe.tsx', 'const a = { className: "x", style: { color: "red" } };').length, 1);
  assert.deepEqual(inlineStyles('probe.ts', "new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });"), []);
});
