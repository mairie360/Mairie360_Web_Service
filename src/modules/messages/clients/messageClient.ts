import { parseMessagingBootstrapReceipt } from '../lib/messaging-bootstrap-receipt';
import type {
  GetContacts200,
  GetMessagingMe200,
  PostConversationsConversationIdMessagesBody,
  PostDirectMessagesBody,
  PostGroupsBody,
  PostConversationsConversationIdReadBody,
  GetConversationsConversationIdSearchParams,
  PatchConversationsConversationIdMessagesMessageIdBody,
} from "@mairie360/bff-mairie360-openapi/model";
import { getSignedObject, putSignedObject } from "@/lib/object-storage";
import { bffMessage } from "../lib/bff-client";

// Types of the published contract of the single BFF (@mairie360/bff-mairie360-openapi, pinned in package.json).
// Only the top-level models are named: the names of the orval sub-models change with the contract.

export type MessageId = string | number;

/** A file of a draft once the storage received it: its id is what `attachmentIds` names. */
export interface UploadedAttachment {
  id: string;
  name: string;
}

export type CurrentUserDto = GetMessagingMe200["currentUser"];

export type ContactDto = GetContacts200["contacts"][number];

export { BffNavigationRequiredError, BffRequestError } from "../lib/bff-client";
export type { BffErrorDetail } from "../lib/bff-client";

function encodeId(id: MessageId) {
  return encodeURIComponent(String(id));
}

export const messageClient = {
  /** The agent as the messaging knows them (`GET /messaging/me`; `GET /me` of the single BFF is the Core session). */
  async getCurrentUser() {
    return (await bffMessage.getMessagingMe()).data;
  },

  async getBootstrap() {
    return parseMessagingBootstrapReceipt((await bffMessage.getMessagingBootstrap()).data);
  },

  async getContacts() {
    return (await bffMessage.getContacts()).data;
  },

  async getBusinessReferences() {
    return (await bffMessage.getBusinessReferences()).data;
  },

  async getConversations(signal?: AbortSignal) {
    return (await bffMessage.getConversations(undefined, { signal })).data;
  },

  async getConversationMessages(conversationId: MessageId, signal?: AbortSignal) {
    return (await bffMessage.getConversationsConversationIdMessages(encodeId(conversationId), undefined, { signal })).data;
  },

  async acknowledgeVisibleMessages(conversationId: MessageId, readUntilMessageId: MessageId) {
    const body: PostConversationsConversationIdReadBody = { readUntilMessageId };
    const { data: reply } = await bffMessage.postConversationsConversationIdRead(encodeId(conversationId), body);
    if (!reply || String(reply.conversationId) !== String(conversationId) ||
        !Number.isSafeInteger(reply.unreadCount) || reply.unreadCount < 0) {
      throw new Error("L’acquittement des messages n’a pas été confirmé.");
    }
    return reply;
  },

  /** MAIR-1168: edit one of my messages (text and tags); the answer is the message after the edit. */
  async editMessage(conversationId: MessageId, messageId: MessageId, body: PatchConversationsConversationIdMessagesMessageIdBody) {
    return (await bffMessage.patchConversationsConversationIdMessagesMessageId(encodeId(conversationId), encodeId(messageId), body)).data;
  },

  /** MAIR-1169: delete one of my messages; the answer is its tombstone (`deleted: true`). */
  async deleteMessage(conversationId: MessageId, messageId: MessageId) {
    return (await bffMessage.deleteConversationsConversationIdMessagesMessageId(encodeId(conversationId), encodeId(messageId))).data;
  },

  /** MAIR-1170: add my reaction with `emoji`; the answer is every reaction of the message. */
  async addReaction(conversationId: MessageId, messageId: MessageId, emoji: string) {
    return (await bffMessage.postConversationsConversationIdMessagesMessageIdReactions(encodeId(conversationId), encodeId(messageId), { emoji })).data;
  },

  /** MAIR-1170: remove my reaction with `emoji`. */
  async removeReaction(conversationId: MessageId, messageId: MessageId, emoji: string) {
    return (await bffMessage.deleteConversationsConversationIdMessagesMessageIdReactions(encodeId(conversationId), encodeId(messageId), { emoji })).data;
  },

  /** MAIR-1166: what the agent may mention after `@` in a conversation. */
  async getMentionSuggestions(conversationId: MessageId, q: string, signal?: AbortSignal) {
    return (await bffMessage.getConversationsConversationIdMentionSuggestions(encodeId(conversationId), { q }, { signal })).data;
  },

  /** MAIR-1166: the projects, events and tasks the agent may link after `#`. */
  async getLinkSuggestions(q: string, signal?: AbortSignal) {
    return (await bffMessage.getLinkSuggestions({ q }, { signal })).data;
  },

  /** MAIR-1165: the members of a conversation and whether the agent may manage them. */
  async getMembers(conversationId: MessageId, signal?: AbortSignal) {
    return (await bffMessage.getConversationsConversationIdMembers(encodeId(conversationId), { signal })).data;
  },

  /** MAIR-1165: add agents to a group; the answer carries the system note of the change. */
  async addMembers(conversationId: MessageId, userIds: MessageId[]) {
    return (await bffMessage.postConversationsConversationIdMembers(encodeId(conversationId), { userIds })).data;
  },

  async removeMember(conversationId: MessageId, userId: MessageId) {
    return (await bffMessage.deleteConversationsConversationIdMembersUserId(encodeId(conversationId), encodeId(userId))).data;
  },

  /** MAIR-1165: leave a group (204). */
  async leaveConversation(conversationId: MessageId) {
    await bffMessage.postConversationsConversationIdLeave(encodeId(conversationId));
  },

  /** MAIR-1164: one page of the messages, files or people of a conversation matching `q`. */
  async searchConversation(conversationId: MessageId, params: GetConversationsConversationIdSearchParams, signal?: AbortSignal) {
    return (await bffMessage.getConversationsConversationIdSearch(encodeId(conversationId), params, { signal })).data;
  },

  /**
   * Sends the files of a draft: for each one, the BFF signs a `PUT` of the object storage for this conversation,
   * then the browser sends the file there (without the session cookie). Answers the ids to name in
   * `attachmentIds`, in the order of `files`.
   */
  async uploadAttachments(conversationId: MessageId, files: File[], signal?: AbortSignal) {
    const results: UploadedAttachment[] = [];
    let next = 0;
    let failed = false;
    // Independent uploads overlap within three workers. Keep selection order
    // and stop scheduling on failure; already-dispatched requests may settle.
    const uploadNext = async (): Promise<void> => {
      if (failed || next >= files.length) return;
      const index = next++;
      const file = files[index];
      try {
        const { data } = await bffMessage.postConversationsConversationIdAttachments(
          encodeId(conversationId),
          { fileName: file.name, contentType: file.type, sizeBytes: file.size },
          { signal },
        );
        await putSignedObject(data, file, signal);
        results[index] = { id: data.id, name: file.name };
      } catch (error) { failed = true; throw error; }
      return uploadNext();
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, uploadNext));
    return { attachments: results };
  },

  /** A file of a message: the BFF hands a short-lived URL of the object storage, read without the session cookie. */
  async downloadAttachment(conversationId: MessageId, attachmentId: MessageId, signal: AbortSignal) {
    const { data } = await bffMessage.getConversationsConversationIdAttachmentsAttachmentId(
      encodeId(conversationId),
      encodeId(attachmentId),
      { signal },
    );
    return { blob: await getSignedObject(data.url, signal), fileName: data.fileName };
  },

  async sendMessage(conversationId: MessageId, payload: PostConversationsConversationIdMessagesBody) {
    return (await bffMessage.postConversationsConversationIdMessages(encodeId(conversationId), payload)).data;
  },

  async createDirectMessage(payload: PostDirectMessagesBody) {
    return (await bffMessage.postDirectMessages(payload)).data;
  },

  async createGroup(payload: PostGroupsBody) {
    return (await bffMessage.postGroups(payload)).data;
  },

  async deleteConversation(conversationId: MessageId) {
    return (await bffMessage.deleteConversationsConversationId(encodeId(conversationId))).data;
  },
};
