/** A learner action: `false` (or a rejected promise) when the service did not confirm it. */
export type ElearningLearnerActionResult = void | boolean | Promise<void | boolean>;

/** Rating of a finished course, as the BFF describes it. */
export interface ElearningCourseCompletionRating {
  title?: string;
  initialValue?: number;
  submitted?: boolean;
  max?: number;
  disabled?: boolean;
  onSubmit?: (rating: number) => ElearningLearnerActionResult;
}

export type ElearningCourseContentType = 'video' | 'pdf' | 'document' | 'link' | 'quiz' | 'audio' | 'other';

export interface ElearningCourseContentItem {
  id: string;
  title: string;
  type: ElearningCourseContentType;
  description?: string;
  duration?: string;
  durationSeconds?: number;
  fileName?: string;
  href?: string;
  /** Key of the file uploaded for a new PDF or video (the administrator's course form only). */
  uploadKey?: string;
  completed?: boolean;
  required?: boolean;
}

export interface ElearningCourseChapter {
  id: string;
  title: string;
  description?: string;
  /** Sum of the durations of its resources, computed by the BFF: never typed in the form. */
  duration?: string;
  completed?: boolean;
  active?: boolean;
  contents?: ElearningCourseContentItem[];
}

export type ElearningCourseRatingValue = 1 | 2 | 3 | 4 | 5;

export type ElearningCourseRatingDistribution = Partial<Record<ElearningCourseRatingValue, number>>;

export interface ElearningCourseRatingSummary {
  rating: number;
  ratingCount: number;
  ratingDistribution: ElearningCourseRatingDistribution;
}

export interface ElearningCourseProgressSummary {
  progress: number;
  completedRequiredContents: number;
  totalRequiredContents: number;
  completedChapters: number;
  totalChapters: number;
  completed: boolean;
  chapters: ElearningCourseChapter[];
}

export interface ElearningCourseContentCompletePayload extends ElearningCourseProgressSummary {
  chapter: ElearningCourseChapter;
  content: ElearningCourseContentItem;
}

export interface ElearningCourseDetails {
  title: string;
  subtitle?: string;
  description: string;
  instructor?: string;
  duration?: string;
  rating?: number | string;
  ratingLabel?: string;
  ratingDistribution?: ElearningCourseRatingDistribution;
  progress?: number;
  completed?: boolean;
  completionRating?: ElearningCourseCompletionRating;
  chapters: ElearningCourseChapter[];
  actionLabel?: string;
  onAction?: () => void;
  onContentComplete?: (payload: ElearningCourseContentCompletePayload) => ElearningLearnerActionResult;
}
