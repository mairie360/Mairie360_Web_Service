import type { FrontUrlKey } from '@mairie360/lib-components/shared';

/**
 * The route sections of the single front, in navigation order. `id` is the entry of the shared shell
 * (`activeItem`, `hrefs`), `route` the page of the section, `urlKey` the front URL the former dedicated
 * front was reached by: a link a deployment still builds from that `*_FRONT_URL` resolves to `route` on the
 * single origin (`src/lib/front-urls.ts`).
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
}

export const SECTIONS: readonly Section[] = [
  { id: 'dashboard', route: '/', urlKey: 'DASHBOARD_FRONT_URL', title: 'Tableau de bord', shellClassName: 'dashboard-app-shell' },
  { id: 'projects', route: '/projets', urlKey: 'PROJECT_FRONT_URL', title: 'Projets', shellClassName: 'projects-app-shell' },
  { id: 'calendar', route: '/calendrier', urlKey: 'CALENDAR_FRONT_URL', title: 'Calendrier', shellClassName: 'calendar-app-shell' },
  { id: 'messages', route: '/messagerie', urlKey: 'MESSAGE_FRONT_URL', title: 'Messagerie', shellClassName: 'messages-app-shell', mainLayout: 'fill' },
  { id: 'training', route: '/e-learning', urlKey: 'ELEARNING_FRONT_URL', title: 'E-learning', shellClassName: 'training-app-shell', focusRoute: '/e-learning/lecture' },
  { id: 'settings', route: '/parametres', urlKey: 'SETTINGS_FRONT_URL', title: 'Paramètres', shellClassName: 'settings-app-shell' },
  { id: 'admin', route: '/administration', urlKey: 'ADMINISTRATION_FRONT_URL', title: 'Administration', shellClassName: 'admin-app-shell' },
];

/** MAIR-1506 (F19): « Mes tâches », the page of the projects section the dashboard opens with « Voir les tâches ». */
export const MY_TASKS_ROUTE = '/projets/mes-taches';

export const sectionByUrlKey = (key: FrontUrlKey) => SECTIONS.find((section) => section.urlKey === key);

/** The section a pathname belongs to (`/projets/…` → projects); the dashboard for anything else. */
export function sectionForPath(pathname: string | null | undefined): Section {
  const path = pathname || '/';
  const match = SECTIONS.find((section) => section.route !== '/' && (path === section.route || path.startsWith(`${section.route}/`)));
  return match ?? SECTIONS[0];
}

/** Whether a pathname is a focused task of a section, which the root layout renders without the shell. */
export function isFocusPath(pathname: string | null | undefined): boolean {
  const path = pathname || '/';
  return SECTIONS.some((section) => section.focusRoute !== undefined && (path === section.focusRoute || path.startsWith(`${section.focusRoute}/`)));
}
