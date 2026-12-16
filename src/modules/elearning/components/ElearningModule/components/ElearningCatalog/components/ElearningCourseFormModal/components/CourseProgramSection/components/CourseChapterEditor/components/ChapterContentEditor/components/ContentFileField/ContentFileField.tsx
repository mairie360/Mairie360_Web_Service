import { useEffect, useRef, useState } from 'react';
import { FileField } from '@mairie360/lib-components/primitives';

import {
  COURSE_FILE_RULES,
  courseFileError,
  uploadCourseFile,
  type UploadedContentType,
} from '@/modules/elearning/lib/course-file-upload';

export type CourseFileUploader = (type: UploadedContentType, file: File, signal?: AbortSignal) => Promise<{ uploadKey: string; fileName: string }>;

export interface ContentFileFieldProps {
  /** Id of the input, the target of the form's « first error » focus. */
  id: string;
  type: UploadedContentType;
  /** Stored name of the file already sent, if any. */
  fileName?: string;
  uploaded: boolean;
  /** Error of the form (file missing, refused by the service). */
  error?: string;
  /** Called with the key and stored name once the file is in the storage, with nothing while a new file is sent. */
  onUploaded: (upload: { uploadKey?: string; fileName?: string }) => void;
  upload?: CourseFileUploader;
}

/**
 * The file of a new PDF or video. It is sent to the storage as soon as it is chosen, so that saving the
 * course only names it; choosing another file replaces it.
 */
export const ContentFileField = ({ id, type, fileName, uploaded, error, onUploaded, upload = uploadCourseFile }: ContentFileFieldProps) => {
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<{ sending: boolean; message?: string }>({ sending: false });
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const choose = async (chosen: File[]) => {
    const file = chosen[0];
    pending.current?.abort();
    setFiles(file ? [file] : []);
    onUploaded({ uploadKey: undefined, fileName: undefined });
    if (!file) return setStatus({ sending: false });
    const refused = courseFileError(type, file);
    if (refused) return setStatus({ sending: false, message: refused });
    const controller = new AbortController();
    pending.current = controller;
    setStatus({ sending: true });
    try {
      const sent = await upload(type, file, controller.signal);
      if (controller.signal.aborted) return;
      onUploaded(sent);
      setStatus({ sending: false });
    } catch (failure) {
      if (controller.signal.aborted) return;
      setStatus({ sending: false, message: failure instanceof Error && failure.message ? failure.message : 'L’envoi du fichier a échoué. Réessayez.' });
    }
  };

  const hint = status.sending
    ? 'Envoi du fichier en cours…'
    : uploaded && fileName ? `Fichier envoyé : ${fileName}` : undefined;
  return (
    <FileField
      id={id}
      className="sm:col-span-2"
      label={type === 'pdf' ? 'Fichier PDF' : 'Fichier vidéo'}
      accept={COURSE_FILE_RULES[type].accept}
      constraint={COURSE_FILE_RULES[type].constraint}
      required
      files={files}
      hint={hint}
      error={status.message ?? (status.sending ? undefined : error)}
      aria-busy={status.sending || undefined}
      onChange={(chosen) => { void choose(chosen); }}
    />
  );
};
