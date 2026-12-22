import { ExternalLink } from 'lucide-react';
import { Button, Icon, Text } from '@mairie360/lib-components/primitives';

import {
  contentTypeIcons,
  contentTypeLabels,
  isRequiredContent,
  isStoredFileContent,
  safeContentLink,
  type ElearningCourseContentItem,
} from '../../../../../ElearningCatalog';

export interface ChapterContentItemProps {
  content: ElearningCourseContentItem;
  busy: boolean;
  /** Opens a stored file through the BFF (MAIR-817); a link keeps its own safe « Ouvrir » link. */
  onDownload?: (content: ElearningCourseContentItem) => void;
  downloading?: boolean;
}

/**
 * One content of a chapter: type, duration, optional flag, download or safe link (MAIR-703). MAIR-1506: no completion
 * control nor state, a chapter is completed as a whole.
 * MAIR-1382: drawn as the artifact's support card (`.resource`); the button keeps « Ouvrir le support », which is what
 * it does (the file opens in a new tab), rather than the artifact's « Télécharger ».
 */
export const ChapterContentItem = ({ content, busy, onDownload, downloading = false }: ChapterContentItemProps) => {
  // A link resource is always a link (MAIR-703); the service only opens stored files (no file for a quiz or `other`).
  const download = isStoredFileContent(content) ? onDownload : undefined;
  const link = content.type === 'link' ? safeContentLink(content.href) : undefined;
  return (
    <li data-chapter-resource
      className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)] px-3.5 py-3">
      {/* MAIR-1382 (artifact `.resource .fi`): the type in a 36 px accent chip. */}
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[var(--mairie-radius-m)] bg-[var(--mairie-accent-surface)] text-[var(--mairie-accent)]">
        <Icon icon={contentTypeIcons[content.type]} size="m" />
      </span>
      <div className="flex min-w-40 flex-1 flex-col gap-0.5">
        <Text size="s" weight="semibold" className="break-words">{content.title}</Text>
        <Text size="xs" tone="muted">
          {[contentTypeLabels[content.type], content.duration, isRequiredContent(content) ? undefined : 'Optionnel'].filter(Boolean).join(' · ')}
        </Text>
        {content.description ? <Text size="s" tone="muted" className="break-words">{content.description}</Text> : null}
        {content.fileName ? <Text size="xs" tone="muted" className="break-words">{content.fileName}</Text> : null}
        {content.type === 'link' && content.href && !link ? <Text size="xs" tone="warning">Lien non sécurisé : il n’est pas proposé.</Text> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {download ? <Button size="s" variant="outline" tone="neutral" icon={ExternalLink} label="Ouvrir le support" aria-label={`Ouvrir le support ${content.title} dans un nouvel onglet`} loading={downloading} disabled={busy && !downloading} onClick={() => download(content)} /> : null}
        {link ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-[var(--mairie-radius-s)] px-2 py-1 text-sm font-semibold text-[var(--mairie-accent)] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mairie-accent)]">
            Ouvrir{link.host ? ` (${link.host})` : ''}
            <ExternalLink aria-hidden="true" className="size-3.5" />
            <span className="sr-only"> dans un nouvel onglet</span>
          </a>
        ) : null}
      </div>
    </li>
  );
};
