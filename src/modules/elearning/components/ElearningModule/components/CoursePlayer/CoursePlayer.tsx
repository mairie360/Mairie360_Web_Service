'use client';

import React from 'react';
import { ArrowLeft, ArrowRight, Check, Flag } from 'lucide-react';
import { AppShell } from '@mairie360/lib-components/shell';
import { Button, Caption, ProgressMeter, StatusPill, Text, useToast } from '@mairie360/lib-components/primitives';

import { CourseEndScreen } from './components/CourseEndScreen';
import { PlayerChapter } from './components/PlayerChapter';
import { PlayerSummary } from './components/PlayerSummary';
import {
  completeContent,
  getChapterContents,
  getDisplayedProgress,
  getElearningCourseProgressSummary,
  getInitialChapter,
  isCourseCompleted,
  isRequiredContent,
  normalizeChaptersForProgress,
  type ElearningCourse,
  type ElearningCourseChapter,
  type ElearningCourseContentCompletePayload,
  type ElearningCourseContentItem,
  type ElearningLearnerActionResult,
} from '../ElearningCatalog';

export interface CoursePlayerProps {
  course: ElearningCourse;
  /** « Quitter la formation » / « Retour au catalogue ». */
  onExit: () => void;
  /** `onConfirmed` is called with whether the service now holds the whole chapter as complete. */
  onContentComplete?: (course: ElearningCourse, payload: ElearningCourseContentCompletePayload, onConfirmed?: (chapterCompleted: boolean) => void) => ElearningLearnerActionResult;
  onContentDownload?: (course: ElearningCourse, content: ElearningCourseContentItem) => ElearningLearnerActionResult;
  canCompleteContent?: (course: ElearningCourse, content: ElearningCourseContentItem) => boolean;
  onRatingSubmit?: (course: ElearningCourse, rating: number) => ElearningLearnerActionResult;
  /** « Télécharger l’attestation » of the end screen (MAIR-1149). */
  onCertificateDownload?: (course: ElearningCourse) => ElearningLearnerActionResult;
  review?: React.ReactNode;
}

const confirmedResult = async (result: ElearningLearnerActionResult) => (await result) !== false;

/**
 * MAIR-1148: the course screen, without the application shell (lib AppShell `layout="focus"`): bar with « Quitter la
 * formation » and the progress, « Sommaire », the current chapter, and the chapter actions in the footer. Progress only
 * moves on the service's confirmation (the course props); a refused action changes nothing.
 */
export const CoursePlayer = ({ course, onExit, onContentComplete, onContentDownload, canCompleteContent, onRatingSubmit, onCertificateDownload, review }: CoursePlayerProps) => {
  const toast = useToast();
  const chapters: ElearningCourseChapter[] = React.useMemo(() => normalizeChaptersForProgress(course.details?.chapters ?? []), [course.details?.chapters]);
  const [currentId, setCurrentId] = React.useState(() => getInitialChapter(chapters)?.id);
  const [busy, setBusy] = React.useState(false);
  const [downloadingId, setDownloadingId] = React.useState<string>();
  const [finished, setFinished] = React.useState(false);
  const pending = React.useRef(false);
  // A download cancelled because the learner left the screen (browser Back) is no failure to report.
  const mounted = React.useRef(true);
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const index = Math.max(0, chapters.findIndex(chapter => chapter.id === currentId));
  const chapter = chapters[index];
  const summary = getElearningCourseProgressSummary(chapters);
  const last = index === chapters.length - 1;
  // The confirmed progress of the service wins over the one the chapters imply.
  const progress = getDisplayedProgress(course.details?.progress ?? course.progress, chapters) ?? 0;
  // The confirmed completion of the service counts too: a chapter without required contents can still be done.
  // Only the service's own progress: the rounded value the chapters imply reads 100 % with one content of 200 left.
  const completed = summary.completed || isCourseCompleted(course.details?.completed, course.details?.progress ?? course.progress, chapters);
  // MAIR-1405 (F54): the service completes a chapter only once the previous ones are completed.
  const locked = chapters.slice(0, index).some(previous => !previous.completed);
  const remaining = chapter ? getChapterContents(chapter).filter(item => !item.completed && isRequiredContent(item)) : [];

  React.useEffect(() => {
    if (typeof document === 'undefined' || typeof document.title !== 'string') return;
    const previous = document.title;
    document.title = `${course.title} | Formation`;
    return () => { document.title = previous; };
  }, [course.title]);

  // One learner request at a time: a pending one locks every action of the screen.
  const run = async (action: () => Promise<boolean>) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try { return await action(); } finally { pending.current = false; setBusy(false); }
  };

  const completeOne = async (working: ElearningCourseChapter[], chapterId: string, content: ElearningCourseContentItem, onConfirmed: (chapterCompleted: boolean) => void) => {
    const completion = completeContent(working, chapterId, content.id);
    if (!completion.chapter || !completion.content || completion.wasAlreadyCompleted || !onContentComplete) return { ok: true, chapters: completion.chapters };
    const payload = { ...getElearningCourseProgressSummary(completion.chapters), chapter: completion.chapter, content: completion.content };
    try {
      return { ok: await confirmedResult(onContentComplete(course, payload, onConfirmed)), chapters: completion.chapters };
    } catch {
      return { ok: false, chapters: working };
    }
  };

  /**
   * « Marquer le chapitre comme non terminé »: the learner ticked the chapter by mistake. Progress is kept per chapter, so one
   * content of the chapter is sent with `completed: false` and the service un-completes the whole chapter (only it:
   * the following chapters keep their state). The screen moves once the service confirmed.
   */
  const uncompleteChapter = () => {
    const content = chapter ? getChapterContents(chapter)[0] : undefined;
    if (!chapter || !content || !onContentComplete) return;
    void run(async () => {
      const unticked = chapters.map(item => item.id !== chapter.id ? item : {
        ...item,
        completed: false,
        contents: getChapterContents(item).map(entry => ({ ...entry, completed: false })),
      });
      const payload = {
        ...getElearningCourseProgressSummary(unticked),
        chapter: { ...chapter, completed: false },
        content: { ...content, completed: false },
      };
      try {
        const ok = await confirmedResult(onContentComplete(course, payload));
        if (ok && mounted.current) setFinished(false);
        return ok;
      } catch {
        return false;
      }
    });
  };

  /**
   * « Marquer le chapitre comme terminé »: the contents of the chapter still to do, one after the other (MAIR-925),
   * until the service says the chapter is complete.
   * MAIR-1506: the only completion control of the screen, since the service keeps the progress per chapter.
   */
  const completeChapter = () => {
    if (!chapter) return;
    void run(async () => {
      let working = chapters;
      const service = { chapterCompleted: false };
      for (const content of remaining) {
        if (canCompleteContent && !canCompleteContent(course, content)) continue;
        // Sequential on purpose: each completion is confirmed before the next one is sent.
        const result = await completeOne(working, chapter.id, content, value => { service.chapterCompleted = value; }); // eslint-disable-line no-await-in-loop
        if (!result.ok) return false;
        // The service keeps the progress per chapter: one content completes it. Sending the others would announce the chapter
        // again, or report a failure on a chapter that is done.
        if (service.chapterCompleted) return true;
        working = result.chapters;
      }
      return true;
    });
  };

  const download = (content: ElearningCourseContentItem) => {
    if (!onContentDownload) return;
    setDownloadingId(content.id);
    void run(async () => {
      try {
        const ok = await confirmedResult(onContentDownload(course, content));
        if (!mounted.current) return ok;
        if (ok) toast.success('Le support s’ouvre dans un nouvel onglet.', { title: 'Support ouvert' });
        else toast.error('L’ouverture du support n’a pas été confirmée.', { title: 'Ouverture impossible' });
        return ok;
      } catch (reason) {
        if (!mounted.current) return false;
        toast.error(reason instanceof Error ? reason.message : 'L’ouverture du support a échoué.', { title: 'Ouverture impossible' });
        return false;
      } finally { setDownloadingId(undefined); }
    });
  };

  const exit = () => { if (!pending.current) onExit(); };

  // MAIR-1382 (artifact `.focus-bar`): « Quitter la formation » after its arrow, the 700 title, « Progression » with
  // « 2 / 5 · 40 % » on its right over the 8 px track.
  const bar = (
    <div className="flex w-full flex-wrap items-center gap-3.5 px-4 py-2">
      <Button variant="ghost" tone="neutral" icon={ArrowLeft} label="Quitter la formation" onClick={exit} disabled={busy} />
      <div className="flex min-w-0 flex-1 flex-col leading-tight">
        {course.category ? <Caption>{course.category}</Caption> : null}
        <h1 className="truncate text-[length:var(--mairie-text-m)] font-bold">{course.title}</h1>
      </div>
      <div className="relative w-full sm:w-60" data-player-progress>
        <ProgressMeter size="s" label="Progression" value={progress} showValue={false} />
        <Text as="span" size="s" tone="muted" className="absolute right-0 top-0 tabular-nums">
          {summary.completedChapters} / {chapters.length} · {Math.round(progress)} %
        </Text>
      </div>
    </div>
  );

  if (finished || !chapter) {
    return (
      <AppShell layout="focus" hrefs={{}} bar={bar}>
        {finished ? (
          <CourseEndScreen
            title={course.title}
            chapterCount={chapters.length}
            rating={course.details?.completionRating}
            onRatingSubmit={onRatingSubmit ? rating => onRatingSubmit(course, rating) : undefined}
            review={review}
            onDownloadCertificate={onCertificateDownload ? () => onCertificateDownload(course) : undefined}
            onBackToCatalog={onExit}
          />
        ) : <Text className="p-6">Aucun chapitre disponible pour cette formation.</Text>}
      </AppShell>
    );
  }

  // RGAA 12.6: the chapter actions and « Chapitre terminé » sit in a named landmark, not loose after the main area.
  // MAIR-1382 (artifact `.focus-foot`): « Précédent » alone on the left; « Marquer le chapitre comme terminé » (main action) and
  // « Suivant » (outlined until the chapter is done) on the right, each with its icon.
  const footer = (
    <div role="region" aria-label="Actions du chapitre" className="flex w-full flex-wrap items-center gap-2.5 px-4 py-3">
      <Button variant="outline" tone="neutral" icon={ArrowLeft} label="Précédent" disabled={index === 0 || busy} onClick={() => setCurrentId(chapters[index - 1]?.id)} />
      <span className="flex-1" />
      {locked && !chapter.completed && <Text role="status" className="text-sm text-[var(--mairie-text-muted)]">Terminez d’abord les chapitres précédents pour valider celui-ci.</Text>}
      {chapter.completed ? (
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill dot tone="success" label="Chapitre terminé" />
          {onContentComplete && getChapterContents(chapter).length > 0 ? (
            <Button variant="outline" tone="neutral" label="Marquer le chapitre comme non terminé" disabled={busy} onClick={uncompleteChapter} />
          ) : null}
        </div>
      ) : (
        <Button icon={Check} label="Marquer le chapitre comme terminé" loading={busy && !downloadingId} disabled={!onContentComplete || busy || locked || remaining.length === 0} onClick={completeChapter} />
      )}
      {last ? (
        <Button variant={chapter.completed ? 'solid' : 'outline'} tone={chapter.completed ? 'primary' : 'neutral'} icon={Flag} iconPosition="end"
          label="Terminer" disabled={!completed || busy} onClick={() => setFinished(true)} />
      ) : (
        <Button variant={chapter.completed ? 'solid' : 'outline'} tone={chapter.completed ? 'primary' : 'neutral'} icon={ArrowRight} iconPosition="end"
          label="Suivant" disabled={busy} onClick={() => setCurrentId(chapters[index + 1]?.id)} />
      )}
    </div>
  );

  return (
    <AppShell
      layout="focus"
      hrefs={{}}
      bar={bar}
      aside={<PlayerSummary chapters={chapters} currentId={chapter.id} busy={busy} onSelect={setCurrentId} />}
      footer={footer}
    >
      <PlayerChapter
        chapter={chapter}
        index={index}
        count={chapters.length}
        busy={busy}
        downloadingId={downloadingId}
        onDownload={onContentDownload ? download : undefined}
      />
    </AppShell>
  );
};
