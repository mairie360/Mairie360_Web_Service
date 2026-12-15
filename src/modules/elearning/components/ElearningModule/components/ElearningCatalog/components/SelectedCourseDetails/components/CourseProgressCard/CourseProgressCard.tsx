import { Alert, Help, ProgressMeter, StatusPill, Text } from '@mairie360/lib-components/primitives';

import { deadlineCountdown, frenchDate, isDeadlineSoon, shortFrenchDate, statusDisplay } from '../../../../catalog-model';
import type { ElearningCourseChapter } from '../../../../course-types';

export interface CourseProgressCardProps {
  statusValue: string;
  progress: number;
  chapters: ElearningCourseChapter[];
  next?: ElearningCourseChapter;
  deadline?: string;
  /** MAIR-1382: « Commencée le » and « Terminée le », when the catalogue knows them. */
  startedAt?: string;
  completedAt?: string;
  /** A finished course the agent has not rated yet. */
  unrated: boolean;
}

/**
 * MAIR-1147: « Votre avancement », whatever the state of the course (not started, in progress, finished).
 * MAIR-1382 (artifact `.progress-box`): a raised framed box, the status and « n / N chapitres », « Progression », then
 * « Commencée le », « Prochain chapitre » (or « Terminée le ») and « Échéance dans 11 jours », put forward when close.
 * « Temps passé » is left out: the catalogue sends no time spent per course.
 */
export const CourseProgressCard = ({ statusValue, progress, chapters, next, deadline, startedAt, completedAt, unrated }: CourseProgressCardProps) => {
  const status = statusDisplay(statusValue);
  const done = chapters.filter(chapter => chapter.completed).length;
  const completed = statusValue === 'completed';
  const nextIndex = next ? chapters.findIndex(chapter => chapter.id === next.id) : -1;
  const soon = !completed && isDeadlineSoon(deadline);
  const countdown = completed ? undefined : deadlineCountdown(deadline);
  type Fact = { id: string; label: string; value?: string; soon?: boolean };
  const facts = ([
    startedAt ? { id: 'started', label: 'Commencée le', value: shortFrenchDate(startedAt) } : undefined,
    completed
      ? (completedAt ? { id: 'completed', label: 'Terminée le', value: shortFrenchDate(completedAt) } : undefined)
      : next ? { id: 'next', label: 'Prochain chapitre', value: `${nextIndex + 1}. ${next.title}` } : undefined,
    countdown ? { id: 'deadline', label: 'Échéance', value: countdown, soon } : undefined,
  ] as Array<Fact | undefined>).filter((fact): fact is Fact => Boolean(fact));
  return (
    <section aria-labelledby="course-progress-title" data-course-progress
      className="flex flex-col gap-3 rounded-[var(--mairie-radius-l)] border border-[var(--mairie-border)] bg-[var(--mairie-surface-raised)] p-[14px]">
      <Text as="h3" id="course-progress-title" size="l" weight="semibold">Votre avancement</Text>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusPill size="s" dot label={status.label} tone={status.tone} />
        <Text as="span" size="xs" tone="muted">{done} / {chapters.length} chapitres</Text>
      </div>
      <ProgressMeter label="Progression" value={progress} />
      {statusValue === 'not-started' ? (
        <Help>Vous n’avez pas encore commencé cette formation.{deadline ? ` Elle est à terminer avant le ${frenchDate(deadline)}.` : ''}</Help>
      ) : (
        <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5" style={{ fontSize: 'var(--mairie-text-s)' }}>
          {facts.map(fact => (
            <div key={fact.id} className="contents">
              <Text as="dt" size="s" tone="muted">{fact.label}</Text>
              <Text as="dd" size="s" className="m-0 text-right" tone={fact.soon ? 'warning' : 'default'} weight={fact.soon ? 'semibold' : undefined}>{fact.value}</Text>
            </div>
          ))}
        </dl>
      )}
      {unrated ? <Alert tone="info" title="Formation non notée" description="Donnez votre avis depuis l’écran de fin." /> : null}
    </section>
  );
};
