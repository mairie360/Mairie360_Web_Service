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
// The tile's radius (on the Card), pill height and icon size override the lib defaults: important classes, the CSP
// refuses style attributes (MAIR-1307).
const PILL_CLASS = '!h-[24px]';
const ICON_CLASS = '!size-[14px]';

/** MAIR-1382 (artifact `.tile h3`): 18 px titles on two lines at most, the same height on every tile. */
const TITLE_CLASS = 'text-[length:var(--mairie-text-l)] leading-[1.35] min-h-[calc(var(--mairie-text-l)*1.35*2)]';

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
    <Card className="relative flex h-full flex-col gap-3 p-[18px] !rounded-[12px] transition-shadow hover:shadow-md focus-within:shadow-md" data-course-tile aria-busy={busy || undefined} data-course-id={course.id}>
      <div className="flex items-center justify-between gap-2">
        <Overline className="inline-flex min-w-0 items-center gap-1.5" data-course-category>
          <Icon icon={GraduationCap} size="xs" className={`${ICON_CLASS} shrink-0 text-[var(--mairie-module-training)]`} />
          <span className="truncate">{course.category ?? 'Formation'}</span>
        </Overline>
        <StatusPill size="s" className={PILL_CLASS} label={mandatory ? 'Obligatoire' : 'Facultative'} tone={mandatory ? 'danger' : 'neutral'} />
      </div>
      <h3 className={`font-semibold ${TITLE_CLASS}`}>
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
            <Icon icon={fact.icon} size="xs" className={`${ICON_CLASS} shrink-0`} />
            {fact.text}
          </span>
        ))}
      </Text>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <StatusPill size="s" className={PILL_CLASS} dot label={status.label} tone={status.tone} />
        {/* MAIR-1382: the deadline is muted, and put forward only when it is passed or within 15 days. */}
        <Text size="s" tone={soon ? 'warning' : 'muted'} weight={soon ? 'semibold' : undefined} className="inline-flex items-center gap-1.5 whitespace-nowrap" data-course-deadline>
          <Icon icon={completed ? CircleCheck : Calendar} size="xs" className={`${ICON_CLASS} shrink-0`} />
          {deadlineLine(course, completed)}
        </Text>
      </div>
      {/* MAIR-1382: the 8 px track of the artifact's tiles (`size="m"`), not the thin one. */}
      <ProgressMeter size="s" label="Progression" value={progress} />
      {actions ? <div className="relative z-10 flex justify-end gap-2">{actions}</div> : null}
    </Card>
  );
};
