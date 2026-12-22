"use client";
import { subscribePageReturn } from '@mairie360/lib-components/shared';

import { useRouter } from "next/navigation";
import { useFrameSlot } from "@/components/AppFrame";
import { ToastProvider } from "@mairie360/lib-components/primitives";

import { ElearningCatalog } from './components/ElearningCatalog';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logout, navigateToLogin } from '../../lib/auth-session';
import type { ElearningCatalogResponse } from '../../lib/elearning-api';
import { courseIdFromSearch, urlWithoutCourse } from '../../lib/course-query';
import { CourseReviewPanel } from './components/CourseReviewPanel';
import { CoursePlayer } from './components/CoursePlayer';
import { elearningLearnerPort } from '../../features/elearning/learnerFeatures';
import type { LearnerFeaturePort, ReviewDraft } from '../../features/elearning/learnerFeatures';
import { createCatalogActions } from '../../features/elearning/catalogActions';
import { createInsightActions, type InsightState } from '../../features/elearning/insightActions';
import { createEnrolmentActions } from '../../features/elearning/enrolmentActions';
import type { AdminStatsResponse, TrainingTimeResponse } from '../../lib/elearning-api';
import { pinnedBffCapabilities } from '../../features/elearning/bffCapabilities';
import type { CatalogCapabilities } from '../../features/elearning/bffCapabilities';
import { withCategoryReset, withStatusReset } from '../../features/elearning/catalogFilters';
import { usePageUrlState } from '@/lib/use-page-url-state';
import { pageStateUrl } from '@/lib/page-url-state';
import { parseCatalogResponse, type InitialCatalog } from '../../lib/catalog-response';
import { catalogUrlSchema } from '../../features/elearning/catalogQuery';
import { CatalogLoading } from './components/CatalogLoading';
import { CatalogReadError } from './components/CatalogReadError';
import { CatalogToasts } from './components/CatalogToasts';
import { LogoutErrorNotice } from './components/LogoutErrorNotice';
import { MissingCourseNotice } from './components/MissingCourseNotice';
import {
  categoryOptionsFor,
  catalogHref,
  catalogTitle,
  courseHref,
  offeredFilter,
  pageSubtitle,
  REQUIREMENT_FILTERS,
  SOURCE_FILTERS,
  STATUS_FILTERS,
  type CatalogFeedback,
  withChapterDurations,
  type CatalogCourse,
  type ContentCompletePayload,
} from './module-model';
import { useResourceDownload } from './use-resource-download';
import { saveFile } from './save-file';

/**
 * Global search of the shared header: the same-origin `GET /search`, which the contract proxy forwards to
 * BFF_Elearning. Created once so the header does not restart its debounced search on every render.
 */

/** Set when the agent leaves the course screen: the catalog page confirms the saved progress once. */
const LEFT_COURSE_KEY = 'mairie360.elearning.left-course';
/** Set once the service confirmed a completed chapter; only then does leaving the course say the progress is saved. */
const SAVED_PROGRESS_KEY = 'mairie360.elearning.progress-saved';

export function ElearningModule({
  learnerPort = elearningLearnerPort,
  capabilities = pinnedBffCapabilities,
  initialState,
  commune,
  initialSearch,
  focus = false,
}: {
  learnerPort?: LearnerFeaturePort; capabilities?: CatalogCapabilities; initialState?: InitialCatalog; initialSearch?: string; commune?: string;
  /** The course screen (`/e-learning/lecture?play=<id>`): a focused task rendered outside the shared shell. */
  focus?: boolean;
} = {}) {
  const router = useRouter();
  const [initial] = useState(() => {
    if (!initialState?.data) return initialState;
    try { return { ...initialState, data: parseCatalogResponse(initialState.data) }; }
    catch { return { data: null, error: 'Les données des formations reçues sont incohérentes. Réessayez.', status: 502 }; }
  });
  const pageUrl = usePageUrlState(catalogUrlSchema, initialSearch ?? (initial === undefined ? undefined : ''));
  const [historyRevision, setHistoryRevision] = useState(0);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>({});
  const resourceDownload = useResourceDownload(learnerPort);
  const [catalogResponse, setCatalogResponse] =
    useState<ElearningCatalogResponse | null>(() => initial?.data ?? null);
  const [loading, setLoading] = useState(initial === undefined);
  const [error, setError] = useState<string | null>(() => initial?.error ?? null);
  const [feedback, setFeedback] = useState<CatalogFeedback[]>([]);
  const feedbackId = useRef(0);
  const report = useCallback((tone: CatalogFeedback['tone'], title: string, message?: string) =>
    setFeedback(current => [...current, { id: ++feedbackId.current, tone, title, message }]), []);
  const setMutationError = useCallback((message: string | null, title?: string) => {
    if (message) report('danger', title ?? 'Action impossible', message);
  }, [report]);
  const setMutationSuccess = useCallback((message: string | null, title?: string) => {
    if (message) report('success', title ?? message, title ? message : undefined);
  }, [report]);
  const feedbackShown = useCallback((id: number) => setFeedback(current => current.filter(item => item.id !== id)), []);
  const [requestedCourseId, setRequestedCourseId] = useState<string | null>(() => courseIdFromSearch(initialSearch ?? ''));

  const [logoutError, setLogoutError] = useState("");
  const logoutPending = useRef(false);
  const requestLogout = async () => {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try { await logout(); }
    catch (error) { setLogoutError(error instanceof Error ? error.message : "La déconnexion reste à vérifier."); }
    finally { logoutPending.current = false; }
  };

  const actions = useMemo(
    () =>
      createCatalogActions({
        setCatalogResponse,
        setLoading,
        setError,
        setMutationError,
        setMutationSuccess,
      }),
    [setMutationError, setMutationSuccess],
  );

  useEffect(() => {
    if (initial === undefined) void actions.loadCatalog();
  }, [actions, initial]);

  // E-learning V2 (MAIR-1144, MAIR-1150): the training time of the agent, the indicators of the administrator.
  const [trainingTime, setTrainingTime] = useState<{ value?: TrainingTimeResponse; state: InsightState }>({ state: 'loading' });
  const [adminStats, setAdminStats] = useState<{ value?: AdminStatsResponse; state: InsightState }>({ state: 'loading' });
  const insights = useMemo(() => createInsightActions({
    setTrainingTime: (value, state) => setTrainingTime(current => ({ value: value ?? (state === 'loading' ? current.value : undefined), state })),
    setAdminStats: (value, state) => setAdminStats(current => ({ value: value ?? (state === 'loading' ? current.value : undefined), state })),
    report,
  }, saveFile), [report]);
  // MAIR-817: the administrator enrols and unenrols agents (« Agents inscrits » of a course).
  const enrolment = useMemo(() => createEnrolmentActions(report), [report]);
  const [year] = useState(() => new Date().getFullYear());
  const isAdmin = catalogResponse ? catalogResponse.user?.isAdmin === true : undefined;
  // Read once the catalogue says who the caller is; a role change (another session) reads the other side.
  useEffect(() => {
    if (isAdmin === undefined) return;
    if (isAdmin) void insights.loadAdminStats();
    else void insights.loadTrainingTime(year);
  }, [insights, isAdmin, year]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const page = document;
    const refresh = () => { if (!page.hidden && !loading) void actions.loadCatalog(); };
    const unsubscribe = subscribePageReturn(refresh);
    return () => unsubscribe();
  }, [actions, loading]);

  useEffect(() => {
    const browserWindow = window;
    const syncRequestedCourse = () =>
      setRequestedCourseId(courseIdFromSearch(browserWindow.location.search));
    const receiveHistory = () => { syncRequestedCourse(); setHistoryRevision(revision => revision + 1); };

    syncRequestedCourse();
    browserWindow.addEventListener("popstate", receiveHistory);
    return () => browserWindow.removeEventListener("popstate", receiveHistory);
  }, []);

  const clearRequestedCourse = () => {
    const nextUrl = urlWithoutCourse(window.location.href);
    if (nextUrl) window.history.replaceState(window.history.state, "", nextUrl);
    resourceDownload.abort();
    setRequestedCourseId(null);
  };

  const handleContentComplete = async (
    course: CatalogCourse,
    payload: ContentCompletePayload,
    onConfirmed?: (chapterCompleted: boolean) => void,
  ) => {
    // `completed: false` un-ticks a content ticked by mistake: the BFF marks its whole chapter as not completed.
    const completed = payload.content.completed ?? true;
    const saved = await actions.completeContent(course.id, payload.chapter.id, payload.content.id, completed, onConfirmed);
    // MAIR-1405 (F54): « Progression enregistrée » is only shown for a progress the service confirmed.
    if (saved && completed) {
      try { window.sessionStorage.setItem(SAVED_PROGRESS_KEY, '1'); } catch { /* No storage: the confirmation is skipped. */ }
    }
    return saved;
  };

  const catalog = catalogResponse?.catalog;
  // The dev BFF contract no longer requires `chapters[].duration` (the E-learning API has none), while the published
  // library still types it as a string: present an empty duration rather than failing the type check or the reader.
  const catalogCourses = useMemo(() => (catalog ? withChapterDurations(catalog.courses) : []), [catalog]);
  const categoryOptions = categoryOptionsFor(catalog, catalogCourses);
  const category = offeredFilter(categoryOptions, pageUrl.state.category);
  const statusFilter = offeredFilter(STATUS_FILTERS, pageUrl.state.status);
  const requirementFilter = offeredFilter(REQUIREMENT_FILTERS, pageUrl.state.requirement);
  const sourceFilter = offeredFilter(SOURCE_FILTERS, pageUrl.state.source);
  const requestedCourseMissing =
    requestedCourseId !== null &&
    !!catalog &&
    !catalog.courses.some((course) => course.id === requestedCourseId);
  const user = catalogResponse?.user;
  // MAIR-1148: `?play=<id>` names the course of the course screen, which only its own route shows (`focus`); the
  // browser back button leaves it.
  const playId = pageUrl.state.play;
  // The search and the filters of the catalogue, carried by the address of the course screen for the way back.
  const screenSearch = pageStateUrl('https://front.invalid/', pageUrl.state, catalogUrlSchema).split('?')[1] ?? '';
  const playingCourse = focus && playId ? catalogCourses.find((course) => course.id === playId) : undefined;
  // A `?play=` link to the catalog opens the course screen; a course screen without a known course goes back.
  const misplaced = focus ? Boolean(catalog) && !playingCourse : pageUrl.ready && Boolean(playId);
  useEffect(() => {
    if (misplaced) router.replace(focus ? catalogHref(screenSearch) : courseHref(playId, screenSearch));
  }, [misplaced, focus, playId, router, screenSearch]);
  // Leaving the course screen any way (back button included) cancels its pending download.
  const playingId = playingCourse?.id;
  const abortDownload = resourceDownload.abort;
  useEffect(() => () => abortDownload(), [playingId, abortDownload]);
  // The course screen has its own route, outside the shell of the front: opening and leaving it are navigations.
  const playCourse = (course: CatalogCourse) => router.push(courseHref(course.id, screenSearch));
  const leaveCourse = () => {
    resourceDownload.abort();
    // The catalog is another page: it shows the confirmation when it opens.
    try {
      if (window.sessionStorage.getItem(SAVED_PROGRESS_KEY) === '1') window.sessionStorage.setItem(LEFT_COURSE_KEY, '1');
      window.sessionStorage.removeItem(SAVED_PROGRESS_KEY);
    } catch { /* No storage: the confirmation is skipped. */ }
    router.push(catalogHref(screenSearch));
  };
  useEffect(() => {
    if (focus) return;
    try {
      if (window.sessionStorage.getItem(LEFT_COURSE_KEY) !== '1') return;
      window.sessionStorage.removeItem(LEFT_COURSE_KEY);
    } catch { return; }
    report('info', 'Progression enregistrée', 'Vous pouvez reprendre la formation où vous l’avez laissée.');
  }, [focus, report]);
  // The shared shell shows the account of the catalog while it has none, and signs out through the section.
  useFrameSlot({ user: user?.name ? { name: user.name, role: user.role } : undefined, commune, onLogout: requestLogout });
  const review = (course: CatalogCourse) => <CourseReviewPanel key={course.id} courseId={course.id}
    completed={course.details?.completed === true || course.details?.progress === 100}
    draft={reviewDrafts[course.id] ?? { rating: 5, comment: '' }}
    onDraftChange={draft => setReviewDrafts(current => ({ ...current, [course.id]: draft }))}
    port={learnerPort} />;

  return (
    <ToastProvider regionLabel="Notifications de la formation" closeLabel="Fermer la notification" placement="top-end">
    <CatalogToasts feedback={feedback} onShown={feedbackShown} />
    {focus ? (playingCourse ? (
      <CoursePlayer
        key={playingCourse.id}
        course={playingCourse}
        onExit={leaveCourse}
        onContentComplete={handleContentComplete}
        onContentDownload={resourceDownload.download}
        canCompleteContent={learnerPort.canCompleteResource ? (course, content) => learnerPort.canCompleteResource!(course.id, content.id) : undefined}
        onRatingSubmit={capabilities.courseRating ? (course, rating) => actions.rateCourse(course.id, rating) : undefined}
        onCertificateDownload={course => insights.downloadCourseCertificate(course.id)}
        review={review(playingCourse)}
      />
    ) : (
      // The course is being read, could not be read, or the page is going back to the catalog.
      <main className="mx-auto flex min-w-0 w-full max-w-[1240px] flex-col gap-6 p-6">
        {(loading || misplaced) && !error && <CatalogLoading subtitle={pageSubtitle(user?.isAdmin)} catalogTitle={catalogTitle(user?.isAdmin)} />}
        <CatalogReadError hasCatalog={Boolean(catalog)} loading={loading} error={error} onRetry={() => void actions.loadCatalog()}
          subtitle={pageSubtitle(user?.isAdmin)} catalogTitle={catalogTitle(user?.isAdmin)} />
      </main>
    )) : (
    <>
      {/* The module area of the collapsible shell has no padding: the page gives the mockup's 24 px, in a centred column. */}
      <div className="mx-auto flex min-w-0 w-full max-w-[1240px] flex-col gap-6 p-6">
      {logoutError && <LogoutErrorNotice message={logoutError} onBackToLogin={() => navigateToLogin({ explicit: true })} />}
      {/* MAIR-1382: a failed read keeps its error card while it is retried (the retry button shows the wait). */}
      {loading && !catalog && !error && <CatalogLoading subtitle={pageSubtitle(user?.isAdmin)} catalogTitle={catalogTitle(user?.isAdmin)} />}

      <CatalogReadError
        hasCatalog={Boolean(catalog)}
        loading={loading}
        error={error}
        onRetry={() => void actions.loadCatalog()}
        subtitle={pageSubtitle(user?.isAdmin)}
        catalogTitle={catalogTitle(user?.isAdmin)}
      />

      {requestedCourseMissing && <MissingCourseNotice onShowCatalog={clearRequestedCourse} />}

      {catalog && pageUrl.ready && (
        <ElearningCatalog
          key={`${requestedCourseId === null ? 'catalog' : `course:${requestedCourseId}`}:${historyRevision}`}
          defaultSearch={pageUrl.state.q}
          defaultCategory={category}
          defaultStatus={statusFilter}
          defaultRequirement={requirementFilter}
          defaultSource={sourceFilter}
          onSourceChange={value => pageUrl.update({ source: value })}
          onSearchChange={value => pageUrl.update({ q: value }, 'replace')}
          onCategoryChange={value => pageUrl.update({ category: value })}
          onStatusChange={value => pageUrl.update({ status: value })}
          onRequirementChange={value => pageUrl.update({ requirement: value })}
          initialCourseId={requestedCourseId}
          onCourseClose={clearRequestedCourse}
          subtitle={pageSubtitle(user?.isAdmin)}
          courses={catalogCourses}
          adminStats={adminStats.value}
          adminStatsState={adminStats.state}
          onRefreshStats={() => void insights.loadAdminStats()}
          onRemindLateAgents={agents => insights.remindLateAgents(agents)}
          enrolment={capabilities.courseManagement ? enrolment : undefined}
          onEnrolmentChanged={() => { void actions.loadCatalog(); void insights.loadAdminStats(); }}
          trainingTime={trainingTime.value}
          trainingTimeState={trainingTime.state}
          onTrainingTimeRetry={() => void insights.loadTrainingTime(year)}
          onDownloadCertificates={() => insights.downloadYearCertificates(year)}
          categories={withCategoryReset(catalog.categories)}
          statuses={withStatusReset(catalog.statuses)}
          currentUserRole={
            user?.isAdmin ? "administrator" : "user"
          }
          onCourseAction={(course) => actions.startCourse(course.id)}
          onPlayCourse={playCourse}
          onNotice={title => report('info', title)}
          onCreateCourse={capabilities.courseManagement ? (course) => actions.createCourse(course) : undefined}
          onUpdateCourse={capabilities.courseManagement ? (course) => actions.updateCourse(course) : undefined}
          onDeleteCourse={capabilities.courseManagement ? (course) => void actions.deleteCourse(course.id) : undefined}
        />
      )}
      </div>
    </>
    )}
    </ToastProvider>
  );
}
