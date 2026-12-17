import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { baseStyles } from "./base-styles";
import { resetNavigation } from "./next-navigation";

afterEach(() => {
  cleanup();
  resetNavigation();
  // A section writes its state into the history (`?project=…&tab=…`): each test starts from `/`.
  window.history.replaceState(null, "", "/");
});

// Component visibility includes consumer styling; geometry is checked in the browser.
const consumerStyles = document.createElement("style");
consumerStyles.textContent = baseStyles(readFileSync(createRequire(import.meta.url).resolve("@mairie360/lib-components/styles.css"), "utf8") + "\n" + readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8"));
document.head.append(consumerStyles);
document.body.classList.add("mairie-ui");

// The lib writes a live region's message on the next animation frame, once the region is in the page (RGAA 7.5;
// its own tests check that deferral). These tests read the page once it has settled, so the frame runs at once,
// inside the act() of the render or the event. A frame requested from that frame (an animation loop) is left to
// jsdom, so nothing recurses.
const nextFrame = globalThis.requestAnimationFrame.bind(globalThis);
let inFrame = false;
globalThis.requestAnimationFrame = window.requestAnimationFrame = (callback) => {
  if (inFrame) return nextFrame(callback);
  inFrame = true;
  try { callback(performance.now()); } finally { inFrame = false; }
  return 0;
};

// MAIR-1399: the shell reads the badge of the bell and opens its stream on every page. The page tests do not script
// the single BFF for it: the shared port answers an empty bell and keeps its stream closed. The tests of the bell pass
// their own port to AppFrame, and `src/lib/notifications` tests the real one.
vi.mock("@/lib/notifications/use-notifications", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    bffNotificationPort: {
      list: async () => [],
      unreadCount: async () => 0,
      consume: async () => undefined,
      consumeAll: async () => undefined,
      stream: ({ signal }) => new Promise((resolve) => signal.addEventListener("abort", () => resolve("aborted"), { once: true })),
    },
  };
});
