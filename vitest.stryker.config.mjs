import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mjs";

// Under Stryker, Vite loads postcss.config.mjs itself and refuses the plugin names Next.js accepts.
export default mergeConfig(base, defineConfig({ css: { postcss: {} } }));
