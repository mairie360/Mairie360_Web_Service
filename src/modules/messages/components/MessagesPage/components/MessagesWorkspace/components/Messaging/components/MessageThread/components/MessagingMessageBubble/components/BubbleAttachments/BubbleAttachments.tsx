import { Download, FileArchive, FileImage, FileSpreadsheet, FileText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Icon, IconButton, icons } from '@mairie360/lib-components/primitives';

import type { MessagingAttachment } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-types';

/** « 2,4 Mo » under the file name (Figma F2); nothing when the BFF gives no size. */
export const formatAttachmentSize = (size?: number) => {
  if (size === undefined || !Number.isFinite(size) || size < 0) return undefined;
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: unit ? 1 : 0 }).format(value)} ${units[unit]}`;
};

export interface BubbleAttachmentsProps {
  attachments: MessagingAttachment[];
  /** Kept for the callers: the file card is the same on both sides since it left the bubble (MAIR-1381). */
  outgoing: boolean;
  downloadPending: boolean;
  /** When set, files are fetched through the BFF instead of a direct link. */
  onDownload?: (attachment: MessagingAttachment) => void;
}

/** The icon of a file from its extension, as the artifact draws it (`fileIcon`). */
export const attachmentIcon = (name: string): LucideIcon =>
  /\.(xlsx|xls|ods|csv)$/i.test(name) ? FileSpreadsheet
    : /\.(png|jpe?g|gif|webp)$/i.test(name) ? FileImage
      : /\.(zip|7z|rar)$/i.test(name) ? FileArchive
        : FileText;

/** The file chip, name and size, of one attachment. */
const FileLabel = ({ attachment }: { attachment: MessagingAttachment }) => {
  const size = formatAttachmentSize(attachment.size);
  return (
    <>
      <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[var(--mairie-info-surface)] text-[var(--mairie-info-text)]">
        <Icon icon={attachmentIcon(attachment.name)} size="s" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-sm">
        <span className="truncate font-[550]" data-attachment-name="">{attachment.name}</span>
        {size && <span className="text-xs text-[var(--mairie-muted)]" data-attachment-size="">{size}</span>}
      </span>
    </>
  );
};

/** MAIR-1381 (artifact `.att`): a white card under the bubble, at most 340 px, the file name cut with an ellipsis. */
const cardClassName = 'flex w-full max-w-[340px] items-center gap-[10px] rounded-[10px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)] py-[8px] pl-[10px] pr-[8px] text-left text-[var(--mairie-text)]';

/**
 * Files of a message: the card with a « Télécharger <fichier> » icon button (download through the BFF), a download
 * link when the file has a direct address, or the card alone.
 */
export const BubbleAttachments = ({ attachments, downloadPending, onDownload }: BubbleAttachmentsProps) => {
  if (attachments.length === 0) return null;

  return (
    <div className="flex w-full flex-col gap-[4px]" data-message-attachments="">
      {attachments.map((attachment) => (
        <div key={attachment.id} className={cardClassName} data-message-attachment="">
          <FileLabel attachment={attachment} />
          {onDownload ? (
            <IconButton
              icon={downloadPending ? icons['loader-circle'] : Download}
              label={downloadPending ? `Téléchargement de ${attachment.name}…` : `Télécharger ${attachment.name}`}
              title=""
              size="s"
              disabled={downloadPending}
              aria-busy={downloadPending || undefined}
              className="shrink-0"
              onClick={() => onDownload(attachment)}
            />
          ) : attachment.url ? (
            <a
              href={attachment.url}
              download={attachment.name}
              target="_blank"
              rel="noreferrer"
              aria-label={`Télécharger ${attachment.name}`}
              className="flex size-[32px] shrink-0 items-center justify-center rounded-[8px] text-[var(--mairie-text)] hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)]"
            >
              <Icon icon={Download} size="s" />
            </a>
          ) : null}
        </div>
      ))}
    </div>
  );
};
