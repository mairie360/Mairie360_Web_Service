"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { SECTIONS } from "./sections";

/** Whether a pathname is a page of a section (`/`, `/projets`, `/projets/…`), not a proxied BFF path or a file. */
export function isSectionPath(pathname: string): boolean {
  return pathname === "/" || SECTIONS.some((section) => section.route !== "/" && (pathname === section.route || pathname.startsWith(`${section.route}/`)));
}

/**
 * The client route of a destination that is a section of this front (`/projets?project=4`), from a URL relative
 * to the page (`page`) or absolute on its origin; `null` for another origin, a non-section path, an anchor of the
 * page itself (`#contenu`) or an unusable value.
 */
export function sectionRoute(href: string | null | undefined, page: string): string | null {
  // A fragment-only href (`#contenu`, even a bare `#`) stays on the page: the browser handles it.
  if (!href || href.startsWith("#")) return null;
  let url: URL;
  let current: URL;
  try {
    current = new URL(page);
    url = new URL(href, current);
  } catch {
    return null;
  }
  if (url.origin !== current.origin || !isSectionPath(url.pathname)) return null;
  if (url.hash && url.pathname === current.pathname && url.search === current.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

const pageUrl = () => window.location.href;

/**
 * Opens a destination from a script: a section of this front goes through the client router, so the shared shell
 * stays in place; anything else (Login, another origin) is a full page navigation. Nothing happens without a destination.
 */
export function useSectionNavigation() {
  const router = useRouter();
  return useCallback((href: string | null | undefined) => {
    if (!href) return;
    const route = sectionRoute(href, pageUrl());
    if (route) router.push(route);
    else window.location.assign(href);
  }, [router]);
}

/**
 * The client route of a click on a link to a section, or `null` when the browser must handle it: a modified or
 * non-primary click, a link opening elsewhere (`target`, `download`), another origin, a non-section path, or a
 * click a component already handled.
 */
export function sectionLinkRoute(event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented" | "target">, page: string): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const target = event.target as { closest?: (selector: string) => Element | null } | null;
  const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
  if (!anchor) return null;
  const opensElsewhere = anchor.getAttribute("target");
  if ((opensElsewhere && opensElsewhere !== "_self") || anchor.hasAttribute("download")) return null;
  return sectionRoute(anchor.getAttribute("href"), page);
}
