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
    // MAIR-1215: half the cores (2 workers on the 4 vCPU CI runner). One worker made the phase take 11 min in CI;
    // every core (the default) starves the heaviest form and page journeys of CPU until they time out.
    maxWorkers: "50%",
    // Role queries over the full library stylesheet in jsdom are slow, and slower still under coverage on a CI
    // runner: the heaviest form and page journeys of a section take 20 to 30 s there.
    testTimeout: 60000,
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
