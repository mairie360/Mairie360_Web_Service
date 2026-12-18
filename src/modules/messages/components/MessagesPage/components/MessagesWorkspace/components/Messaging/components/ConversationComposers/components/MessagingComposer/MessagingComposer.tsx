import React from 'react';
import { SendButton } from '@mairie360/lib-components/primitives';

import { joinClasses } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-style';
import { ComposerAttachmentChips } from './components/ComposerAttachmentChips';
import { ComposerToolbar } from './components/ComposerToolbar';
import { ReplyBar } from './components/ReplyBar';
import { addOnce, appendTrigger, revokeDraftUrl } from './composer-text';
import { MentionSuggestions, suggestionOptionId } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/components/MentionSuggestions';
import { insertTag, useTagSuggestions, type TagOption } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/use-tag-suggestions';
import type { MessagingAttachment, MessagingBusinessReference, MessagingMention, MessagingSendResult, MessagingTagSuggestionSources } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/messaging-types';

export interface MessagingComposerProps extends React.HTMLAttributes<HTMLFormElement> {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  sendLabel?: string;
  attachLabel?: string;
  emojiLabel?: string;
  disabled?: boolean;
  mentionOptions?: MessagingMention[];
  businessReferenceOptions?: MessagingBusinessReference[];
  onValueChange?: (value: string) => void;
  onSendMessage?: (
    message: string,
    attachments?: MessagingAttachment[],
    mentions?: MessagingMention[],
    businessLinks?: MessagingBusinessReference[]
  ) => MessagingSendResult;
  onAttach?: (files: File[], attachments: MessagingAttachment[]) => void;
  onEmoji?: (emoji: string) => void;
  /** MAIR-1162: a draft delivered by « Réessayer l'envoi » of its bubble; released when the draft is unchanged. */
  releaseDraft?: { content: string; token: number };
  /** MAIR-1166: suggestions of `@` and `#` from the BFF; the local options are used without them. */
  suggestionSources?: MessagingTagSuggestionSources;
  /** MAIR-1167: the message being answered, shown above the text field. */
  replyTo?: { id: string | number; authorName?: string; excerpt: string };
  onCancelReply?: () => void;
}

export const MessagingComposer = ({
  value,
  defaultValue = '',
  placeholder = 'Écrire un message…',
  sendLabel = 'Envoyer',
  attachLabel = 'Joindre un fichier',
  emojiLabel = 'Insérer un emoji',
  disabled = false,
  mentionOptions = [],
  businessReferenceOptions = [],
  onValueChange,
  onSendMessage,
  onAttach,
  onEmoji,
  releaseDraft,
  suggestionSources,
  replyTo,
  onCancelReply,
  className = '',
  ...props
}: MessagingComposerProps) => {
  const textInputRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const [attachments, setAttachments] = React.useState<MessagingAttachment[]>([]);
  const [mentions, setMentions] = React.useState<MessagingMention[]>([]);
  const [businessLinks, setBusinessLinks] = React.useState<MessagingBusinessReference[]>([]);
  const [emojiOpen, setEmojiOpen] = React.useState(false);
  const [isSending, setIsSending] = React.useState(false);
  const sendingRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const ownedUrlsRef = React.useRef(new Set<string>());
  React.useEffect(() => {
    mountedRef.current = true;
    const urls = ownedUrlsRef.current;
    return () => {
      mountedRef.current = false;
      urls.forEach(revokeDraftUrl);
      urls.clear();
    };
  }, []);
  const currentValue = value ?? internalValue;
  // The text of the field once a send answers, which may have been typed while it was pending.
  const valueRef = React.useRef(currentValue);
  React.useLayoutEffect(() => { valueRef.current = currentValue; });
  // The failed text given back in front of a newer one, if any.
  const mergedRef = React.useRef<string | null>(null);
  const isBusy = disabled || isSending;
  const canSend = (currentValue.trim().length > 0 || attachments.length > 0) && !isBusy && !!onSendMessage;
  // MAIR-1166: the tag being typed and its suggestions (combobox of the text field).
  const suggestions = useTagSuggestions(currentValue, { mentions: mentionOptions, references: businessReferenceOptions }, suggestionSources);
  const listId = React.useId();

  const focusInputSoon = () => window.setTimeout(() => textInputRef.current?.focus(), 0);
  // MAIR-1167: « Répondre » takes the agent to the text field.
  const replyKey = replyTo ? String(replyTo.id) : null;
  React.useEffect(() => { if (replyKey && !disabled) focusInputSoon(); }, [replyKey, disabled]);

  const appendDraftTrigger = (trigger: '@' | '#') => {
    if (disabled) return;
    updateValue(appendTrigger(currentValue, trigger));
    focusInputSoon();
  };

  const updateValue = (nextValue: string) => {
    valueRef.current = nextValue;
    if (value === undefined) {
      setInternalValue(nextValue);
    }

    onValueChange?.(nextValue);
  };

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    updateValue(event.target.value);
  };

  const clearDraft = () => {
    if (!mountedRef.current) return;
    ownedUrlsRef.current.forEach(revokeDraftUrl);
    ownedUrlsRef.current.clear();
    if (value === undefined) setInternalValue('');
    setAttachments([]);
    setMentions([]);
    setBusinessLinks([]);
    setEmojiOpen(false);
    onValueChange?.('');
  };

  /** A confirmed send: its files and tags go, what was typed since stays. */
  const clearSent = () => {
    if (!mountedRef.current) return;
    ownedUrlsRef.current.forEach(revokeDraftUrl);
    ownedUrlsRef.current.clear();
    setAttachments([]);
    setMentions((current) => current.filter((mention) => valueRef.current.includes(`@${mention.name}`)));
    setBusinessLinks((current) => current.filter((reference) => valueRef.current.includes(`#${reference.title}`)));
  };

  // MAIR-1162: the bubble delivered this draft; a draft changed since then is kept (MAIR-370).
  const releasedToken = React.useRef(releaseDraft?.token);
  React.useEffect(() => {
    if (!releaseDraft || releaseDraft.token === releasedToken.current) return;
    releasedToken.current = releaseDraft.token;
    if (sendingRef.current) return;
    if ((currentValue.trim() || 'Pièce jointe') === releaseDraft.content) clearDraft();
    // A failed text given back before what was typed meanwhile: only the delivered part leaves.
    else if (mergedRef.current === releaseDraft.content && currentValue.startsWith(`${releaseDraft.content} `)) updateValue(currentValue.slice(releaseDraft.content.length + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new release token is an event
  }, [releaseDraft]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextMessage = currentValue.trim() || 'Pièce jointe';
    if ((!currentValue.trim() && attachments.length === 0) || disabled || sendingRef.current || !onSendMessage) return;

    const messageMentions = mentions.filter((mention) => currentValue.includes(`@${mention.name}`));
    const messageBusinessLinks = businessLinks.filter((reference) => currentValue.includes(`#${reference.title}`));

    sendingRef.current = true;
    // Back to the text field (a click on « Envoyer » took the focus), ready for the next message.
    textInputRef.current?.focus();
    try {
      const result = onSendMessage(nextMessage, attachments, messageMentions, messageBusinessLinks);
      if (result instanceof Promise) {
        setIsSending(true);
        // The field empties at once (artifact `send`), ready for the next message.
        updateValue('');
        // The consumer owns error presentation; the text comes back for a retry, before what was typed meanwhile.
        const giveBack = () => {
          if (!mountedRef.current || !currentValue.trim()) return;
          mergedRef.current = valueRef.current ? currentValue.trim() : null;
          updateValue(valueRef.current ? `${currentValue.trim()} ${valueRef.current}` : currentValue);
        };
        void result
          .then((confirmed) => {
            if (confirmed === false) giveBack();
            else clearSent();
          })
          .catch(giveBack)
          .finally(() => {
            sendingRef.current = false;
            if (mountedRef.current) setIsSending(false);
          });
      } else {
        if (result !== false) clearDraft();
        sendingRef.current = false;
      }
    } catch {
      sendingRef.current = false;
    }
  };

  const handleAttachClick = () => {
    if (isBusy || !onSendMessage) return;
    fileInputRef.current?.click();
  };

  const handleFilesChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (isBusy) return;
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const nextAttachments = files.map((file, index) => {
      const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file) : undefined;
      if (url) ownedUrlsRef.current.add(url);
      return {
        id: `${file.name}-${file.lastModified}-${index}`,
        name: file.name,
        size: file.size,
        type: file.type,
        url,
      };
    });

    setAttachments((currentAttachments) => [...currentAttachments, ...nextAttachments]);
    onAttach?.(files, nextAttachments);
    event.target.value = '';
  };

  const removeAttachment = (attachmentId: MessagingAttachment['id']) => {
    const removedAttachment = attachments.find((attachment) => attachment.id === attachmentId);
    if (removedAttachment?.url && ownedUrlsRef.current.delete(removedAttachment.url)) {
      revokeDraftUrl(removedAttachment.url);
    }
    setAttachments(currentAttachments => currentAttachments.filter(attachment => attachment.id !== attachmentId));
  };

  const appendEmoji = (emoji: string) => {
    if (isBusy) return;
    updateValue(`${currentValue}${emoji}`);
    setEmojiOpen(false);
    onEmoji?.(emoji);
  };

  // The chosen tag is frozen: it is followed by a space and what is typed next is plain text.
  const selectOption = (option: TagOption) => {
    if (disabled || !suggestions.match) return;
    const { mention, reference } = option;
    if (mention) {
      updateValue(insertTag(currentValue, suggestions.match, mention.name));
      setMentions((currentMentions) => addOnce(currentMentions, mention));
    } else if (reference) {
      updateValue(insertTag(currentValue, suggestions.match, reference.title));
      setBusinessLinks((currentLinks) => addOnce(currentLinks, reference));
    }
    focusInputSoon();
  };

  // MAIR-1166: ↑ ↓ move in the open list, Entrée / Tab choose, Échap closes it; Entrée sends when it is closed.
  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift + Enter starts a new line; an Enter that ends an input method composition does neither.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing && !(suggestions.open && suggestions.activeOption)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
      return;
    }
    if (!suggestions.open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      suggestions.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') && suggestions.activeOption) {
      event.preventDefault();
      selectOption(suggestions.activeOption);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      suggestions.dismiss();
    }
  };

  return (
    <form
      className={joinClasses(
        'flex flex-col gap-2 border-t border-[var(--mairie-border)] bg-[var(--mairie-surface)] px-3.5 pb-3 pt-2.5 text-[var(--mairie-text)]',
        className
      )}
      onSubmit={handleSubmit}
      {...props}
    >
      <input
        ref={fileInputRef}
        hidden
        type="file"
        className="hidden"
        multiple
        disabled={isBusy || !onSendMessage}
        tabIndex={-1}
        onChange={handleFilesChange}
      />
      {replyTo && (
        <ReplyBar
          authorName={replyTo.authorName}
          excerpt={replyTo.excerpt}
          onCancel={() => { onCancelReply?.(); focusInputSoon(); }}
        />
      )}
      <div className="relative min-w-0">
        <textarea
          ref={textInputRef}
          aria-label="Écrire un message"
          aria-keyshortcuts="Enter Shift+Enter"
          rows={1}
          // A multi-line field keeps its textbox role: the list of `@` and `#` is announced through these properties.
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-controls={suggestions.open ? listId : undefined}
          aria-activedescendant={suggestions.open ? suggestionOptionId(listId, suggestions.activeIndex) : undefined}
          value={currentValue}
          placeholder={placeholder}
          // Never disabled by a pending send: a disabled field loses the focus.
          disabled={disabled || !onSendMessage}
          // MAIR-1381 (artifact `.composer .control`): 44 px, 16 px text, the control border of the charter.
          className="block field-sizing-content max-h-[140px] min-h-[44px] w-full resize-none rounded-[8px] border border-[var(--mairie-control-border)] bg-[var(--mairie-surface)] px-[12px] py-[9px] text-base leading-6 text-[var(--mairie-text)] outline-none transition placeholder:text-[var(--mairie-muted)] focus:border-[var(--mairie-accent)] focus:ring-2 focus:ring-[var(--mairie-accent)]/20 disabled:cursor-not-allowed disabled:bg-[var(--mairie-background)]"
          onChange={handleChange}
          onKeyDown={handleInputKeyDown}
        />
        {suggestions.open && (
          <MentionSuggestions
            id={listId}
            options={suggestions.options}
            activeIndex={suggestions.activeIndex}
            disabled={disabled}
            onSelect={selectOption}
            onActiveChange={suggestions.setActiveIndex}
          />
        )}
      </div>
      <ComposerAttachmentChips attachments={attachments} disabled={isBusy} onRemove={removeAttachment} />
      <ComposerToolbar
        attachLabel={attachLabel}
        emojiLabel={emojiLabel}
        disabled={isBusy || !onSendMessage}
        busy={isBusy}
        emojiOpen={emojiOpen}
        onAttach={handleAttachClick}
        onMention={() => appendDraftTrigger('@')}
        onBusinessReference={() => appendDraftTrigger('#')}
        onToggleEmoji={() => setEmojiOpen((open) => !open)}
        onPickEmoji={appendEmoji}
      >
        <SendButton type="submit" label={sendLabel} aria-label={sendLabel} disabled={!canSend} />
      </ComposerToolbar>
    </form>
  );
};
