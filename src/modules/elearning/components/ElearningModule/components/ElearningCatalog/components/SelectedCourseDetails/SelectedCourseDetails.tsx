import { Play, RotateCcw, Users } from 'lucide-react';
import { Alert, Body, Button, DescriptionList, Modal, Overline, Rating, StatusPill, Tag, Text } from '@mairie360/lib-components/primitives';

import { CourseChapterOutline } from './components/CourseChapterOutline';
import { CourseProgressCard } from './components/CourseProgressCard';
import { getElearningRatingAverage } from '../../course-rating';
import { getInitialChapter, normalizeChaptersForProgress } from '../../course-progress';
import { frenchDate, getCourseProgress, getRequirement, inferStatusValue } from '../../catalog-model';
import type { ElearningCourse } from '../../catalog-types';
import type { ElearningCourseDetails } from '../../course-types';

export interface SelectedCourseDetailsProps {
  course: ElearningCourse;
  details: ElearningCourseDetails;
  /** « Commencer » is pending: the dialog cannot be closed meanwhile. */
  starting: boolean;
  startError: string | null;
  onClose: () => void;
  /** « Commencer »: start the course (then open the course screen). */
  onStart?: (course: ElearningCourse) => void;
  /** « Continuer » / « Revoir »: open the course screen at its current chapter. */
  onPlay?: (course: ElearningCourse) => void;
  /** Administrators: « Agents inscrits » opens the learners of the course. */
  onLearners?: (course: ElearningCourse) => void;
}

const primaryAction = (statusValue: string) => (
  statusValue === 'completed' ? { label: 'Revoir', variant: 'outline' as const, tone: 'neutral' as const, icon: RotateCcw }
    : statusValue === 'in-progress' ? { label: 'Continuer', variant: 'solid' as const, tone: 'primary' as const, icon: Play }
      : { label: 'Commencer', variant: 'solid' as const, tone: 'primary' as const, icon: Play }
);

/** MAIR-1382 (artifact `.modal.l`): the sheet is 760 px wide at most. */
const SHEET_WIDTH_CLASS = '!max-w-[760px]';

/**
 * MAIR-1147: the course sheet presents the course and the agent's progress; reading happens on the course screen.
 * Base facts on the left (trainer, duration, level, average rating, deadline, contents), « Votre avancement » on the right.
 * MAIR-1382: the category is the overline of the title, the main action carries its icon, the sheet is 760 px wide.
 */
export const SelectedCourseDetails = ({ course, details, starting, startError, onClose, onStart, onPlay, onLearners }: SelectedCourseDetailsProps) => {
  const chapters = normalizeChaptersForProgress(details.chapters);
  const statusValue = inferStatusValue(course);
  const mandatory = getRequirement(course) === 'mandatory';
  const average = Number(details.rating ?? course.rating) || getElearningRatingAverage(details.ratingDistribution ?? course.ratingDistribution) || 0;
  // « 4,5 (12 avis) » as the BFF words it, else the number of ratings it counts.
  const ratingText = details.ratingLabel ?? (course.ratingCount ? `${course.ratingCount} avis` : undefined);
  const reminded = statusValue !== 'completed' ? frenchDate(course.lastReminderAt) : undefined;
  const next = statusValue === 'completed' ? undefined : getInitialChapter(chapters);
  const action = primaryAction(statusValue);
  const run = statusValue === 'not-started' ? onStart : onPlay ?? onStart;
  const close = () => { if (!starting) onClose(); };

  return (
    <Modal
      open
      size="l"
      className={SHEET_WIDTH_CLASS}
      title={course.category ? (
        <>
          {/* MAIR-1382: the category as the sheet's overline; the body names it for assistive technology. */}
          <Overline aria-hidden="true" className="mb-0.5 block">{course.category}</Overline>
          {details.title || course.title}
        </>
      ) : details.title || course.title}
      onClose={close}
      closeLabel="Fermer le détail du cours"
      closeOnBackdrop={!starting}
      aria-busy={starting}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" tone="neutral" label="Fermer" onClick={close} disabled={starting} />
          {run ? <Button variant={action.variant} tone={action.tone} icon={action.icon} label={action.label} loading={starting} onClick={() => run(course)} /> : null}
        </div>
      )}
    >
      <div className="flex flex-col gap-[18px]">
        {course.category ? <p className="sr-only">Catégorie : {course.category}</p> : null}
        {onLearners ? (
          <div>
            <Button variant="outline" tone="neutral" icon={Users} label="Agents inscrits" disabled={starting} onClick={() => onLearners(course)} />
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <StatusPill size="s" label={mandatory ? 'Obligatoire' : 'Facultative'} tone={mandatory ? 'danger' : 'neutral'} />
          {course.levelBadge ? <Tag size="s" label={course.levelBadge.label} /> : null}
          {course.source === 'platform' ? <Tag size="s" label="Fournie par Mairie360" /> : null}
        </div>
        {reminded ? (
          <Alert tone="info" title={`Relancé le ${reminded}`} description="Votre administrateur vous rappelle de terminer cette formation obligatoire." />
        ) : null}
        {startError ? <Alert tone="danger" role="alert" title="Impossible de commencer" description={startError} /> : null}
        <Body>{details.description || course.description}</Body>
        {/* MAIR-1382 (artifact `.fiche-grid`): the facts and the contents, then a 300 px « Votre avancement ». */}
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
          <div className="flex min-w-0 flex-col gap-4">
            <DescriptionList
              labelWidth={130}
              items={[
                { id: 'trainer', label: 'Formateur', value: details.instructor ?? course.instructor ?? 'Non renseigné' },
                { id: 'duration', label: 'Durée', value: details.duration ?? course.duration ?? 'Non renseignée' },
                ...(course.levelBadge?.label ? [{ id: 'level', label: 'Niveau', value: course.levelBadge.label }] : []),
                {
                  id: 'rating', label: 'Note moyenne',
                  value: Number.isFinite(average) && average > 0 ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Rating label="Note moyenne" value={average} readOnly size="s" />
                      {ratingText ? <Text as="span" size="s" tone="muted">{ratingText}</Text> : null}
                    </span>
                  ) : 'Pas encore de note',
                },
                { id: 'deadline', label: 'Échéance', value: frenchDate(course.deadline) ?? 'Aucune' },
              ]}
            />
            <CourseChapterOutline chapters={chapters} nextId={statusValue === 'in-progress' ? next?.id : undefined} />
          </div>
          <CourseProgressCard
            statusValue={statusValue}
            progress={getCourseProgress(course)}
            chapters={chapters}
            next={next}
            deadline={course.deadline}
            startedAt={course.startedAt}
            completedAt={course.completedAt}
            unrated={statusValue === 'completed' && details.completionRating?.submitted === false}
          />
        </div>
      </div>
    </Modal>
  );
};
