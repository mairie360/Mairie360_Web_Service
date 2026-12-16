import { Play } from 'lucide-react';
import { Help, Icon, Overline, StatusPill, Text } from '@mairie360/lib-components/primitives';

import { ChapterContentItem } from './components/ChapterContentItem';
import {
  contentTypeIcons,
  contentTypeLabels,
  getChapterContents,
  isRequiredContent,
  isStoredFileContent,
  type ElearningCourseChapter,
  type ElearningCourseContentItem,
} from '../../../ElearningCatalog';

export interface PlayerChapterProps {
  chapter: ElearningCourseChapter;
  index: number;
  count: number;
  busy: boolean;
  downloadingId?: string;
  onDownload?: (content: ElearningCourseContentItem) => void;
  onComplete?: (content: ElearningCourseContentItem) => void;
  canCompleteContent?: (content: ElearningCourseContentItem) => boolean;
}

/** Media played from the round button of the reader. */
const PLAYABLE = new Set(['video', 'audio']);

/**
 * MAIR-1148: the reader of the current chapter (its main content), « Chapitre x sur y », its contents and supports.
 * MAIR-1382 (artifact `.player`): a round play button in the middle of a video or audio (it opens the media, as
 * « Ouvrir le support » does), « Vidéo · 25 min » at the bottom left, then « CHAPITRE 3 SUR 5 », the 20 px title and the
 * description of the chapter. A chapter with one required content is completed from the footer only; each content
 * keeps its own « Marquer comme terminé » when the chapter holds several.
 */
export const PlayerChapter = ({ chapter, index, count, busy, downloadingId, onDownload, onComplete, canCompleteContent }: PlayerChapterProps) => {
  const contents = getChapterContents(chapter);
  const primary = contents.find(content => content.type === 'video') ?? contents[0];
  const caption = primary ? [contentTypeLabels[primary.type], primary.duration || chapter.duration].filter(Boolean).join(' · ') : '';
  const playable = primary && PLAYABLE.has(primary.type) && isStoredFileContent(primary) && onDownload ? primary : undefined;
  const perContent = contents.filter(isRequiredContent).length > 1;
  return (
    <article className="mx-auto flex w-full max-w-[860px] flex-col gap-[18px] p-4 sm:px-7 sm:py-7">
      <div data-chapter-player
        className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-[var(--mairie-radius-l)] bg-[var(--mairie-neutral-action)] p-5 text-center text-[var(--mairie-on-neutral)]">
        {playable ? (
          <button type="button" disabled={busy} onClick={() => onDownload?.(playable)}
            aria-label={`Lire « ${playable.title} » dans un nouvel onglet`}
            className="grid size-[72px] place-items-center rounded-full bg-[var(--mairie-action-background)] text-[var(--mairie-on-action)] transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-on-neutral)]">
            <Icon icon={Play} size="xl" />
          </button>
        ) : primary ? (
          <div className="flex flex-col items-center gap-2">
            <Icon icon={contentTypeIcons[primary.type]} size="xl" className="text-[var(--mairie-action-background)]" />
            <Text size="m" weight="semibold" tone="inverse" className="break-words">{primary.title}</Text>
          </div>
        ) : <Text size="s" tone="inverse">Aucun contenu disponible pour ce chapitre.</Text>}
        {caption ? <Text as="span" size="s" tone="inverse" className="absolute bottom-3.5 left-4 opacity-85" data-player-caption>{caption}</Text> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Overline as="p">Chapitre {index + 1} sur {count}</Overline>
          {chapter.completed ? <StatusPill size="s" dot tone="success" label="Chapitre terminé" /> : null}
        </div>
        <Text as="h2" size="xl" weight="semibold" className="break-words">{chapter.title}</Text>
        {chapter.description ? <Help>{chapter.description}</Help> : null}
      </div>
      {contents.length ? (
        <section aria-label="Contenus et supports du chapitre">
          <ul className="flex flex-col gap-2">
            {contents.map(content => (
              <ChapterContentItem
                key={content.id}
                content={content}
                busy={busy}
                downloading={downloadingId === content.id}
                onDownload={onDownload}
                onComplete={perContent ? onComplete : undefined}
                canComplete={!canCompleteContent || canCompleteContent(content)}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
};
