import type { FrontUrlKey } from '@mairie360/lib-components/shared';

/**
 * The route sections of the single front, in navigation order. `id` is the entry of the shared shell
 * (`activeItem`, `hrefs`), `route` the page of the section, `urlKey` the front URL the former dedicated
 * front was reached by. A section that is not `mounted` yet is still served by its former front: its
 * destination stays the configured `*_FRONT_URL`.
 */
export interface Section {
  id: 'dashboard' | 'projects' | 'calendar' | 'messages' | 'training' | 'settings' | 'admin';
  route: string;
  urlKey: FrontUrlKey;
  /** Document title of the section (« <title> | Mairie360 »). */
  title: string;
  /** Class of the shell while the section is shown: the section's own layout rules hang on it. */
  shellClassName: string;
  /** `fill` for a full-height section whose own panels scroll (the messaging); the page scrolls otherwise. */
  mainLayout?: 'fill';
  /** A focused task of the section (the course screen), rendered without the shell: its own header and main area. */
  focusRoute?: string;
  mounted: boolean;
}

export const SECTIONS: readonly Section[] = [
  { id: 'dashboard', route: '/', urlKey: 'DASHBOARD_FRONT_URL', title: 'Tableau de bord', shellClassName: 'dashboard-app-shell', mounted: true },
  { id: 'projects', route: '/projets', urlKey: 'PROJECT_FRONT_URL', title: 'Projets', shellClassName: 'projects-app-shell', mounted: true },
  { id: 'calendar', route: '/calendrier', urlKey: 'CALENDAR_FRONT_URL', title: 'Calendrier', shellClassName: 'calendar-app-shell', mounted: true },
  { id: 'messages', route: '/messagerie', urlKey: 'MESSAGE_FRONT_URL', title: 'Messagerie', shellClassName: 'messages-app-shell', mainLayout: 'fill', mounted: true },
  { id: 'training', route: '/e-learning', urlKey: 'ELEARNING_FRONT_URL', title: 'E-learning', shellClassName: 'training-app-shell', focusRoute: '/e-learning/lecture', mounted: true },
  { id: 'settings', route: '/parametres', urlKey: 'SETTINGS_FRONT_URL', title: 'Paramètres', shellClassName: 'settings-app-shell', mounted: false },
  { id: 'admin', route: '/administration', urlKey: 'ADMINISTRATION_FRONT_URL', title: 'Administration', shellClassName: 'admin-app-shell', mounted: false },
];

export const mountedSections = () => SECTIONS.filter((section) => section.mounted);

export const sectionByUrlKey = (key: FrontUrlKey) => SECTIONS.find((section) => section.urlKey === key);

/** The mounted section a pathname belongs to (`/projets/…` → projects); the dashboard for anything else. */
export function sectionForPath(pathname: string | null | undefined): Section {
  const path = pathname || '/';
  const match = mountedSections().find((section) => section.route !== '/' && (path === section.route || path.startsWith(`${section.route}/`)));
  return match ?? SECTIONS[0];
}

/** Whether a pathname is a focused task of a mounted section, which the root layout renders without the shell. */
export function isFocusPath(pathname: string | null | undefined): boolean {
  const path = pathname || '/';
  return mountedSections().some((section) => section.focusRoute !== undefined && (path === section.focusRoute || path.startsWith(`${section.focusRoute}/`)));
}
