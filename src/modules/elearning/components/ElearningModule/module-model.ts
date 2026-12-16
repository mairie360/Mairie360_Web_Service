'use client';

import type { ComponentProps } from "react";

import type { ElearningCatalog } from './components/ElearningCatalog';
import type { ElearningCatalogResponse } from '../../lib/elearning-api';
import { parseFrontUrl } from '@mairie360/lib-components/shared';
import { frontUrl } from '@/lib/front-urls';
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

export { CATALOG_ROUTE, COURSE_ROUTE, catalogHref, courseHref } from '../../lib/course-routes';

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

/** MAIR-1382: the title of the catalogue section, « Catalogue de la commune » for the administrator who manages it. */
export const catalogTitle = (isAdmin: boolean | undefined) => (isAdmin ? 'Catalogue de la commune' : 'Catalogue');
