import { ArrowUpRight } from 'lucide-react';
import { Icon } from '@mairie360/lib-components/primitives';

import { BusinessReferenceIcon } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/components/BusinessReferenceIcon';
import { joinClasses } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-style';
import type { MessagingBusinessReference } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-types';

/** MAIR-1253 (Figma F2): the kind read before the title, « Tâche · Relire le dossier ». */
export const referenceKindLabels: Record<MessagingBusinessReference['kind'], string> = {
  project: 'Projet', task: 'Tâche', event: 'Événement', folder: 'Dossier', service: 'Service',
};

export interface BubbleReferencesProps {
  references: MessagingBusinessReference[];
  /** Kept for the callers: the links are the same on both sides since they left the bubble (MAIR-1381). */
  outgoing: boolean;
  onReferenceClick?: (reference: MessagingBusinessReference) => void;
}

/**
 * MAIR-1381 (artifact `.ref`): a white 26 px chip under the bubble, « Tâche · <titre> » in one text, the icons in the
 * accent colour and the « ouvrir » arrow at the end of every openable link.
 */
const referenceClassName = 'inline-flex h-[26px] max-w-full items-center gap-[6px] rounded-[6px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)] px-[10px] text-xs font-semibold text-[var(--mairie-text)] no-underline transition-colors';
const actionableClassName = 'hover:border-[var(--mairie-accent)] hover:bg-[var(--mairie-accent-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mairie-accent)]';

/** Linked projects, tasks and events: a link when they have an address, a button when clickable. */
export const BubbleReferences = ({ references, onReferenceClick }: BubbleReferencesProps) => {
  if (references.length === 0) return null;
  // A button opens something in place: its title is underlined, as the artifact does for `button.ref`.
  const content = (reference: MessagingBusinessReference, actionable: boolean, button = false) => (
    <>
      <BusinessReferenceIcon reference={reference} size="xs" className="shrink-0 text-[var(--mairie-accent)]" />
      <span className="min-w-0 truncate" data-reference-text="">
        {referenceKindLabels[reference.kind]} · <span className={joinClasses(button && 'underline underline-offset-2')}>{reference.title}</span>
      </span>
      {actionable && <Icon icon={ArrowUpRight} size="xs" className={joinClasses('shrink-0', button ? 'text-[var(--mairie-muted)]' : 'text-[var(--mairie-accent)]')} />}
    </>
  );

  return (
    <div className="flex flex-wrap gap-[6px]" data-message-references="">
      {references.map((reference) =>
        reference.href ? (
          <a
            key={reference.id}
            href={reference.href}
            className={joinClasses(referenceClassName, actionableClassName)}
            onClick={onReferenceClick ? () => onReferenceClick(reference) : undefined}
          >
            {content(reference, true)}
          </a>
        ) : onReferenceClick ? (
          <button key={reference.id} type="button" className={joinClasses(referenceClassName, actionableClassName)} onClick={() => onReferenceClick(reference)}>
            {content(reference, true, true)}
          </button>
        ) : (
          <span key={reference.id} className={referenceClassName}>{content(reference, false)}</span>
        )
      )}
    </div>
  );
};
