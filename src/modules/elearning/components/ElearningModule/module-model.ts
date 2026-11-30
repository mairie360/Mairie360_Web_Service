'use client';

import type { ComponentProps } from "react";

import type { ElearningCatalog } from './components/ElearningCatalog';
import type { ElearningCatalogResponse } from '../../lib/elearning-api';
import { parseFrontUrl } from '@mairie360/lib-components/shared';
import { frontUrl } from '@/lib/front-urls';
import { settingsProfileUrl } from '@/lib/settings-profile';
import { withCategoryReset } from '../../features/elearning/catalogFilters';

type CatalogProps = ComponentProps<typeof ElearningCatalog>;
export type CatalogCourse = CatalogProps["courses"][number];
export type { ElearningCourseContentCompletePayload as ContentCompletePayload } from "./components/ElearningCatalog";
type Catalog = ElearningCatalogResponse["catalog"];
interface FilterOption { value: string; label: string; disabled?: boolean }

/** The BFF no longer requires `chapters[].duration`; the reader shows an empty one instead. */
export function withChapterDurations(courses: Catalog["courses"]): CatalogCourse[] {
  return courses.map((course) =>
    course.details
      ? {
          ...course,
          details: {
            ...course.details,
            chapters: course.details.chapters.map((chapter) => ({ ...chapter, duration: chapter.duration ?? "" })),
          },
        }
      : course,
  ) as CatalogCourse[];
}

const distinctOptions = (values: Array<string | undefined>): FilterOption[] =>
  Array.from(new Set(values.filter((value): value is string => Boolean(value)))).map(value => ({ value, label: value }));

/** The BFF categories with "all", else the categories of the loaded courses. */
export const categoryOptionsFor = (catalog: Catalog | undefined, courses: CatalogCourse[]): FilterOption[] =>
  withCategoryReset(catalog?.categories) ?? [{ value: 'all', label: 'Toutes les catégories' }, ...distinctOptions(courses.map(course => course.category))];

/** MAIR-1145: the status and requirement filters the URL may carry. */
export const STATUS_FILTERS: FilterOption[] = ['all', 'to-finish', 'not-started', 'in-progress', 'completed'].map(value => ({ value, label: value }));
export const REQUIREMENT_FILTERS: FilterOption[] = ['all', 'mandatory', 'optional'].map(value => ({ value, label: value }));
/** MAIR-1150: the origin filter of the administrator. */
export const SOURCE_FILTERS: FilterOption[] = ['all', 'internal', 'platform'].map(value => ({ value, label: value }));

/** A filter from the URL counts only when it is an enabled option; otherwise "all". */
export const offeredFilter = (options: FilterOption[], value: string) =>
  options.some(option => option.value === value && !option.disabled) ? value : 'all';

/** Routes of the section: the catalog inside the shared shell, and the course screen, a focused task outside it. */
export const CATALOG_ROUTE = '/e-learning';
export const COURSE_ROUTE = '/e-learning/lecture';
/** The course screen of `courseId`, keeping the filters of the catalogue (`search`) for the way back. */
export function courseHref(courseId: string, search = '') {
  const params = new URLSearchParams(search);
  params.set('play', courseId);
  return `${COURSE_ROUTE}?${params}`;
}
/** The catalogue a course screen goes back to: the same address without the course. */
export function catalogHref(search = '') {
  const params = new URLSearchParams(search);
  params.delete('play');
  const query = params.toString();
  return query ? `${CATALOG_ROUTE}?${query}` : CATALOG_ROUTE;
}

/** MAIR-920: one action outcome, shown once as a toast. */
export interface CatalogFeedback {
  id: number;
  tone: 'success' | 'danger' | 'info' | 'warning';
  title: string;
  message?: string;
}

/** MAIR-1142: the page title is « E-learning »; its subtitle depends on the role. */
export const PAGE_TITLE = 'E-learning';
export const pageSubtitle = (isAdmin: boolean | undefined) =>
  isAdmin ? 'Pilotez les formations proposées aux agents de la commune.' : 'Développez vos compétences à votre rythme.';
