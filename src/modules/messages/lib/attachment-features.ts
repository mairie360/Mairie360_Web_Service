import { messageClient } from "@/modules/messages/clients/messageClient";
import type { MessageId, UploadedAttachment } from "@/modules/messages/clients/messageClient";
import { ObjectStorageError } from "@/lib/object-storage";
import { BffRequestError } from "../lib/bff-client";

// Frontend bridge for the attachment operations: the page uses `messageAttachmentPort`, the tests hand their own.
export interface AttachmentFeaturePort {
  /** Reads one file of a message of the conversation. */
  download: (attachmentId: string, conversationId: string, signal: AbortSignal) => Promise<{ blob: Blob; fileName: string }>;
  /** Sends the files of a draft before its message is sent; answers their ids, in order. */
  upload: (conversationId: MessageId, files: File[]) => Promise<{ attachments: UploadedAttachment[] }>;
}

export const messageAttachmentPort: AttachmentFeaturePort = {
  upload: (conversationId, files) => messageClient.uploadAttachments(conversationId, files),
  download: (attachmentId, conversationId, signal) => messageClient.downloadAttachment(conversationId, attachmentId, signal),
};

/** What Message API accepts (it checks the same rules): at most 10 files of 25 Mo, of these types. */
export const ATTACHMENT_RULES = {
  maxFiles: 10,
  maxBytes: 25 * 1024 * 1024,
  types: [
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "text/plain",
    "text/csv",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet",
    "application/zip",
  ],
} as const;

/** French refusal of draft files the API would refuse, before anything is sent. */
export function attachmentsError(files: File[]): string | undefined {
  if (files.length > ATTACHMENT_RULES.maxFiles) return `Un message ne peut pas porter plus de ${ATTACHMENT_RULES.maxFiles} fichiers.`;
  for (const file of files) {
    if (!(ATTACHMENT_RULES.types as readonly string[]).includes(file.type)) {
      return `« ${file.name} » ne peut pas être joint : choisissez un PDF, une image, un document bureautique, un texte, un CSV ou une archive ZIP.`;
    }
    if (file.size <= 0) return `« ${file.name} » est vide.`;
    if (file.size > ATTACHMENT_RULES.maxBytes) return `« ${file.name} » dépasse 25 Mo.`;
  }
  return undefined;
}

/** Sends the draft files through the port, after the checks the API would make. */
export async function uploadDraftAttachments(port: AttachmentFeaturePort, conversationId: MessageId, files: File[]) {
  const refusal = attachmentsError(files);
  if (refusal) throw new Error(refusal);
  try {
    return await port.upload(conversationId, files);
  } catch (error) {
    if (error instanceof ObjectStorageError) {
      throw new Error(error.failure === "unsafe"
        ? "L’adresse d’envoi reçue n’est pas sûre. Aucun message n’a été envoyé."
        : "L’envoi d’une pièce jointe a échoué. Vérifiez votre connexion ; aucun message n’a été envoyé.");
    }
    if (error instanceof BffRequestError && error.status === 400) {
      throw new Error("Une pièce jointe a été refusée : vérifiez son type et sa taille (25 Mo au plus).");
    }
    throw error;
  }
}

export async function receiveAttachment(port: AttachmentFeaturePort, attachmentId: string, conversationId: string, signal: AbortSignal) {
  let file: { blob: Blob; fileName: string };
  try {
    file = await port.download(attachmentId, conversationId, signal);
  } catch (error) {
    if (signal.aborted) throw new Error('Le téléchargement a été annulé.');
    if (error instanceof ObjectStorageError) throw new Error('Le fichier n’a pas pu être téléchargé. Réessayez.');
    if (error instanceof BffRequestError && error.status === 404) throw new Error('Ce fichier n’est plus disponible.');
    throw error;
  }
  if (signal.aborted) throw new Error('Le téléchargement a été annulé.');
  if (!file || !(file.blob instanceof Blob) || !file.blob.size || !file.fileName?.trim()) throw new Error('Le fichier reçu est vide ou incomplet. Réessayez.');
  return file;
}
