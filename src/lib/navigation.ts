import { frontUrl, type FrontUrlKey } from "@/lib/front-urls";
import { SECTIONS, type Section } from "@/lib/sections";

export function validatedFrontHref(input: string | undefined): string | undefined {
  const value = input?.trim();
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      return undefined;
    }
    return url.href;
  } catch {
    return undefined;
  }
}

function configuredFrontUrl(key: FrontUrlKey): string | undefined {
  return validatedFrontHref(frontUrl(key));
}

export function getLoginFrontHref() {
  return configuredFrontUrl("LOGIN_FRONT_URL");
}

/**
 * Destinations of the shell. A section mounted in this front is a relative route, which the shell hands to
 * the client router; the others are the configured, validated URLs of their former fronts.
 */
export function getActiveFrontHrefs() {
  const href = (id: Section["id"]) => {
    const section = SECTIONS.find((entry) => entry.id === id)!;
    return section.mounted ? section.route : configuredFrontUrl(section.urlKey);
  };
  const settings = href("settings");
  return {
    dashboard: href("dashboard"),
    projects: href("projects"),
    messages: href("messages"),
    training: href("training"),
    calendar: href("calendar"),
    admin: href("admin"),
    settings,
    profile: settings,
  };
}
