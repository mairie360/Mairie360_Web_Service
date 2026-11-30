import { frontUrl as configuredFrontUrl, publicOrigin, readFrontUrlsFromEnv, type FrontUrlKey, type FrontUrls } from "@mairie360/lib-components/shared";
import { mountedSections, sectionByUrlKey } from "./sections";

export { FRONT_URL_KEYS, setBrowserFrontUrls } from "@mairie360/lib-components/shared";
export type { FrontUrls, FrontUrlKey } from "@mairie360/lib-components/shared";

/** Public origin of the single front: the page origin in the browser, `MAIRIE360_FRONT_URL` on the server. */
function singleFrontOrigin(): string | undefined {
  if (typeof window !== "undefined") {
    // The origin of the page; from its address when the location exposes no `origin` of its own.
    const origin = window.location?.origin || publicOrigin(window.location?.href);
    if (origin) return origin;
  }
  return publicOrigin(process.env.MAIRIE360_FRONT_URL) || undefined;
}

/**
 * Resolves a front URL when it is used. A section mounted in this front answers on its own route of the
 * single origin, whatever `*_FRONT_URL` still says; Login and the sections not mounted yet keep their
 * configured URL.
 */
export function frontUrl(key: FrontUrlKey): string | undefined {
  const section = sectionByUrlKey(key);
  if (!section?.mounted) return configuredFrontUrl(key);
  const origin = singleFrontOrigin();
  return origin ? new URL(section.route, origin).href : undefined;
}

/** Server only: the front URLs handed to the browser, with the mounted sections on the single origin. */
export function readFrontUrls(): FrontUrls {
  const urls: FrontUrls = { ...readFrontUrlsFromEnv() };
  const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
  for (const section of mountedSections()) {
    if (origin) urls[section.urlKey] = new URL(section.route, origin).href;
    else delete urls[section.urlKey];
  }
  return urls;
}
