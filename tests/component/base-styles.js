import { createRequire } from "node:module";

const postcss = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("postcss");

/**
 * Only the plain top-level rules of a stylesheet: what the component tests are written against. jsdom has no
 * layout, so geometry and responsive or layered styles are checked in the browser. Since jsdom 31 `@media`,
 * `@layer`, `@supports` and nested rules apply too, which would mix the desktop layout into these checks.
 */
export function baseStyles(css) {
  const parsed = postcss.parse(css);
  parsed.walkAtRules(/^(media|layer|supports)$/, (rule) => {
    if (rule.nodes) rule.remove();
  });
  parsed.walkRules((rule) => {
    rule.each((child) => {
      if (child.type === "rule" || child.type === "atrule") child.remove();
    });
  });
  return parsed.toString();
}
