import { CircleCheck, CirclePlay } from 'lucide-react';
import { Icon, Text } from '@mairie360/lib-components/primitives';

import { contentTypeIcons, contentTypeLabels } from '../../../../content-types';
import { getChapterContents } from '../../../../course-progress';
import type { ElearningCourseChapter } from '../../../../course-types';

export interface CourseChapterOutlineProps {
  chapters: ElearningCourseChapter[];
  /** The next chapter to follow, highlighted. */
  nextId?: string;
}

/** « Vidéo · 25 min »: the type of the chapter's main content and the chapter's duration. */
const chapterFacts = (chapter: ElearningCourseChapter) => {
  const main = getChapterContents(chapter)[0];
  return [main ? contentTypeLabels[main.type] : undefined, chapter.duration || main?.duration].filter(Boolean).join(' · ');
};

/**
 * MAIR-1147: the chapters of the course, the completed ones ticked, the next one highlighted.
 * MAIR-1382 (artifact `.chap-list`): « Contenu · 5 chapitres », a framed list, each chapter after the icon of its type,
 * its type and duration on the right.
 */
export const CourseChapterOutline = ({ chapters, nextId }: CourseChapterOutlineProps) => (
  <section aria-labelledby="course-chapters-title" className="flex flex-col gap-2">
    <Text as="h3" id="course-chapters-title" size="l" weight="semibold">
      Contenu · {chapters.length} chapitre{chapters.length > 1 ? 's' : ''}
    </Text>
    {chapters.length === 0 ? <Text tone="muted" size="s">Aucun chapitre disponible.</Text> : (
      <ol className="overflow-hidden rounded-[10px] border border-[var(--mairie-border)]" data-chapter-outline>
        {chapters.map((chapter, index) => {
          const next = chapter.id === nextId;
          const main = getChapterContents(chapter)[0];
          const facts = chapterFacts(chapter);
          return (
            <li key={chapter.id} aria-current={next ? 'step' : undefined}
              className={`flex items-center gap-2.5 border-t border-[var(--mairie-border)] px-3 py-[9px] first:border-t-0 ${next ? 'bg-[var(--mairie-accent-surface)] font-[550]' : ''}`}>
              <Icon icon={chapter.completed ? CircleCheck : main ? contentTypeIcons[main.type] : CirclePlay} size="s"
                label={chapter.completed ? 'Terminé' : next ? 'Prochain chapitre' : undefined}
                className={chapter.completed ? 'text-[var(--mairie-success-text)]' : 'text-[var(--mairie-muted)]'} />
              <Text as="span" size="s" className="min-w-0 break-words">{index + 1}. {chapter.title}</Text>
              {facts ? <Text as="span" size="s" tone="muted" className="ml-auto whitespace-nowrap">{facts}</Text> : null}
            </li>
          );
        })}
      </ol>
    )}
  </section>
);
