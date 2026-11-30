import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import coverageScope from "./scripts/coverage-scope.cjs";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@tests": fileURLToPath(new URL("./tests", import.meta.url)),
      // The App Router context does not exist under jsdom: the tests drive a recording stand-in.
      "next/navigation": fileURLToPath(new URL("./tests/component/next-navigation.js", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/component/server-only.js", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    maxWorkers: 1,
    // The page journeys of a section render its whole tree with the library stylesheet applied: the heaviest ones
    // need more than the 5 s default on a loaded runner.
    testTimeout: 20000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.tsx", ...coverageScope.reactSources],
      exclude: [...coverageScope.serverTsxSources, "src/**/*.test.tsx", "src/**/*.test.jsx"],
      reportsDirectory: "coverage/components",
      reporter: ["text", "lcov", "json-summary"],
      thresholds: { lines: 60, branches: 60, functions: 60, statements: 60, perFile: { lines: 60 } },
    },
    include: ["tests/component/**/*.test.jsx", "tests/component/**/*.test.tsx", "src/**/*.test.tsx", "src/**/*.test.jsx"],
    setupFiles: ["./tests/component/setup.js"],
    clearMocks: true,
  },
});
