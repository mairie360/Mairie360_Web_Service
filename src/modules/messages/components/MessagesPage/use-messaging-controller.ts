'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";
import type { Messaging } from './components/MessagesWorkspace/components/Messaging';
import { BffNavigationRequiredError, BffRequestError, messageClient, type CurrentUserDto, type MessageId } from '../../clients/messageClient';
import {
  appendMessage,
  findDirectConversation,
  getPayloadIds,
  idsMatch,
  replaceConversationMessages,
  toLinkReference,
  toEditTagPayload,
  toTagPayload,
  toMessagingContacts,
  toMessagingUserId,
  refreshConversationList,
  upsertConversation,
  type MessagingBusinessReference,
  type MessagingContactId,
  type MessagingConversation,
  type MessagingMessage,
} from '../../lib/messaging-state';
import { presentConversationTimestamps, presentMessageTimestamps } from '../../lib/message-timestamps';
import { buildMessageMentionOptions, presentMessageAuthors } from '../../lib/message-authors';
import { isSessionRecoveryPending, navigateToLogin } from '../../lib/logout';
import type { MessageStreamState } from '../../lib/message-stream';
import { receiveMessageSocket, socketSupported } from '../../lib/message-socket';
import { useMentionNotifications } from './use-mention-notifications';
import { useNarrowScreen } from './use-narrow-screen';
import { readPageUrlState } from '@/lib/page-url-state';
import { messagingUrlSchema, messagingUrlTarget } from '../../lib/messaging-page-query';
import { CONTEXT_REMOVED, CONTEXT_UNAVAILABLE, withContextLink, type MessagingFeedback } from '../../lib/messaging-context';
import { readInitialMessagingPage, type InitialMessagingPage } from '../../lib/messaging-bootstrap-receipt';
import { usePageUrlState } from '@/lib/use-page-url-state';

type MessagingProps = ComponentProps<typeof Messaging>;
type SendMessagePayload = Parameters<NonNullable<MessagingProps["onSendMessage"]>>[0];
type DraftAttachment = Parameters<NonNullable<MessagingProps["onAttach"]>>[1][number];
type NewMessagePayload = Parameters<NonNullable<MessagingProps["onNewMessageSend"]>>[0];
type CreateGroupPayload = Parameters<NonNullable<MessagingProps["onCreateGroup"]>>[0];

// Match the reference reception cadence; the refresh effect skips hidden pages,
// pending reads and mutations rather than queueing overlapping requests.
const MESSAGE_REFRESH_INTERVAL_MS = 2_000;
const pageIsVisible = () => typeof document === "undefined" || !document.hidden;
/** A hidden tab keeps its WebSocket this long before closing it (contract: Message_API `docs/en/realtime-websocket.md`). */
const HIDDEN_SOCKET_GRACE_MS = 60_000;
/** Presence raises no signal: with an open socket, the list is read again this often to follow who is online. */
export const PRESENCE_REFRESH_MS = 30_000;
const requiresPageNavigation = (error: unknown) => error instanceof BffNavigationRequiredError ||
  (error instanceof BffRequestError && error.status === 401);
const hasServerId = (id: unknown): id is MessageId =>
  (typeof id === "string" && id.trim().length > 0) ||
  (typeof id === "number" && Number.isFinite(id));

// Compare only the originating local draft. Never log or persist its contents.
const sendDraftSignature = (payload: SendMessagePayload) => JSON.stringify({
  content: payload.content,
  attachments: (payload.attachments ?? []).map(item => [String(item.id), item.url]),
  mentions: (getPayloadIds(payload.mentions) ?? []).map(String),
  references: (getPayloadIds(payload.businessLinks) ?? []).map(String),
});

import { messageAttachmentPort, receiveAttachment, uploadDraftAttachments } from '../../lib/attachment-features';
import type { AttachmentFeaturePort } from '../../lib/attachment-features';
import { describeBffError } from '../../lib/bff-error-messages';

export function useMessagingController({ attachmentPort = messageAttachmentPort, initial }: { attachmentPort?: AttachmentFeaturePort; initial?: InitialMessagingPage } = {}) {
  const [initialReceipt] = useState(() => readInitialMessagingPage(initial));
  const initialSelected = initialReceipt?.thread?.conversation.id ?? initialReceipt?.data.activeConversationId ?? initialReceipt?.data.conversations[0]?.id ?? '';
  const initialConversations = initialReceipt?.thread ? upsertConversation(initialReceipt.data.conversations, initialReceipt.thread.conversation) : initialReceipt?.data.conversations ?? [];
  const initialMessages = initialReceipt?.thread ? replaceConversationMessages(initialReceipt.data.messages, initialSelected, initialReceipt.thread.messages) : initialReceipt?.data.messages ?? [];
  const pageUrl = usePageUrlState(messagingUrlSchema);
  const lastUrlConversation = useRef<string | null>(initialReceipt?.requested ?? null);
  const defaultConversationRef = useRef<MessagingContactId>(initialReceipt?.data.activeConversationId ?? initialReceipt?.data.conversations[0]?.id ?? '');
  const selectionReadRef = useRef<AbortController | null>(null);
  const [streamState, setStreamState] = useState<MessageStreamState>('connecting');
  const [streamRetry, setStreamRetry] = useState(0);
  // A socket evicted by a 6th connection (4008) stays closed until focus or an explicit retry, across effect restarts,
  // so that it does not evict another tab of the same agent in turn.
  const socketEvictedRef = useRef(false);
  const socketAccountRef = useRef<unknown>(null);
  const downloadRef = useRef<AbortController | null>(null);
  useEffect(() => () => downloadRef.current?.abort(), []);
  const [currentUser, setCurrentUser] = useState<CurrentUserDto | null>(initialReceipt?.data.currentUser ?? null);
  const [activeConversationId, setActiveConversationId] =
    useState<MessagingContactId>(initialSelected);
  const [conversations, setConversations] = useState<MessagingConversation[]>(initialConversations);
  const [contacts, setContacts] = useState<MessagingConversation[]>(toMessagingContacts(initialReceipt?.data.contacts));
  const [messages, setMessages] = useState<MessagingMessage[]>(initialMessages);
  const [confirmedConversationIds, setConfirmedConversationIds] = useState(() => new Set<string>(initialReceipt ? [...(initialSelected === '' ? [] : [String(initialSelected)]), ...initialMessages.map(message => String(message.conversationId))] : []));
  const [pendingSelection, setPendingSelection] = useState<MessagingContactId | null>(null);
  const [businessReferences, setBusinessReferences] =
    useState<MessagingBusinessReference[]>([]);
  const [loading, setLoading] = useState(!initialReceipt);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<MessagingFeedback | null>(null);
  // The project the page was opened about (`?context=project-<n>`): linked to the next message sent, then dropped.
  const [contextReference, setContextReference] = useState<MessagingBusinessReference | null>(null);
  const [newMessageRequest, setNewMessageRequest] = useState(0);
  const handledContextRef = useRef('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showConversationList, setShowConversationList] = useState(initialSelected === '' || !initialReceipt?.thread);
  // The first reading of the section picks the pane; a later refresh keeps the one the agent is on.
  const paneChosenRef = useRef(Boolean(initialReceipt));
  // On a narrow screen the open thread is off screen behind the list: the agent does not see its messages.
  const threadHidden = useNarrowScreen() && showConversationList;
  const threadHiddenRef = useRef(threadHidden);
  // The width is only known once the page is hydrated: the missed mentions wait for it.
  const [screenKnown, setScreenKnown] = useState(false);
  useEffect(() => { setScreenKnown(true); }, []);
  useLayoutEffect(() => { threadHiddenRef.current = threadHidden; }, [threadHidden]);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const activeConversationRef = useRef<MessagingContactId>(initialSelected);
  const revisionRef = useRef(0);
  const mutationCountRef = useRef(0);
  const selectionLoadingRef = useRef<number | null>(null);
  const navigationStartedRef = useRef(false);
  const deletionPendingRef = useRef(false);
  const bootstrapLifecycleRef = useRef({ mounted: false, generation: 0, pending: false });
  const readPendingRef = useRef<symbol | null>(null);
  const confirmedMessagesRef = useRef(messages);
  const { mentionNotifications, receiveMention, markConversationRead } =
    useMentionNotifications(conversations, String(currentUser?.id ?? ''), { ready: !loading && screenKnown, openConversationId: threadHidden ? undefined : activeConversationId });
  const confirmedIdsRef = useRef(confirmedConversationIds);
  useLayoutEffect(() => { confirmedIdsRef.current = confirmedConversationIds; }, [confirmedConversationIds]);
  useLayoutEffect(() => { confirmedMessagesRef.current = messages; }, [messages]);
  // Draft descriptors contain local object URLs, never BFF attachment IDs.
  // Weak keys allow removed files to be released without an explicit removal callback.
  const attachmentFilesRef = useRef(new WeakMap<DraftAttachment, File>());
  const pendingSendsRef = useRef(new Map<string, symbol>());
  const unconfirmedSendsRef = useRef(new Map<string, { messageId: MessageId | null; draft: string }>());
  const senderIdentity = useMemo(() => ({ id: currentUser?.id }), [currentUser?.id]);
  const senderIdentityRef = useRef(senderIdentity);
  useLayoutEffect(() => {
    senderIdentityRef.current = senderIdentity;
    setFeedback(null);
    pendingSendsRef.current.clear();
    unconfirmedSendsRef.current.clear();
    if (socketAccountRef.current !== currentUser?.id) {
      socketAccountRef.current = currentUser?.id;
      socketEvictedRef.current = false;
    }
  }, [senderIdentity]);

  useEffect(() => { downloadRef.current?.abort(); }, [activeConversationId, currentUser?.id]);

  const selectedConversation = conversations.find((conversation) => idsMatch(conversation.id, activeConversationId));
  const hasConfirmedThread = confirmedConversationIds.has(String(activeConversationId));
  const hasConfirmedMessages = messages.some(message => idsMatch(message.conversationId, activeConversationId));
  const selectionPending = pendingSelection !== null && idsMatch(pendingSelection, activeConversationId);
  const selectedName = selectedConversation?.name ?? "la conversation";
  // `?conversation=<c>&message=<m>` (global search): the message is revealed once that conversation is shown, then
  // dropped from the URL whether it was in the loaded page or not.
  const urlTarget = messagingUrlTarget(pageUrl.state);
  const revealMessageId = hasConfirmedThread && !selectionPending && urlTarget.message !== '' &&
    urlTarget.conversation !== '' && idsMatch(urlTarget.conversation, activeConversationId) ? urlTarget.message : '';
  const { update: updatePageUrl } = pageUrl;
  const messageRevealed = useCallback(() => updatePageUrl({ message: '' }, 'replace'), [updatePageUrl]);
  const threadPlaceholder = selectionPending
    ? `Chargement des messages de ${selectedName}…`
    : `Les messages de ${selectedName} sont indisponibles. Sélectionnez ce fil pour réessayer.`;

  const confirmThread = useCallback((id: MessagingContactId) => {
    setConfirmedConversationIds((current) => current.has(String(id)) ? current : new Set([...current, String(id)]));
  }, []);

  // Keep BFF state intact; only the shared component receives display labels.
  const displayedConversations = useMemo(() => presentConversationTimestamps(conversations), [conversations]);
  const mentionOptions = useMemo(() => buildMessageMentionOptions(contacts, conversations), [contacts, conversations]);
  const displayedMessages = useMemo(
    () => presentMessageAuthors(presentMessageTimestamps(messages), toMessagingUserId(currentUser?.id), mentionOptions, businessReferences),
    [messages, currentUser?.id, mentionOptions, businessReferences],
  );

  const recoverSessionNavigation = useCallback(async (failure: unknown) => {
    if (isSessionRecoveryPending()) return false;
    if (!requiresPageNavigation(failure)) return false;
    if (navigationStartedRef.current) return true;
    navigationStartedRef.current = true;
    if (failure instanceof BffRequestError) {
      if (!navigateToLogin()) {
        navigationStartedRef.current = false;
        return false;
      }
    } else {
      // An opaque redirect exposes no trustworthy destination; the unchanged middleware owns it.
      window.location.reload();
    }
    return true;
  }, []);

  const loadBootstrap = useCallback(async () => {
    const lifecycle = bootstrapLifecycleRef.current;
    // The ref guards repeated commands before React can render the disabled button.
    if (!lifecycle.mounted || lifecycle.pending) return;
    lifecycle.pending = true;
    const generation = ++lifecycle.generation;
    const isCurrent = () => lifecycle.mounted && lifecycle.generation === generation;
    try {
      const bootstrap = await messageClient.getBootstrap();

      if (!isCurrent()) return;

      const firstConversationId = bootstrap.conversations[0]?.id ?? "";
      const requestedConversationId = messagingUrlTarget(readPageUrlState(window.location.search, messagingUrlSchema)).conversation;
      let selectedId = bootstrap.activeConversationId ?? firstConversationId;
      defaultConversationRef.current = selectedId;
      lastUrlConversation.current = requestedConversationId;
      let initialConversations: MessagingConversation[] = bootstrap.conversations;
      let initialMessages: MessagingMessage[] = bootstrap.messages;

      if (requestedConversationId) {
        try {
          // The BFF decides whether this user may access the requested thread.
          const thread = await messageClient.getConversationMessages(requestedConversationId);
          if (!isCurrent()) return;
          if (!idsMatch(thread.conversation.id, requestedConversationId)) {
            throw new Error("La conversation demandée est indisponible.");
          }
          selectedId = thread.conversation.id;
          initialConversations = upsertConversation(initialConversations, thread.conversation);
          initialMessages = replaceConversationMessages(initialMessages, selectedId, thread.messages);
        } catch (threadError) {
          if (!isCurrent()) return;
          // Opening a deep link is a thread selection too. Do not mount an
          // unrelated fallback before the existing session guard can recover.
          if (pageIsVisible() && requiresPageNavigation(threadError) &&
              await recoverSessionNavigation(threadError)) return;
          setError("La conversation demandée est introuvable ou inaccessible.");
        }
      }

      setCurrentUser(bootstrap.currentUser);
      setContacts(toMessagingContacts(bootstrap.contacts));
      setConversations((current) => refreshConversationList(current, initialConversations));
      setMessages(initialMessages);
      setConfirmedConversationIds(new Set([
        ...(selectedId === "" ? [] : [String(selectedId)]),
        ...initialMessages.flatMap((message) => message.conversationId === undefined ? [] : [String(message.conversationId)]),
      ]));
      activeConversationRef.current = selectedId;
      setActiveConversationId(selectedId);
      // On a narrow screen the section opens on its list; a link to a conversation opens that one.
      if (selectedId === "") setShowConversationList(true);
      else if (!paneChosenRef.current) setShowConversationList(!requestedConversationId);
      paneChosenRef.current = true;

      // Load contacts independently so the recipient menu does not depend
      // on the modal opening timing or on the conversation list.
      try {
        const contactsResponse = await messageClient.getContacts();
        if (isCurrent()) {
          setContacts(toMessagingContacts(contactsResponse.contacts));
        }
      } catch {
        // Bootstrap contacts remain available as a fallback.
      }
    } catch {
      // The page stays on « Messagerie indisponible » with its « Réessayer ».
    } finally {
      if (isCurrent()) {
        lifecycle.pending = false;
        setLoading(false);
      }
    }
  }, [recoverSessionNavigation]);

  const retryBootstrap = () => {
    const lifecycle = bootstrapLifecycleRef.current;
    if (!lifecycle.mounted || lifecycle.pending) return;
    setLoading(true);
    setError(null);
    void loadBootstrap();
  };

  useEffect(() => {
    const lifecycle = bootstrapLifecycleRef.current;
    const pendingSends = pendingSendsRef.current;
    const unconfirmedSends = unconfirmedSendsRef.current;
    lifecycle.mounted = true;
    if (!initialReceipt) void loadBootstrap();

    return () => {
      // The existing client has no AbortSignal parameter. Ignore disposed responses
      // rather than claiming transport cancellation or changing the client contract.
      lifecycle.mounted = false;
      lifecycle.generation += 1;
      lifecycle.pending = false;
      selectionLoadingRef.current = null;
      selectionReadRef.current?.abort();
      pendingSends.clear();
      unconfirmedSends.clear();
    };
  }, [loadBootstrap, initialReceipt]);

  useEffect(() => {
    let disposed = false;
    let inFlight = false;

    async function loadBusinessReferences() {
      if (disposed || inFlight || !pageIsVisible() || isSessionRecoveryPending()) return;
      inFlight = true;
      try {
        const response = await messageClient.getBusinessReferences();

        if (!disposed && !isSessionRecoveryPending()) setBusinessReferences(response.references ?? []);
      } catch (loadError) {
        // Keep suggestions through transient failures, but not an explicit access refusal.
        if (!disposed && !isSessionRecoveryPending() && loadError instanceof BffRequestError &&
            (loadError.status === 401 || loadError.status === 403)) {
          setBusinessReferences([]);
        }
      } finally {
        inFlight = false;
      }
    }

    const refreshReferences = () => { void loadBusinessReferences(); };
    refreshReferences();
    window.addEventListener("focus", refreshReferences);
    document.addEventListener("visibilitychange", refreshReferences);

    return () => {
      disposed = true;
      window.removeEventListener("focus", refreshReferences);
      document.removeEventListener("visibilitychange", refreshReferences);
    };
  }, []);

  // The realtime effect follows the signed-in account, not the user object: re-reading the session when the tab
  // comes back gives a new object for the same account, which must not close and reopen the socket.
  const realtimeAccount = currentUser ? String(currentUser.id) : null;
  useEffect(() => {
    if (realtimeAccount === null || loading) return;
    let disposed = false;
    let inFlight = false;
    let streamConnected = false;
    let eventPending = false;
    let eventTimer: number | undefined;
    let bootstrapWaitTimer: number | undefined;
    let hiddenTimer: number | undefined;
    let streamController: AbortController | undefined;
    let readController: AbortController | undefined;
    // Signals come over the WebSocket; a browser without `WebSocket` falls back to the 2 s reload.
    const socketMode = socketSupported(window);
    const streamingSupported = socketMode;

    const refresh = async () => {
      if (disposed || navigationStartedRef.current || inFlight || !pageIsVisible() || isSessionRecoveryPending() || mutationCountRef.current > 0 ||
          selectionLoadingRef.current !== null) return;
      inFlight = true;
      readController = new AbortController();
      const revision = revisionRef.current;
      const selectedId = activeConversationRef.current;
      try {
        const list = await messageClient.getConversations(readController.signal);
        if (isSessionRecoveryPending()) return;
        const selectedExists = selectedId !== "" && list.conversations.some((conversation: MessagingConversation) =>
          idsMatch(conversation.id, selectedId),
        );
        const nextId = selectedExists ? selectedId : list.conversations[0]?.id ?? "";
        let thread: Awaited<ReturnType<typeof messageClient.getConversationMessages>> | null = null;
        let fallbackReadFailed = false;
        if (nextId !== "") {
          try {
            thread = await messageClient.getConversationMessages(nextId, readController.signal);
            if (!idsMatch(thread.conversation.id, nextId)) {
              throw new Error("Les messages reçus ne correspondent pas à la conversation sélectionnée.");
            }
          } catch (readError) {
            // Session/navigation failures must also escape a replacement-thread
            // read; treating them as a transient fallback hides the auth gate.
            if (requiresPageNavigation(readError)) throw readError;
            // A failed read of a still-existing thread preserves the previous view.
            // A confirmed disappearance must not resurrect it when its replacement fails.
            if (selectedExists) throw readError;
            thread = null;
            fallbackReadFailed = true;
          }
        }
        if (disposed || !pageIsVisible() || isSessionRecoveryPending() || revisionRef.current !== revision ||
            mutationCountRef.current > 0 || selectionLoadingRef.current !== null ||
            !idsMatch(activeConversationRef.current, selectedId)) return;

        setConversations((current) => refreshConversationList(current, list.conversations));
        if (thread) {
          confirmThread(nextId);
          setMessages((current) =>
            replaceConversationMessages(current, nextId, thread.messages),
          );
        }
        if (!idsMatch(nextId, selectedId)) {
          activeConversationRef.current = nextId;
          revisionRef.current += 1;
          setActiveConversationId(nextId);
          lastUrlConversation.current = String(nextId);
          pageUrl.update({ conversation: String(nextId) }, "replace");
          setMessages((current) => current.filter((message) =>
            !idsMatch(message.conversationId, selectedId),
          ));
          if (nextId === "") setShowConversationList(true);
        }
        if (!disposed) setSyncError(fallbackReadFailed
          ? "Les messages de la conversation sélectionnée sont momentanément indisponibles. Sélectionnez-la de nouveau pour réessayer."
          : null);
      } catch (refreshError) {
        if (!disposed && revisionRef.current === revision && pageIsVisible() && !isSessionRecoveryPending()) {
          if (requiresPageNavigation(refreshError) && await recoverSessionNavigation(refreshError)) return;
          setSyncError("La synchronisation des conversations est momentanément indisponible.");
        }
      } finally {
        inFlight = false;
      }
    };

    const triggerRefresh = () => { if (!streamConnected) void refresh(); };
    const flushEvents = () => {
      eventTimer = undefined;
      if (disposed || navigationStartedRef.current || !pageIsVisible() || !eventPending) return;
      if (inFlight || mutationCountRef.current > 0 || selectionLoadingRef.current !== null || isSessionRecoveryPending()) {
        eventTimer = window.setTimeout(flushEvents, 150);
        return;
      }
      eventPending = false;
      void refresh().finally(() => { if (eventPending && !disposed) eventTimer = window.setTimeout(flushEvents, 100); }).catch(() => undefined);
    };
    const receiveEvent = () => { eventPending = true; if (eventTimer === undefined) eventTimer = window.setTimeout(flushEvents, 100); };
    const startStream = () => {
      if (disposed || navigationStartedRef.current || !streamingSupported || !pageIsVisible()) { if (!disposed) setStreamState('polling'); return; }
      if (socketMode && socketEvictedRef.current) { setStreamState('offline'); return; }
      if (bootstrapLifecycleRef.current.pending) { bootstrapWaitTimer = window.setTimeout(startStream, 100); return; }
      streamController?.abort();
      streamController = new AbortController();
      if (socketMode) {
        const signal = streamController.signal;
        void receiveMessageSocket({
          signal,
          onState: state => {
            if (disposed || signal.aborted) return;
            streamConnected = state === 'connected';
            setStreamState(state);
            if (streamConnected) receiveEvent(); // Catch up on what was missed while disconnected.
          },
          onEvent: event => {
            // The agent reading the mentioned conversation sees the message there: no alert for it. A thread still
            // being opened, or not confirmed, is not read yet.
            if (event.type === 'MENTIONED') {
              const reading = pageIsVisible() && !threadHiddenRef.current && selectionLoadingRef.current === null &&
                confirmedIdsRef.current.has(String(activeConversationRef.current));
              receiveMention(event, reading ? activeConversationRef.current : undefined);
            }
            receiveEvent();
          },
          checkSession: () => messageClient.getCurrentUser(),
          onAuthenticationError: async error => { if (!disposed && pageIsVisible()) await recoverSessionNavigation(error); },
        }).then(outcome => { if (outcome === 'evicted' && !signal.aborted) socketEvictedRef.current = true; })
          .catch(() => { if (!disposed && !signal.aborted) { streamConnected = false; setStreamState('offline'); } });
        return;
      }
    };
    const receiveVisibility = () => {
      if (socketMode && !pageIsVisible()) {
        // A short absence keeps the socket: its signals are read once the tab is visible again.
        readController?.abort();
        if (hiddenTimer === undefined) hiddenTimer = window.setTimeout(() => {
          hiddenTimer = undefined; streamController?.abort(); streamConnected = false;
        }, HIDDEN_SOCKET_GRACE_MS);
        return;
      }
      if (hiddenTimer !== undefined) { window.clearTimeout(hiddenTimer); hiddenTimer = undefined; }
      if (socketMode && streamConnected) {
        // Another tab may have switched the account: re-read who is signed in before reading the conversations again.
        if (mutationCountRef.current === 0 && selectionLoadingRef.current === null && !bootstrapLifecycleRef.current.pending) {
          void loadBootstrap().finally(receiveEvent);
        } else receiveEvent();
        return;
      }
      // Coming back to the tab is the contract's "focus": an evicted socket may reconnect.
      if (socketMode && pageIsVisible()) socketEvictedRef.current = false;
      if (!pageIsVisible()) { streamController?.abort(); readController?.abort(); streamConnected = false; return; }
      if (streamingSupported && mutationCountRef.current === 0 && selectionLoadingRef.current === null) {
        if (!bootstrapLifecycleRef.current.pending) void loadBootstrap().finally(startStream);
        return;
      }
      else triggerRefresh();
      startStream();
    };
    triggerRefresh();
    startStream();
    const timer = window.setInterval(triggerRefresh, MESSAGE_REFRESH_INTERVAL_MS);
    const receiveFocus = () => { if (streamingSupported) receiveVisibility(); else triggerRefresh(); };
    // A fallen-back socket keeps trying when the network comes back.
    const receiveOnline = () => { if (socketMode && !streamConnected && !socketEvictedRef.current && pageIsVisible()) startStream(); };
    const presenceTimer = window.setInterval(() => { if (streamConnected) receiveEvent(); }, PRESENCE_REFRESH_MS);
    window.addEventListener("focus", receiveFocus);
    window.addEventListener("online", receiveOnline);
    document.addEventListener("visibilitychange", receiveVisibility);
    return () => {
      disposed = true;
      streamController?.abort(); readController?.abort();
      if (eventTimer !== undefined) window.clearTimeout(eventTimer);
      if (bootstrapWaitTimer !== undefined) window.clearTimeout(bootstrapWaitTimer);
      if (hiddenTimer !== undefined) window.clearTimeout(hiddenTimer);
      window.clearInterval(timer);
      window.clearInterval(presenceTimer);
      window.removeEventListener("focus", receiveFocus);
      window.removeEventListener("online", receiveOnline);
      document.removeEventListener("visibilitychange", receiveVisibility);
    };
  }, [realtimeAccount, loading, recoverSessionNavigation, confirmThread, loadBootstrap, streamRetry, receiveMention]);

  const beginMutation = () => {
    setFeedback(null);
    revisionRef.current += 1;
    mutationCountRef.current += 1;
    selectionLoadingRef.current = null;
    setPendingSelection(null);
  };

  const endMutation = (preserveSelection = false) => {
    mutationCountRef.current -= 1;
    revisionRef.current += 1;
    if (!preserveSelection) selectionLoadingRef.current = null;
  };

  const loadContacts = async () => {
    try {
      const response = await messageClient.getContacts();
      setContacts(toMessagingContacts(response.contacts));
    } catch (contactsError) {
      setError(
        contactsError instanceof Error
          ? contactsError.message
          : "Les contacts sont indisponibles.",
      );
    }
  };

  const loadConversationMessages = async (conversationId: MessagingContactId, { fromHistory = false } = {}) => {
    if (navigationStartedRef.current || !bootstrapLifecycleRef.current.mounted) return;
    lastUrlConversation.current = String(conversationId);
    // A conversation chosen in the page drops the message a search link pointed at.
    if (!fromHistory) pageUrl.update({ conversation: String(conversationId), message: '' });
    selectionReadRef.current?.abort();
    const controller = new AbortController();
    selectionReadRef.current = controller;
    const revision = ++revisionRef.current;
    activeConversationRef.current = conversationId;
    selectionLoadingRef.current = revision;
    setPendingSelection(conversationId);
    setActiveConversationId(conversationId);
    setError(null);
    const isCurrent = () => bootstrapLifecycleRef.current.mounted &&
      selectionLoadingRef.current === revision &&
      idsMatch(activeConversationRef.current, conversationId);

    try {
      const response = await messageClient.getConversationMessages(conversationId, controller.signal);
      if (!isCurrent()) return;
      if (!idsMatch(response.conversation.id, conversationId)) {
        throw new Error("Les messages reçus ne correspondent pas à la conversation sélectionnée. Réessayez.");
      }

      setConversations((currentConversations) =>
        upsertConversation(currentConversations, response.conversation),
      );
      confirmThread(response.conversation.id);
      setMessages((currentMessages) =>
        replaceConversationMessages(
          currentMessages,
          response.conversation.id,
          response.messages,
        ),
      );
      setShowConversationList(false);
      setSyncError(null);
    } catch (loadError) {
      if (!isCurrent()) return;
      if (pageIsVisible() && requiresPageNavigation(loadError) &&
          await recoverSessionNavigation(loadError)) return;
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Les messages de cette conversation sont indisponibles.",
      );
    } finally {
      if (selectionLoadingRef.current === revision) {
        selectionLoadingRef.current = null;
        setPendingSelection(null);
      }
    }
  };

  useEffect(() => {
    if (!pageUrl.ready || loading || !currentUser || urlTarget.conversation === lastUrlConversation.current) return;
    lastUrlConversation.current = urlTarget.conversation;
    const target = urlTarget.conversation || (conversations.some(conversation => idsMatch(conversation.id, defaultConversationRef.current)) ? defaultConversationRef.current : conversations[0]?.id ?? '');
    if (target !== '' && !idsMatch(target, activeConversationRef.current)) void loadConversationMessages(target, { fromHistory: true });
  }, [pageUrl.ready, urlTarget.conversation, loading, currentUser, conversations]);

  // `?context=project-<n>`: the title comes from the BFF (`#` suggestions, what the agent may read), never from the URL.
  // A project the agent may not read, or a failed read, opens the messaging without a context.
  useEffect(() => {
    const requested = pageUrl.state.context;
    if (!pageUrl.ready || loading || !currentUser || !requested || handledContextRef.current === requested) return;
    handledContextRef.current = requested;
    const identity = senderIdentityRef.current;
    const isCurrent = () => bootstrapLifecycleRef.current.mounted && senderIdentityRef.current === identity;
    void messageClient.getLinkSuggestions('').then((answer) => {
      const item = answer?.items?.find((candidate) => candidate.kind === 'project' && candidate.id === requested);
      if (!item) throw new Error('Unreadable project context');
      if (!isCurrent()) return;
      setContextReference(toLinkReference(item));
      setNewMessageRequest((request) => request + 1);
    }).catch(() => {
      if (!isCurrent()) return;
      pageUrl.update({ context: '' }, 'replace');
      setFeedback(CONTEXT_UNAVAILABLE);
    });
  }, [pageUrl.ready, pageUrl.state.context, pageUrl.update, loading, currentUser]);

  /** Drops the context once a message carrying it is confirmed (a message sent without it keeps it). */
  const clearContext = (sent?: MessagingBusinessReference) => {
    if (!sent) return;
    setContextReference((current) => (current && String(current.id) === String(sent.id) ? null : current));
    pageUrl.update({ context: '' }, 'replace');
  };

  const removeContext = () => {
    setContextReference(null);
    pageUrl.update({ context: '' }, 'replace');
    setFeedback(CONTEXT_REMOVED);
  };

  const handleSendMessage = async (payload: SendMessagePayload) => {
    // A captured callback must not send to the previous or unconfirmed thread,
    // even before React renders the disabled composer. Known current histories
    // remain usable while a refresh is pending; mutation invalidates that read.
    if (navigationStartedRef.current || senderIdentityRef.current !== senderIdentity ||
        !bootstrapLifecycleRef.current.mounted ||
        !idsMatch(activeConversationRef.current, payload.conversationId) ||
        !confirmedConversationIds.has(String(payload.conversationId))) return false;
    const draftAttachments = payload.attachments ?? [];
    if (!payload.conversationId || (payload.content.trim().length === 0 && draftAttachments.length === 0)) {
      return false;
    }

    const conversationId = payload.conversationId;
    const key = String(conversationId);
    if (pendingSendsRef.current.has(key)) return false;
    const request = Symbol();
    pendingSendsRef.current.set(key, request);
    const isOwned = () => bootstrapLifecycleRef.current.mounted && !navigationStartedRef.current &&
      senderIdentityRef.current === senderIdentity && pendingSendsRef.current.get(key) === request;
    const signature = sendDraftSignature(payload);

    setError(null);
    beginMutation();

    try {
      const unconfirmed = unconfirmedSendsRef.current.get(key);
      if (unconfirmed) {
        // A successful but unrelated/incomplete receipt may already represent a
        // persisted write. Retry only its read; never repeat that POST implicitly.
        const fresh = await messageClient.getConversationMessages(payload.conversationId);
        if (!isOwned()) return false;
        if (!idsMatch(fresh?.conversation?.id, payload.conversationId) || !Array.isArray(fresh?.messages) ||
            fresh.messages.some(message => !idsMatch(payload.conversationId, message.conversationId))) {
          throw new Error("L’envoi reste à confirmer. Vos saisies sont conservées ; réessayez pour vérifier le fil.");
        }
        setConversations(current => upsertConversation(current, fresh.conversation));
        setMessages(current => replaceConversationMessages(current, conversationId, fresh.messages));
        const confirmed = unconfirmed.messageId !== null && fresh.messages.some(message =>
          idsMatch(message.id, unconfirmed.messageId ?? undefined) &&
          idsMatch(payload.conversationId, message.conversationId));
        if (!confirmed) {
          throw new Error("L’envoi reste à confirmer. Vos saisies sont conservées ; réessayez pour vérifier le fil.");
        }
        unconfirmedSendsRef.current.delete(key);
        if (signature !== unconfirmed.draft) {
          if (idsMatch(activeConversationRef.current, payload.conversationId)) {
            setError("Le message initial est confirmé. Vos nouvelles saisies sont conservées ; vous pouvez les envoyer.");
          }
          return false;
        }
        draftAttachments.forEach(attachment => {
          if (attachment.url?.startsWith("blob:")) {
            try { URL.revokeObjectURL?.(attachment.url); } catch { /* Preview cleanup cannot reject confirmation. */ }
          }
        });
        return true;
      }
      let attachmentIds: MessageId[] = [];
      if (draftAttachments.length > 0) {
        const files: File[] = [];
        for (const attachment of draftAttachments) {
          const file = attachmentFilesRef.current.get(attachment);
          if (!file) {
            throw new Error("La pièce jointe sélectionnée est indisponible. Ajoutez-la de nouveau.");
          }
          files.push(file);
        }
        const uploaded = await uploadDraftAttachments(attachmentPort, conversationId, files);
        if (!isOwned()) return false;
        if (!Array.isArray(uploaded?.attachments) || uploaded.attachments.length !== draftAttachments.length) {
          throw new Error("Le transfert des pièces jointes n’a pas été confirmé. Aucun message n’a été envoyé.");
        }
        attachmentIds = uploaded.attachments.map((attachment: { id: unknown }) => {
          if (!hasServerId(attachment?.id)) {
            throw new Error("Le transfert des pièces jointes n’a pas été confirmé. Aucun message n’a été envoyé.");
          }
          return attachment.id;
        });
      }
      const response = await messageClient.sendMessage(payload.conversationId, {
        content: payload.content,
        attachmentIds,
        ...toTagPayload(payload.mentions, withContextLink(payload.businessLinks, payload.context)),
        ...(payload.replyTo !== undefined ? { replyTo: payload.replyTo } : {}),
      });

      if (!isOwned()) return false;
      if (!hasServerId(response?.message?.id) ||
          !idsMatch(response?.message?.conversationId, payload.conversationId) ||
          !idsMatch(response?.conversation?.id, payload.conversationId)) {
        unconfirmedSendsRef.current.set(key, {
          messageId: hasServerId(response?.message?.id) ? response.message.id : null,
          draft: signature,
        });
        throw new Error("L’envoi reste à confirmer. Vos saisies sont conservées ; réessayez pour vérifier le fil.");
      }

      setConversations((currentConversations) =>
        upsertConversation(currentConversations, response.conversation),
      );

      setMessages((currentMessages) =>
        appendMessage(currentMessages, response.message),
      );
      clearContext(payload.context);
      draftAttachments.forEach((attachment) => {
        if (attachment.url?.startsWith("blob:")) {
          try {
            URL.revokeObjectURL?.(attachment.url);
          } catch {
            // A local preview cleanup failure must not turn a confirmed send into a retry.
          }
        }
      });
      return true;
    } catch (sendError) {
      if (isOwned() && idsMatch(activeConversationRef.current, payload.conversationId) &&
          pageIsVisible() && unconfirmedSendsRef.current.has(key) &&
          await recoverSessionNavigation(sendError)) return false;
      if (isOwned() && idsMatch(activeConversationRef.current, payload.conversationId)) {
        setError(describeBffError(sendError, "Le message n’a pas pu être envoyé."));
      }
      return false;
    } finally {
      if (pendingSendsRef.current.get(key) === request) pendingSendsRef.current.delete(key);
      endMutation();
    }
  };

  const handleReadVisibleMessages: NonNullable<MessagingProps["onReadVisibleMessages"]> =
    async (conversation, lastVisibleMessage) => {
      const lifecycle = bootstrapLifecycleRef.current;
      if (!lifecycle.mounted || navigationStartedRef.current || !pageIsVisible() ||
          readPendingRef.current || mutationCountRef.current > 0 || selectionLoadingRef.current !== null ||
          !idsMatch(activeConversationRef.current, conversation.id) ||
          !confirmedConversationIds.has(String(conversation.id))) return;
      if (!lastVisibleMessage || !hasServerId(lastVisibleMessage.id) ||
          !idsMatch(lastVisibleMessage.conversationId, conversation.id) ||
          !confirmedMessagesRef.current.some(message => idsMatch(message.id, lastVisibleMessage.id) &&
            idsMatch(message.conversationId, conversation.id))) return;

      const request = Symbol("visible-message-read");
      const generation = lifecycle.generation;
      readPendingRef.current = request;
      setError(null);
      beginMutation();
      const revision = revisionRef.current;
      const isCurrent = () => lifecycle.mounted && lifecycle.generation === generation &&
        readPendingRef.current === request && !navigationStartedRef.current && pageIsVisible() &&
        revisionRef.current === revision && idsMatch(activeConversationRef.current, conversation.id);
      try {
        await messageClient.acknowledgeVisibleMessages(conversation.id, lastVisibleMessage.id);
        if (!isCurrent()) return;
        // A successful read reply is not a complete current snapshot: new messages
        // may have arrived, and the old stable BFF returned a fabricated zero.
        // Only an authoritative fresh GET can change a displayed counter.
        const fresh = await messageClient.getConversations();
        if (!isCurrent()) return;
        const target = fresh?.conversations?.find(item => idsMatch(item.id, conversation.id));
        if (!Array.isArray(fresh?.conversations) || !target ||
            !Number.isSafeInteger(target.unreadCount) || (target.unreadCount ?? -1) < 0) {
          throw new Error("Le compteur des messages n’a pas pu être confirmé.");
        }
        setConversations(current => current.map(item => {
          const next = fresh.conversations.find(candidate => idsMatch(candidate.id, item.id));
          return next && Number.isSafeInteger(next.unreadCount) && (next.unreadCount ?? -1) >= 0
            ? { ...item, unreadCount: next.unreadCount }
            : item;
        }));
      } catch (failure) {
        if (!isCurrent()) return;
        if (await recoverSessionNavigation(failure)) return;
        if (isCurrent()) setError("Les messages affichés n’ont pas pu être marqués comme lus. Le fil et les compteurs sont conservés ; réessayez.");
      } finally {
        if (readPendingRef.current === request) {
          readPendingRef.current = null;
          endMutation(true);
        }
      }
    };

  const handleNewMessageSend = async (payload: NewMessagePayload) => {
    if (payload.message.trim().length === 0) {
      return false;
    }

    setError(null);
    beginMutation();
    const identity = senderIdentityRef.current;

    // MAIR-204: a new message to a contact goes into the existing direct conversation with them;
    // only a contact without one gets a new chat from POST /direct-messages.
    const existing = findDirectConversation(conversations, payload.recipientId);
    // MAIR-1421 F50: the thread shown before the send (from a project, the existing conversation is usually not it).
    const previousConversationId = activeConversationRef.current;
    let historyToRead: MessagingContactId | undefined;

    // The context the message is written in is sent as its business link, on both paths.
    const { links } = toTagPayload([], withContextLink([], payload.context));
    try {
      const response = existing
        ? await messageClient.sendMessage(existing.id, { content: payload.message, attachmentIds: [], mentionIds: [], ...(links ? { links } : {}) })
        : await messageClient.createDirectMessage({ recipientId: payload.recipientId, message: payload.message, ...(links ? { links } : {}) });
      if (!hasServerId(response?.conversation?.id) || !hasServerId(response?.message?.id) || !idsMatch(response.message.conversationId, response.conversation.id) ||
          (existing && !idsMatch(response.conversation.id, existing.id))) {
        throw new Error(existing
          ? "L’envoi reste à confirmer. Le brouillon est conservé ; réessayez pour vérifier la conversation."
          : "La création du message direct n’a pas été confirmée. Le brouillon est conservé.");
      }

      setConversations((currentConversations) =>
        upsertConversation(currentConversations, response.conversation),
      );
      setMessages((currentMessages) =>
        appendMessage(currentMessages, response.message),
      );
      setActiveConversationId(response.conversation.id);
      lastUrlConversation.current = String(response.conversation.id);
      pageUrl.update({ conversation: String(response.conversation.id) });
      confirmThread(response.conversation.id);
      activeConversationRef.current = response.conversation.id;
      setShowConversationList(false);
      clearContext(payload.context);
      // MAIR-1421 F50: a conversation that was not open has no history in the page yet (the BFF also answers with the
      // existing direct conversation when the list did not hold it): read it once the send is over, or its thread
      // would only show the message just sent.
      if (!idsMatch(previousConversationId, response.conversation.id)) historyToRead = response.conversation.id;
      if (senderIdentityRef.current === identity && bootstrapLifecycleRef.current.mounted) setFeedback(existing ? 'Message envoyé dans la conversation existante.' : 'Message direct créé.');
      return true;
    } catch (sendError) {
      setError(describeBffError(sendError, existing ? "Le message n’a pas pu être envoyé." : "Le message direct n’a pas pu être créé."));
      return false;
    } finally {
      endMutation();
      if (historyToRead !== undefined) void loadConversationMessages(historyToRead, { fromHistory: true });
    }
  };

  const handleCreateGroup = async (payload: CreateGroupPayload) => {
    setError(null);
    beginMutation();
    const identity = senderIdentityRef.current;

    try {
      const response = await messageClient.createGroup(payload);
      if (!hasServerId(response?.conversation?.id) || typeof response.conversation.name !== 'string' || !response.conversation.name.trim()) {
        throw new Error("La création du groupe n’a pas été confirmée. Le brouillon est conservé.");
      }

      setConversations((currentConversations) =>
        upsertConversation(currentConversations, response.conversation),
      );
      setActiveConversationId(response.conversation.id);
      lastUrlConversation.current = String(response.conversation.id);
      pageUrl.update({ conversation: String(response.conversation.id) });
      confirmThread(response.conversation.id);
      activeConversationRef.current = response.conversation.id;
      setShowConversationList(false);
      if (senderIdentityRef.current === identity && bootstrapLifecycleRef.current.mounted) setFeedback(`Groupe « ${response.conversation.name} » créé.`);
      return true;
    } catch (createError) {
      setError(describeBffError(createError, "Le groupe n’a pas pu être créé."));
      return false;
    } finally {
      endMutation();
    }
  };

  // The conversation is gone for the agent (deleted, or left: MAIR-1165): select another one and drop its data.
  const forgetConversation = (conversationToDelete: MessagingConversation) => {
    if (idsMatch(activeConversationRef.current, conversationToDelete.id)) {
      const fallbackId = conversations.find((conversation) =>
        !idsMatch(conversation.id, conversationToDelete.id))?.id ?? "";
      activeConversationRef.current = fallbackId;
      setActiveConversationId(fallbackId);
      lastUrlConversation.current = String(fallbackId);
      pageUrl.update({ conversation: String(fallbackId) }, "replace");
      if (!fallbackId) setShowConversationList(true);
      else void loadConversationMessages(fallbackId);
    }
    setConversations((currentConversations) => currentConversations.filter(
      (conversation) => !idsMatch(conversation.id, conversationToDelete.id),
    ));
    unconfirmedSendsRef.current.delete(String(conversationToDelete.id));
    pendingSendsRef.current.delete(String(conversationToDelete.id));
    setMessages((currentMessages) =>
      currentMessages.filter(
        (message) => !idsMatch(message.conversationId, conversationToDelete.id),
      ),
    );
  };

  const handleConversationDelete: NonNullable<MessagingProps["onConversationDelete"]> =
    async (conversationToDelete) => {
      // An immediate guard also covers repeated callbacks before React renders.
      if (deletionPendingRef.current) return;
      deletionPendingRef.current = true;
      setDeletingConversation(true);
      setError(null);
      beginMutation();
      const identity = senderIdentityRef.current;

      try {
        const response = await messageClient.deleteConversation(conversationToDelete.id);
        // The published contract requires deleted:true; an optional ID must
        // refer to the requested thread before any known local data is removed.
        if (response?.deleted !== true ||
            (response.conversationId !== undefined &&
             !idsMatch(response.conversationId, conversationToDelete.id))) {
          throw new Error("La suppression de la conversation n’a pas été confirmée. Réessayez.");
        }

        forgetConversation(conversationToDelete);
        if (senderIdentityRef.current === identity && bootstrapLifecycleRef.current.mounted) setFeedback('Conversation supprimée.');
      } catch (deleteError) {
        setError(
          deleteError instanceof Error
            ? deleteError.message
            : "La conversation n'a pas pu être supprimée.",
        );
      } finally {
        deletionPendingRef.current = false;
        setDeletingConversation(false);
        // An unrelated thread selected after deletion started may still be
        // loading; do not discard that response when this delete completes.
        endMutation(!idsMatch(activeConversationRef.current, conversationToDelete.id));
      }
    };

  // MAIR-1168: edit one of my messages; the answer replaces it in the thread.
  const handleEditMessage: NonNullable<MessagingProps["onEditMessage"]> = async (message, payload) => {
    if (message.conversationId === undefined) return false;
    beginMutation();
    try {
      const { message: edited } = await messageClient.editMessage(message.conversationId, message.id, {
        content: payload.content, ...toEditTagPayload(payload.mentions, payload.businessLinks),
      });
      if (!idsMatch(edited?.id, message.id)) throw new Error("La modification du message n’a pas été confirmée.");
      setMessages(current => appendMessage(current, edited));
      return true;
    } catch (failure) {
      if (await recoverSessionNavigation(failure)) return false;
      throw new Error(describeBffError(failure, "Le message n’a pas pu être modifié."));
    } finally {
      endMutation(true);
    }
  };

  // MAIR-1169: delete one of my messages; its tombstone replaces it, and the preview of the list follows when it
  // was the last message of the conversation.
  const handleDeleteMessage: NonNullable<MessagingProps["onDeleteMessage"]> = async (message) => {
    if (message.conversationId === undefined) return false;
    const conversationId = message.conversationId;
    beginMutation();
    try {
      const { message: tombstone } = await messageClient.deleteMessage(conversationId, message.id);
      if (!idsMatch(tombstone?.id, message.id) || tombstone.deleted !== true) throw new Error("La suppression du message n’a pas été confirmée.");
      const thread = confirmedMessagesRef.current.filter(item => idsMatch(item.conversationId, conversationId));
      const wasLast = idsMatch(thread[thread.length - 1]?.id, message.id);
      setMessages(current => appendMessage(current, tombstone));
      if (wasLast) setConversations(current => current.map(item => idsMatch(item.id, conversationId) ? { ...item, lastMessage: "Message supprimé" } : item));
      return true;
    } catch (failure) {
      if (await recoverSessionNavigation(failure)) return false;
      throw new Error(describeBffError(failure, "Le message n’a pas pu être supprimé."));
    } finally {
      endMutation(true);
    }
  };

  // MAIR-1170: add or remove my reaction; the answer gives every reaction of the message.
  const handleToggleReaction: NonNullable<MessagingProps["onToggleReaction"]> = async (message, emoji, add) => {
    if (message.conversationId === undefined) return;
    const conversationId = message.conversationId;
    beginMutation();
    try {
      const { reactions } = add
        ? await messageClient.addReaction(conversationId, message.id, emoji)
        : await messageClient.removeReaction(conversationId, message.id, emoji);
      setMessages(current => current.map(item => idsMatch(item.id, message.id) && idsMatch(item.conversationId, conversationId) ? { ...item, reactions } : item));
    } catch (failure) {
      if (await recoverSessionNavigation(failure)) return;
      throw new Error(describeBffError(failure, "La réaction n’a pas pu être enregistrée."));
    } finally {
      endMutation(true);
    }
  };

  // MAIR-1166: suggestions of `@` (members, groups and services, everyone) and of `#` (projects, events, tasks).
  const handleSuggestMentions: NonNullable<MessagingProps["onSuggestMentions"]> = (conversation, query, signal) =>
    messageClient.getMentionSuggestions(conversation.id, query, signal);

  const handleSuggestLinks: NonNullable<MessagingProps["onSuggestLinks"]> = async (query, signal) =>
    (await messageClient.getLinkSuggestions(query, signal)).items.map(toLinkReference);

  // MAIR-1165: members of a group. A change appends its system note to the thread and the new size to the list.
  const handleLoadMembers: NonNullable<MessagingProps["onLoadMembers"]> = (conversation, signal) =>
    messageClient.getMembers(conversation.id, signal);

  const applyMembersChange = async (conversation: MessagingConversation, change: () => ReturnType<typeof messageClient.addMembers>, fallback: string) => {
    beginMutation();
    try {
      const response = await change();
      setConversations(current => current.map(item => idsMatch(item.id, conversation.id) ? { ...item, memberCount: response.members.length } : item));
      if (response.systemMessage) {
        const note = response.systemMessage;
        if (idsMatch(note.conversationId, conversation.id)) setMessages(current => appendMessage(current, note));
      }
      return { members: response.members, canManage: response.canManage };
    } catch (failure) {
      if (await recoverSessionNavigation(failure)) return false;
      throw new Error(describeBffError(failure, fallback));
    } finally {
      endMutation(true);
    }
  };

  const handleAddMembers: NonNullable<MessagingProps["onAddMembers"]> = (conversation, userIds) =>
    applyMembersChange(conversation, () => messageClient.addMembers(conversation.id, userIds), "Les membres n’ont pas pu être ajoutés.");

  const handleRemoveMember: NonNullable<MessagingProps["onRemoveMember"]> = (conversation, member) =>
    applyMembersChange(conversation, () => messageClient.removeMember(conversation.id, member.id), `${member.name} n’a pas pu être retiré du groupe.`);

  const handleLeaveConversation: NonNullable<MessagingProps["onLeaveConversation"]> = async (conversation) => {
    beginMutation();
    const identity = senderIdentityRef.current;
    try {
      await messageClient.leaveConversation(conversation.id);
      forgetConversation(conversation);
      if (senderIdentityRef.current === identity && bootstrapLifecycleRef.current.mounted) setFeedback(`Vous avez quitté le groupe « ${conversation.name} ».`);
      return true;
    } catch (failure) {
      if (await recoverSessionNavigation(failure)) return false;
      throw new Error(describeBffError(failure, "Vous n’avez pas pu quitter le groupe."));
    } finally {
      endMutation(!idsMatch(activeConversationRef.current, conversation.id));
    }
  };

  // MAIR-1164: a page of the search panel; the panel owns the debounce and aborts the requests it no longer needs.
  const handleSearch: NonNullable<MessagingProps["onSearch"]> = (conversation, request) =>
    messageClient.searchConversation(conversation.id, {
      q: request.query, type: request.type, limit: 20, offset: request.offset ?? 0,
    }, request.signal);

  const handleAttach: NonNullable<MessagingProps["onAttach"]> = (files, attachments) => {
    attachments.forEach((attachment, index) => {
      if (files[index]) attachmentFilesRef.current.set(attachment, files[index]);
    });
  };

  const handleAttachmentDownload: NonNullable<MessagingProps['onAttachmentDownload']> = async (attachment,message) => {
    if (!idsMatch(activeConversationRef.current, message.conversationId) || !confirmedMessagesRef.current.some(item => idsMatch(item.id,message.id))) throw new Error('Sélectionnez à nouveau la conversation avant de télécharger ce fichier.');
    downloadRef.current?.abort(); const controller = new AbortController(); downloadRef.current = controller;
    const owner = senderIdentityRef.current;
    try {
      const file = await receiveAttachment(attachmentPort,String(attachment.id),String(message.conversationId),controller.signal);
      if (controller.signal.aborted || senderIdentityRef.current !== owner || !idsMatch(activeConversationRef.current,message.conversationId)) throw new Error('Le téléchargement a été annulé après le changement de conversation.');
      const url = URL.createObjectURL(file.blob); const link = document.createElement('a');
      link.href = url; link.download = file.fileName; document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url),1000);
    } finally { if (downloadRef.current === controller) downloadRef.current = null; }
  };

  return {
    streamState,
    retryReception: () => { socketEvictedRef.current = false; setStreamRetry(retry => retry + 1); },
    handleAttachmentDownload,
    handleAttach,
    loading,
    currentUser,
    retryBootstrap,
    deletingConversation,
    error,
    dismissError: () => setError(null),
    feedback,
    dismissFeedback: () => setFeedback(null),
    syncError,
    selectionPending,
    threadPlaceholder,
    activeConversationId,
    showConversationList,
    threadHidden,
    displayedConversations,
    contacts,
    displayedMessages,
    mentionOptions,
    businessReferences,
    contextReference,
    removeContext,
    newMessageRequest,
    hasConfirmedThread,
    revealMessageId,
    messageRevealed,
    loadConversationMessages,
    mentionNotifications,
    markConversationRead,
    loadContacts,
    handleSendMessage,
    hasConfirmedMessages,
    handleReadVisibleMessages,
    handleNewMessageSend,
    handleCreateGroup,
    handleConversationDelete,
    handleSearch,
    handleSuggestMentions,
    handleSuggestLinks,
    handleEditMessage,
    handleDeleteMessage,
    handleToggleReaction,
    handleLoadMembers,
    handleAddMembers,
    handleRemoveMember,
    handleLeaveConversation,
    toggleConversationList: () => {
      // Back on the thread, its alerts are seen.
      if (showConversationList && activeConversationId !== '') markConversationRead(activeConversationId);
      setShowConversationList((current) => !current);
    },
  };
}
