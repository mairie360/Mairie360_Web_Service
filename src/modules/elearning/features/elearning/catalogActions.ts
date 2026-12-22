import { leaveForLogin } from "./session-expiry";
import { BffRequestError, type BffErrorDetail } from "../../lib/bff-client";
import { InvalidCatalogResponseError } from '../../lib/catalog-response';
import {
  completeCourseContent,
  createCourse,
  deleteCourse,
  getCatalog,
  rateCourse,
  startCourse,
  updateCourse,
  type ElearningCatalogResponse,
  type ElearningCourse,
} from "../../lib/elearning-api";

// Actions du catalogue, séparées de ElearningModule.tsx pour être testées sans DOM
// (tests/elearning.bff-mocks.test.cjs). Le composant ne fait que brancher ses setters React.

export type CatalogView = {
  setCatalogResponse: (
    update: (current: ElearningCatalogResponse | null) => ElearningCatalogResponse | null,
  ) => void;
  setLoading: (loading: boolean) => void;
  setError: (message: string | null) => void;
  /** MAIR-920: `title` is the toast title of the action outcome (« Impossible de commencer »…). */
  setMutationError: (message: string | null, title?: string) => void;
  setMutationSuccess?: (message: string | null, title?: string) => void;
};

/** MAIR-932: a save the BFF refused field by field (400); the form shows each message under its field. */
export interface CourseSaveRefusal {
  fieldErrors: BffErrorDetail[];
}

/** Cours tel que produit par le formulaire de lib-components (`statusValue` y est une chaîne libre). */
export type CatalogCourseInput = Omit<ElearningCourse, "statusValue"> & { statusValue?: string };

const COURSE_STATUSES: ReadonlyArray<NonNullable<ElearningCourse["statusValue"]>> = [
  "not-started",
  "in-progress",
  "completed",
];

function isCourseStatus(value: string | undefined): value is ElearningCourse["statusValue"] {
  return COURSE_STATUSES.some((status) => status === value);
}

/** Aligne un cours du formulaire sur le contrat : un statut hors enum n'est pas envoyé (champ optionnel). */
export function toContractCourse({ statusValue, ...course }: CatalogCourseInput): ElearningCourse {
  return isCourseStatus(statusValue) ? { ...course, statusValue } : course;
}

class RatingNotConfirmedError extends Error {
  constructor() {
    super("La note n’a pas été enregistrée. Votre sélection est conservée ; réessayez.");
  }
}

class LearnerNotConfirmedError extends Error {}

class CourseUpdateNotConfirmedError extends Error {
  constructor() {
    super("La modification n’a pas été confirmée pour cette formation. Vos saisies et les dernières données confirmées sont conservées.");
  }
}

function confirmsContent(
  response: Awaited<ReturnType<typeof completeCourseContent>>,
  chapterId: string,
  contentId: string,
  completed: boolean,
) {
  if (!chapterId.trim() || !contentId.trim() || response.chapter.id !== chapterId ||
      response.content.id !== contentId || response.content.completed !== completed) return false;

  const chapters = response.chapters.filter((chapter) => chapter.id === chapterId);
  if (chapters.length !== 1) return false;
  const contents = chapters[0].contents?.filter((content) => content.id === contentId) ?? [];
  return contents.length === 1 && contents[0].completed === completed;
}

export function getErrorMessage(error: unknown) {
  if (error instanceof BffRequestError || error instanceof InvalidCatalogResponseError || error instanceof RatingNotConfirmedError ||
      error instanceof LearnerNotConfirmedError || error instanceof CourseUpdateNotConfirmedError) return error.message;
  return "Une erreur inattendue est survenue.";
}

export function replaceCatalogCourse(
  current: ElearningCatalogResponse | null,
  course: ElearningCourse,
): ElearningCatalogResponse | null {
  if (!current) return current;

  return {
    ...current,
    catalog: {
      ...current.catalog,
      courses: current.catalog.courses.map((currentCourse) =>
        currentCourse.id === course.id ? course : currentCourse,
      ),
    },
  };
}

export function createCatalogActions(
  view: CatalogView,
  onUnauthorized: () => Promise<void> = leaveForLogin((message) => view.setMutationError(message)),
) {
  let catalogRevision = 0;
  let pendingLearner: { key: string; result: Promise<boolean> } | null = null;
  const pendingDeletions = new Map<string, Promise<boolean>>();

  // Share an identical in-flight result, including its catalogue refresh. React
  // has not necessarily disabled a button before another click is dispatched.
  function runLearnerAction(key: string, run: () => Promise<boolean>) {
    if (pendingLearner) {
      return pendingLearner.key === key ? pendingLearner.result : Promise.resolve(false);
    }
    const result = Promise.resolve().then(run).finally(() => { pendingLearner = null; });
    pendingLearner = { key, result };
    return result;
  }

  function updateConfirmedCatalogCourses(update: (courses: ElearningCourse[]) => ElearningCourse[]) {
    catalogRevision += 1;
    view.setLoading(false);
    view.setCatalogResponse((current) => current ? {
      ...current,
      catalog: {
        ...current.catalog,
        courses: update(current.catalog.courses),
      },
    } : current);
  }

  function updateConfirmedCourse(courseId: string, update: (course: ElearningCourse) => ElearningCourse) {
    updateConfirmedCatalogCourses((courses) =>
      courses.map((course) => course.id === courseId ? update(course) : course),
    );
  }

  async function handleFailure(error: unknown, report: (message: string, title?: string) => void, title?: string) {
    if (error instanceof BffRequestError && error.status === 401) {
      await onUnauthorized();
      return;
    }

    report(getErrorMessage(error), title);
  }

  async function loadCatalog() {
    const revision = ++catalogRevision;
    view.setLoading(true);

    try {
      const response = await getCatalog({ cache: "no-store" });
      if (revision === catalogRevision) {
        view.setCatalogResponse(() => response);
        view.setError(null);
      }
    } catch (error) {
      // Session rejection must still leave the page, even for a superseded request.
      if (revision === catalogRevision || (error instanceof BffRequestError && error.status === 401)) {
        await handleFailure(error, view.setError);
      }
    } finally {
      if (revision === catalogRevision) view.setLoading(false);
    }
  }

  async function mutateThenReload(mutation: () => Promise<unknown>, failureTitle?: string): Promise<boolean> {
    const result = await saveThenReload(mutation, failureTitle);
    return result === true;
  }

  /** Like mutateThenReload, but a 400 naming fields goes back to the form (MAIR-932). */
  async function saveThenReload(mutation: () => Promise<unknown>, failureTitle?: string): Promise<boolean | CourseSaveRefusal> {
    view.setMutationError(null);
    view.setMutationSuccess?.(null);

    try {
      await mutation();
      await loadCatalog();
      // loadCatalog reports refresh failures separately. The mutation has already
      // been confirmed, so a retained form must not resend it on a refresh retry.
      return true;
    } catch (error) {
      if (error instanceof BffRequestError && error.status === 400 && error.details.length) {
        view.setMutationError("Certains champs sont refusés par le service de formation. Corrigez-les puis réessayez.", failureTitle);
        return { fieldErrors: error.details };
      }
      await handleFailure(error, view.setMutationError, failureTitle);
      return false;
    }
  }

  async function startCatalogCourse(courseId: string) {
    view.setMutationError(null);
    view.setMutationSuccess?.(null);

    try {
      const { course } = await startCourse(courseId);
      if (!courseId.trim() || course.id !== courseId) {
        throw new LearnerNotConfirmedError("Le démarrage n’a pas été confirmé. Les dernières données de votre formation restent affichées.");
      }
      // A catalogue request started before this confirmed mutation is now stale.
      catalogRevision += 1;
      view.setLoading(false);
      view.setCatalogResponse((current) => replaceCatalogCourse(current, course));
      view.setMutationSuccess?.(`« ${course.title} » est ouverte.`, "Formation commencée");
      // Start returns only the confirmed course, not the official statistics.
      // Retain it even if this GET fails; retry must never repeat the start POST.
      await loadCatalog();
      return true;
    } catch (error) {
      await handleFailure(error, view.setMutationError, "Impossible de commencer");
      return false;
    }
  }

  return {
    loadCatalog,
    startCourse: (courseId: string) =>
      runLearnerAction(`start:${courseId}`, () => startCatalogCourse(courseId)),
    /** `onConfirmed` receives whether the chapter is complete for the service, once it confirmed the content. */
    completeContent: (
      courseId: string,
      chapterId: string,
      contentId: string,
      completed = true,
      onConfirmed?: (chapterCompleted: boolean) => void,
    ) =>
      runLearnerAction(`complete:${JSON.stringify([courseId, chapterId, contentId, completed])}`, () =>
        mutateThenReload(async () => {
          const response = await completeCourseContent(courseId, contentId, { chapterId, completed }).catch((error: unknown) => {
            // MAIR-1405: the service completes a chapter only once the previous ones are completed (409).
            if (error instanceof BffRequestError && error.status === 409) {
              throw new LearnerNotConfirmedError("Terminez d’abord les chapitres précédents avant de valider celui-ci.");
            }
            throw error;
          });
          // The published receipt repeats both target identities and its final
          // content state. A 2xx alone must not tick another learner resource.
          if (!confirmsContent(response, chapterId, contentId, completed)) {
            throw new LearnerNotConfirmedError("La progression n’a pas été confirmée. Les derniers contenus et états confirmés restent affichés.");
          }
          updateConfirmedCourse(courseId, (course) => ({
            ...course,
            progress: response.progress,
            ...(course.details ? { details: {
              ...course.details,
              progress: response.progress,
              completed: response.completed,
              chapters: response.chapters,
            } } : {}),
          }));
          // The contract leaves the flag of the chapter optional: a completed course says it too.
          const chapterCompleted = response.chapter.completed === true || response.completed;
          onConfirmed?.(chapterCompleted);
          // MAIR-1506: a chapter with several contents is announced once, when the service says it is complete.
          if (completed && chapterCompleted) {
            view.setMutationSuccess?.(
              response.completed ? "Vous avez suivi tous les chapitres." : "Votre progression est enregistrée.",
              response.completed ? "Formation terminée" : "Chapitre terminé",
            );
          }
        }, "Progression non enregistrée"),
      ),
    rateCourse: (courseId: string, rating: number) =>
      runLearnerAction(`rating:${JSON.stringify([courseId, rating])}`, () =>
        mutateThenReload(async () => {
          const response = await rateCourse(courseId, rating);
          // A 2xx response alone does not acknowledge the learner's note. Keep
          // the previous confirmation and return false to the shared reader.
          if (!response.submitted) throw new RatingNotConfirmedError();
          const myRating = response.myRating ?? rating;
          updateConfirmedCourse(courseId, (course) => ({
            ...course,
            rating: response.rating,
            ratingCount: response.ratingCount,
            ratingDistribution: response.ratingDistribution,
            ...(course.details ? { details: {
              ...course.details,
              rating: response.rating,
              ratingLabel: response.ratingLabel,
              ratingDistribution: response.ratingDistribution,
              completionRating: {
                ...course.details.completionRating,
                submitted: response.submitted,
                initialValue: myRating,
              },
            } } : {}),
          }));
          view.setMutationSuccess?.(`Votre note : ${myRating}/5.`, "Merci pour votre avis");
        }, "Note non envoyée"),
      ),
    createCourse: (course: CatalogCourseInput) =>
      saveThenReload(async () => {
        const response = await createCourse(toContractCourse(course));
        // Keep server-confirmed data, never the submitted draft or invented counters.
        updateConfirmedCatalogCourses((courses) =>
          courses.some((current) => current.id === response.course.id)
            ? courses.map((current) => current.id === response.course.id ? response.course : current)
            : [...courses, response.course],
        );
        view.setMutationSuccess?.(`« ${response.course.title} » est disponible dans le catalogue.`, "Formation créée");
      }, "Formation non créée"),
    updateCourse: (course: CatalogCourseInput) =>
      saveThenReload(async () => {
        const courseId = course.id;
        const response = await updateCourse(toContractCourse(course));
        // PATCH addresses an existing resource. Unlike creation, its receipt
        // cannot rename its identity or confirm another catalogue course.
        if (!courseId.trim() || response.course.id !== courseId) throw new CourseUpdateNotConfirmedError();
        updateConfirmedCourse(courseId, () => response.course);
        view.setMutationSuccess?.(`« ${response.course.title} » est à jour.`, "Formation modifiée");
      }, "Formation non modifiée"),
    deleteCourse: (courseId: string) => {
      const pending = pendingDeletions.get(courseId);
      if (pending) return pending;
      // Keep this flight through its refresh: repeated clicks must not replay a
      // destructive request while its confirmation is still being consumed.
      const result = Promise.resolve().then(() => mutateThenReload(async () => {
        const response = await deleteCourse(courseId);
        if (!response.deleted || response.courseId !== courseId) {
          throw new Error("Course deletion was not confirmed.");
        }
        updateConfirmedCatalogCourses((courses) => courses.filter((course) => course.id !== courseId));
        view.setMutationSuccess?.('La formation a été retirée du catalogue.', 'Formation supprimée');
      }, 'Formation non supprimée')).finally(() => { pendingDeletions.delete(courseId); });
      pendingDeletions.set(courseId, result);
      return result;
    },
  };
}

export type CatalogActions = ReturnType<typeof createCatalogActions>;
