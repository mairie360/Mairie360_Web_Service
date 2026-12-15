import { Calendar, CircleCheck, Clock, GraduationCap, List, Signal, type LucideIcon } from 'lucide-react';
import { Card, Icon, Overline, ProgressMeter, StatusPill, Text } from '@mairie360/lib-components/primitives';

import type { ElearningCourse } from '../../../../catalog-types';
import { getCourseProgress, getRequirement, inferStatusValue, isDeadlineSoon, shortFrenchDate, statusDisplay } from '../../../../catalog-model';

export interface ElearningCourseCardProps {
  course: ElearningCourse;
  /** Opens the course sheet; the whole tile is the command (MAIR-1146). */
  onOpen?: () => void;
  /** Only the tile whose course is starting shows it (MAIR-908 C4). */
  busy?: boolean;
  /** Administrator commands rendered above the tile command. */
  actions?: React.ReactNode;
}

/** MAIR-1257 (29/11 pass): the artifact tile, 12 px radius, 18 px padding, 24 px pills and 14 px icons (MAIR-1382: every icon of the tile). */
const TILE_STYLE = { borderRadius: 12 } as const;
const PILL_STYLE = { height: 24 } as const;
const ICON_STYLE = { width: 14, height: 14 } as const;

/** MAIR-1382 (artifact `.tile h3`): 18 px titles on two lines at most, the same height on every tile. */
const TITLE_STYLE = { fontSize: 'var(--mairie-text-l)', lineHeight: 1.35, minHeight: 'calc(var(--mairie-text-l) * 1.35 * 2)' } as const;

/** MAIR-1382 (artifact `.tile .facts`): duration, level and chapters, each after its icon. */
const facts = (course: ElearningCourse): Array<{ id: string; icon: LucideIcon; text: string }> => [
  course.duration ? { id: 'duration', icon: Clock, text: course.duration } : undefined,
  course.levelBadge?.label ? { id: 'level', icon: Signal, text: course.levelBadge.label } : undefined,
  course.chapters !== undefined && course.chapters !== '' ? { id: 'chapters', icon: List, text: `${course.chapters} chapitre${Number(course.chapters) > 1 ? 's' : ''}` } : undefined,
].filter((fact): fact is { id: string; icon: LucideIcon; text: string } => Boolean(fact));

const deadlineLine = (course: ElearningCourse, completed: boolean) => {
  if (completed) return course.completedAt ? `Terminée le ${shortFrenchDate(course.completedAt)}` : 'Formation terminée';
  return course.deadline ? `Avant le ${shortFrenchDate(course.deadline)}` : 'Sans échéance';
};

/**
 * MAIR-908 / MAIR-1146: a light course tile on the lib Card, the same fields in the same order for every course, so
 * that every tile of a row has the same height. The title is the single command: its button stretches over the tile.
 */
export const ElearningCourseCard = ({ course, onOpen, busy = false, actions }: ElearningCourseCardProps) => {
  const statusValue = inferStatusValue(course);
  const status = statusDisplay(statusValue);
  const mandatory = getRequirement(course) === 'mandatory';
  const progress = getCourseProgress(course);
  const completed = statusValue === 'completed';
  const soon = !completed && isDeadlineSoon(course.deadline);
  return (
    <Card className="relative flex h-full flex-col gap-3 p-[18px] transition-shadow hover:shadow-md focus-within:shadow-md" style={TILE_STYLE} data-course-tile aria-busy={busy || undefined} data-course-id={course.id}>
      <div className="flex items-center justify-between gap-2">
        <Overline className="inline-flex min-w-0 items-center gap-1.5" data-course-category>
          <Icon icon={GraduationCap} size="xs" style={ICON_STYLE} className="shrink-0 text-[var(--mairie-module-training)]" />
          <span className="truncate">{course.category ?? 'Formation'}</span>
        </Overline>
        <StatusPill size="s" style={PILL_STYLE} label={mandatory ? 'Obligatoire' : 'Facultative'} tone={mandatory ? 'danger' : 'neutral'} />
      </div>
      <h3 className="font-semibold" style={TITLE_STYLE}>
        {onOpen ? (
          <button type="button" onClick={onOpen} disabled={busy}
            className="line-clamp-2 text-left after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--mairie-accent)]">
            {course.title}
          </button>
        ) : <span className="line-clamp-2">{course.title}</span>}
      </h3>
      <Text as="div" tone="muted" size="s" className="flex min-h-[1.5em] flex-wrap gap-x-3.5 gap-y-1.5" data-course-facts>
        {facts(course).map(fact => (
          <span key={fact.id} className="inline-flex items-center gap-1.5">
            <Icon icon={fact.icon} size="xs" style={ICON_STYLE} className="shrink-0" />
            {fact.text}
          </span>
        ))}
      </Text>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <StatusPill size="s" style={PILL_STYLE} dot label={status.label} tone={status.tone} />
        {/* MAIR-1382: the deadline is muted, and put forward only when it is passed or within 15 days. */}
        <Text size="s" tone={soon ? 'warning' : 'muted'} weight={soon ? 'semibold' : undefined} className="inline-flex items-center gap-1.5 whitespace-nowrap" data-course-deadline>
          <Icon icon={completed ? CircleCheck : Calendar} size="xs" style={ICON_STYLE} className="shrink-0" />
          {deadlineLine(course, completed)}
        </Text>
      </div>
      {/* MAIR-1382: the 8 px track of the artifact's tiles (`size="m"`), not the thin one. */}
      <ProgressMeter label="Progression" value={progress} />
      {actions ? <div className="relative z-10 flex justify-end gap-2">{actions}</div> : null}
    </Card>
  );
};
