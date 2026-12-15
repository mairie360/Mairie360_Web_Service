import { CirclePlay, History, Play, Sparkles } from 'lucide-react';
import { Button, Caption, Card, Icon, Overline, ProgressMeter, Text } from '@mairie360/lib-components/primitives';

import type { ResumeSuggestion } from '../../catalog-model';
import type { ElearningCourse } from '../../catalog-types';
import { contentTypeIcons, contentTypeLabels } from '../../content-types';
import { getChapterContents } from '../../course-progress';

export interface ResumeCardProps {
  suggestion: ResumeSuggestion;
  /** The course of the suggestion is starting (« Commencer »). */
  busy: boolean;
  /** « Reprendre » / « Commencer »: open the course screen at its current chapter. */
  onResume: (course: ElearningCourse) => void;
  /** « Voir la fiche ». */
  onShowDetails: (course: ElearningCourse) => void;
}

/** MAIR-1382 (artifact `.resume`): 16 px radius and padding, a 200 px media column, then the text, then the actions. */
const CARD_STYLE = { borderRadius: 16 } as const;

/** « Vidéo · 25 min »: the type of the chapter's main content and its duration, under the media icon. */
const mediaOf = (suggestion: ResumeSuggestion) => {
  const content = suggestion.chapter ? getChapterContents(suggestion.chapter)[0] : undefined;
  const caption = [content ? contentTypeLabels[content.type] : undefined, suggestion.chapter?.duration || content?.duration].filter(Boolean).join(' · ');
  return { icon: content ? contentTypeIcons[content.type] : CirclePlay, caption };
};

/**
 * MAIR-1143: « Reprendre où vous en étiez » at the top of the agent's page, or, with nothing in progress,
 * « À commencer en priorité » (the next mandatory course not started, nearest deadline first).
 * MAIR-1382: the artifact's layout: kicker with its icon, « Catégorie · Dernière activité · à terminer avant le »
 * (the deadline put forward only when it is close), the chapter to follow, « Progression » with
 * « 2 / 5 chapitres · 40 % » on the right.
 */
export const ResumeCard = ({ suggestion, busy, onResume, onShowDetails }: ResumeCardProps) => {
  const { course, kind, chapterIndex, chapterCount, chapterTitle, completedChapters, progress, lastActivity, deadline, deadlineSoon } = suggestion;
  const resume = kind === 'resume';
  const media = mediaOf(suggestion);
  const when = resume ? (lastActivity ? `Dernière activité ${lastActivity}` : undefined) : 'Formation obligatoire à commencer';
  const facts = [course.category, when].filter(Boolean).join(' · ');
  return (
    <Card aria-labelledby="elearning-resume-title" data-resume-card style={CARD_STYLE}
      className="grid grid-cols-1 items-center gap-5 p-[16px] md:grid-cols-[200px_minmax(0,1fr)_auto]">
      <div aria-hidden="true" data-resume-media
        className="hidden min-h-[120px] flex-col items-center justify-center gap-2 self-stretch rounded-[var(--mairie-radius-l)] bg-[var(--mairie-neutral-action)] text-[var(--mairie-on-neutral)] md:flex">
        <Icon icon={media.icon} size="xl" className="text-[var(--mairie-action-background)]" />
        {media.caption ? <Caption tone="inverse">{media.caption}</Caption> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <Overline tone="primary" className="inline-flex items-center gap-1.5">
          <Icon icon={resume ? History : Sparkles} size="xs" />
          {resume ? 'Reprendre où vous en étiez' : 'À commencer en priorité'}
        </Overline>
        <Text as="h2" id="elearning-resume-title" size="xl" weight="semibold">{course.title}</Text>
        <Text size="s" tone="muted" data-resume-facts>
          {facts}
          {deadline ? (
            <>
              {facts ? ' · ' : ''}
              <Text as="span" size="s" tone={deadlineSoon ? 'warning' : 'muted'} weight={deadlineSoon ? 'semibold' : undefined}>à terminer avant le {deadline}</Text>
            </>
          ) : null}
        </Text>
        {chapterTitle ? (
          <Text size="s" className="flex items-center gap-2">
            <Icon icon={CirclePlay} size="s" className="shrink-0 text-[var(--mairie-accent)]" />
            <span>Chapitre {chapterIndex} sur {chapterCount} · <strong className="font-semibold">{chapterTitle}</strong></span>
          </Text>
        ) : null}
        <div className="relative max-w-[460px]" data-resume-progress>
          <ProgressMeter label="Progression" value={progress} showValue={false} />
          <Text as="span" size="s" tone="muted" className="absolute right-0 top-0 tabular-nums">
            {completedChapters} / {chapterCount} chapitres · {Math.round(progress)} %
          </Text>
        </div>
      </div>
      <div className="flex flex-row flex-wrap gap-1.5 md:flex-col md:items-stretch">
        <Button size="l" icon={Play} label={resume ? 'Reprendre' : 'Commencer'} loading={busy} onClick={() => onResume(course)} />
        <Button variant="ghost" tone="neutral" label="Voir la fiche" onClick={() => onShowDetails(course)} disabled={busy} />
      </div>
    </Card>
  );
};
