import type { AdminUploadBodyType } from '@mairie360/bff-mairie360-openapi/model';
import { signCourseFileUpload, type AdminUpload } from './elearning-api';

/** Types of a course content whose file the administrator uploads. */
export type UploadedContentType = AdminUploadBodyType;

/** What the E-learning API accepts for each uploaded type (it checks the same limits). */
export const COURSE_FILE_RULES: Record<UploadedContentType, { accept: string; mime: string; maxBytes: number; constraint: string }> = {
  pdf: { accept: 'application/pdf,.pdf', mime: 'application/pdf', maxBytes: 50 * 1024 * 1024, constraint: 'PDF · 50 Mo max' },
  video: { accept: 'video/mp4,.mp4', mime: 'video/mp4', maxBytes: 500 * 1024 * 1024, constraint: 'Vidéo MP4 · 500 Mo max' },
};

export const isUploadedContentType = (type: string): type is UploadedContentType => type === 'pdf' || type === 'video';

/** French refusal of a file the API would refuse, before anything is sent. */
export function courseFileError(type: UploadedContentType, file: File): string | undefined {
  const rule = COURSE_FILE_RULES[type];
  const extension = type === 'pdf' ? /\.pdf$/i : /\.mp4$/i;
  if (file.type ? file.type !== rule.mime : !extension.test(file.name)) {
    return type === 'pdf' ? 'Choisissez un fichier PDF.' : 'Choisissez une vidéo au format MP4.';
  }
  if (file.size <= 0) return 'Ce fichier est vide.';
  if (file.size > rule.maxBytes) return type === 'pdf' ? 'Le PDF dépasse 50 Mo.' : 'La vidéo dépasse 500 Mo.';
  return undefined;
}

/** Only an absolute http(s) address (the presigned URL of the object storage) receives the file. */
function uploadTarget(answer: AdminUpload) {
  try {
    const url = new URL(answer.uploadUrl);
    return ['https:', 'http:'].includes(url.protocol) && url.hostname && answer.method === 'PUT' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export class CourseFileUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CourseFileUploadError';
  }
}

/**
 * Sends one course file: the BFF signs a `PUT` URL of the object storage (`POST /elearning/admin/uploads`), then
 * the browser sends the file there, with the signed headers and without the session cookie. The returned
 * `uploadKey` is what the new content names when the course is saved.
 */
export async function uploadCourseFile(type: UploadedContentType, file: File, signal?: AbortSignal) {
  const rule = COURSE_FILE_RULES[type];
  let answer: AdminUpload;
  try {
    answer = await signCourseFileUpload({ type, fileName: file.name, contentType: rule.mime, sizeBytes: file.size }, { signal });
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    throw new CourseFileUploadError(status === 400
      ? 'Ce fichier a été refusé par le service de formation. Vérifiez son type et sa taille.'
      : 'L’envoi du fichier n’a pas pu commencer. Réessayez.');
  }
  const target = uploadTarget(answer);
  if (!target) throw new CourseFileUploadError('L’adresse d’envoi reçue n’est pas sûre. Réessayez.');
  const headers = new Headers();
  for (const [name, value] of Object.entries(answer.headers ?? {})) {
    // The browser sets the length of the body itself (a forbidden header name).
    if (typeof value === 'string' && name.toLowerCase() !== 'content-length') headers.set(name, value);
  }
  let response: Response;
  try {
    response = await fetch(target, { method: 'PUT', headers, body: file, credentials: 'omit', signal });
  } catch {
    throw new CourseFileUploadError('L’envoi du fichier a échoué. Vérifiez votre connexion et réessayez.');
  }
  if (!response.ok) throw new CourseFileUploadError('L’envoi du fichier a échoué. Réessayez.');
  return { uploadKey: answer.uploadKey, fileName: answer.fileName };
}
