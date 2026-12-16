import { Checkbox, DeleteButton, SelectField, TextField } from '@mairie360/lib-components/primitives';

import { ContentFileField, type CourseFileUploader } from './components/ContentFileField';
import type { ElearningCourseContentItem, ElearningCourseContentType } from '@/modules/elearning/components/ElearningModule/components/ElearningCatalog/course-types';
import { contentTypeOptionsFor, needsUpload, resourcePatch, typePatch } from '@/modules/elearning/components/ElearningModule/components/ElearningCatalog/components/ElearningCourseFormModal/course-form-values';

export interface ChapterContentEditorProps {
  content: ElearningCourseContentItem;
  contentIndex: number;
  chapterIndex: number;
  removable: boolean;
  /** Unsafe address of a link (MAIR-703). */
  linkError?: string;
  /** Other refused fields, by input id (MAIR-932). */
  fieldErrors?: Record<string, string>;
  onChange: (patch: Partial<ElearningCourseContentItem>) => void;
  onRemove: () => void;
  /** Sends the file of a new PDF or video (the real storage by default). */
  uploadFile?: CourseFileUploader;
}

/** One resource of a chapter: title, type, duration, link or file (sent to the storage for a new PDF or video), description, required flag. */
export const ChapterContentEditor = ({ content, contentIndex, chapterIndex, removable, linkError, fieldErrors = {}, onChange, onRemove, uploadFile }: ChapterContentEditorProps) => (
  <div className="rounded-md border border-[var(--mairie-border)] bg-[var(--mairie-surface)] p-3">
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs font-bold uppercase tracking-wide text-[var(--mairie-muted)]">Ressource {contentIndex + 1}</p>
      <DeleteButton size="xs" aria-label={`Supprimer la ressource ${contentIndex + 1} du chapitre ${chapterIndex + 1}`} disabled={!removable} onClick={onRemove} />
    </div>
    <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <TextField id={`content-title-${content.id}`} className="lg:col-span-2" label="Titre" required error={fieldErrors[`content-title-${content.id}`]} value={content.title} onChange={(event) => onChange({ title: event.target.value })} />
      <SelectField<ElearningCourseContentType> id={`content-type-${content.id}`} label="Type" placeholder={null} options={contentTypeOptionsFor(content)} error={fieldErrors[`content-type-${content.id}`]} value={content.type} onChange={(type) => onChange(typePatch(content, type))} />
      <TextField id={`content-duration-${content.id}`} label="Durée" placeholder="12 min" error={fieldErrors[`content-duration-${content.id}`]} value={content.duration ?? ''} onChange={(event) => onChange({ duration: event.target.value })} />
      {needsUpload(content) ? (
        <ContentFileField
          key={`${content.id}-${content.type}`}
          id={`content-resource-${content.id}`}
          type={content.type as 'pdf' | 'video'}
          fileName={content.fileName}
          uploaded={Boolean(content.uploadKey)}
          error={linkError}
          upload={uploadFile}
          onUploaded={(upload) => onChange(upload)}
        />
      ) : (
        <TextField id={`content-resource-${content.id}`} className="sm:col-span-2" label="Lien ou fichier" placeholder="https://… ou support.pdf" error={linkError} value={content.href ?? content.fileName ?? ''} onChange={(event) => onChange(resourcePatch(content.type, event.target.value))} />
      )}
      <TextField id={`content-description-${content.id}`} className="sm:col-span-2" label="Description" error={fieldErrors[`content-description-${content.id}`]} value={content.description ?? ''} onChange={(event) => onChange({ description: event.target.value })} />
    </div>
    <Checkbox
      className="mt-3"
      label="Ressource obligatoire pour terminer la formation"
      checked={content.required !== false}
      onChange={(event) => onChange({ required: event.target.checked })}
    />
  </div>
);
