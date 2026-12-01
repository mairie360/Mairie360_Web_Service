import { frontUrl } from "@/lib/front-urls";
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

export function getLoginFrontHref() {
  return validatedFrontHref(frontUrl("LOGIN_FRONT_URL"));
}

/**
 * Destinations of the shell: the route of each section on this origin, which the shell hands to the client
 * router, so the shell stays in place between sections. The profile opens the settings.
 */
export function getActiveFrontHrefs() {
  const href = (id: Section["id"]) => SECTIONS.find((entry) => entry.id === id)!.route;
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

/** Destination of a shell entry (`projects`, `calendar`…), or `null` when it has none. */
export function getNavigationHref(page: string) {
  const destinations: Record<string, string | undefined> = getActiveFrontHrefs();
  return destinations[page] ?? null;
}
