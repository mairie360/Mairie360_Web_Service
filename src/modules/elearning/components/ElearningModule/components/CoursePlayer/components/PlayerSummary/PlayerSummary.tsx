import { Circle, CircleCheck, CirclePlay } from 'lucide-react';
import { Icon, Overline, Text } from '@mairie360/lib-components/primitives';

import { contentTypeLabels, getChapterContents, type ElearningCourseChapter } from '../../../ElearningCatalog';

export interface PlayerSummaryProps {
  chapters: ElearningCourseChapter[];
  currentId?: string;
  busy: boolean;
  onSelect: (chapterId: string) => void;
}

/**
 * MAIR-1148: « Sommaire » of the course screen; completed chapters ticked, the current one highlighted.
 * MAIR-1382 (artifact `.focus-toc`): the « Sommaire » title above the list, the current chapter on the navigation's
 * active background with the play icon.
 */
export const PlayerSummary = ({ chapters, currentId, busy, onSelect }: PlayerSummaryProps) => (
  // The shell already names the column « Sommaire » (its `nav`): the visible title is the heading of the list.
  <div className="flex flex-col gap-1 px-3 py-4">
    <Overline as="h2" id="player-summary-title" className="px-2 pb-2">Sommaire</Overline>
    <ol className="flex flex-col gap-1">
      {chapters.map((chapter, index) => {
        const current = chapter.id === currentId;
        const main = getChapterContents(chapter)[0];
        return (
          <li key={chapter.id}>
            <button type="button" aria-pressed={current} aria-current={current ? 'step' : undefined} disabled={busy}
              onClick={() => onSelect(chapter.id)}
              className={`flex w-full items-start gap-2.5 rounded-[var(--mairie-radius-m)] p-2.5 text-left disabled:cursor-not-allowed ${current ? 'bg-[var(--mairie-navigation-active-background)] text-[var(--mairie-navigation-active-text)]' : 'hover:bg-[var(--mairie-navigation-hover-background)]'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mairie-accent)]`}>
              <Icon icon={chapter.completed ? CircleCheck : current ? CirclePlay : Circle} size="m" label={chapter.completed ? 'Terminé' : undefined}
                className={`mt-0.5 ${chapter.completed ? 'text-[var(--mairie-success-text)]' : current ? 'text-[var(--mairie-navigation-active-indicator)]' : 'text-[var(--mairie-muted)]'}`} />
              <span className="flex min-w-0 flex-col">
                <Text as="span" size="s" weight={current ? 'semibold' : undefined} className="break-words" style={{ color: 'inherit', lineHeight: 1.35 }}>{index + 1}. {chapter.title}</Text>
                <Text as="span" size="xs" tone="muted">{[main ? contentTypeLabels[main.type] : undefined, chapter.duration].filter(Boolean).join(' · ')}</Text>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  </div>
);
