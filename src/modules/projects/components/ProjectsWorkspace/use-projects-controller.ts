'use client';
import { publishedProjectWorkflowPort } from '../../lib/publishedProjectWorkflow';
import { WORKFLOW_STATUS_SAVE_PENDING, WORKFLOW_TASK_WRITE_PENDING, WORKFLOW_TASKS_UNVERIFIED, WORKFLOW_UNAVAILABLE, WorkflowWriteRefusedError, type ProjectTemplate, type ProjectWorkflowPort, type ProjectWorkflowSnapshot, type StatusMigration, type TaskStatusDefinition } from '../../lib/projectWorkflow';
import { subscribePageReturn } from '@/lib/page-return';
import { projectStatusLabel, projectStatusTargets } from './project-card-meta';
import { matchesProjectDueBounds, projectDueBounds, projectDueCustomLabel, projectDueRange, type ProjectDueRange } from './project-due-range';

import { loginCurrentAgentSource, selectableCurrentAgent, type CurrentAgentSource } from '../../lib/current-agent';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { projectUrlSchema, projectQueryKey } from '../../lib/project-page-query';
import { readInitialProjectsPage, type InitialProjectsPage } from '../../lib/project-page-receipt';
import { usePageUrlState } from '@/lib/use-page-url-state';
import {
  BffProjectError,
  BffProjectNavigationRequiredError,
  createProject,
  createProjectBodyFromForm,
  createProjectTask,
  bulkDeleteProjects,
  closeProject as closeBffProject,
  deleteProject as deleteBffProject,
  deleteProjectTask as deleteBffProjectTask,
  duplicateProject as duplicateBffProject,
  getBffProjectErrorMessage,
  getProjectDetails,
  getProjectReadErrorMessage,
  getProjectGroups,
  getProjectsPage,
  mergeProjectDetails,
  taskBodyFromDraft,
  updateProject,
  updateProjectBodyFromForm,
  updateProjectTask as updateBffProjectTask,
  updateProjectTaskStatus,
  type ProjectDetailsResponse,
  type ProjectsPageResponse,
  type BulkDeletionResult,
} from '../../lib/bffProjectClient';
import {
  createProjectFormState,
  createSelectOptions,
  getPersonValue,
  projectToFormState,
  type FilterOption,
  type ProjectFormState,
  type ViewMode,
  type TaskFormState,
} from '../../lib/projectPageState';
import { getActiveFrontHrefs } from '@/lib/navigation';
import { authSessionFromAccess, logoutAndReload } from '../../lib/auth-session';
import { parseProjectDeepLink, writeProjectLocation } from '../../lib/projectDeepLink';
import { isProjectPaginationValid } from '../../lib/projectPagination';
import { applyTaskConfirmations, reconcileTaskConfirmations, taskConfirmationsAfter, type TaskConfirmation } from '../../lib/projectTaskConfirmations';
import { findArchivedTask } from '../../lib/findArchivedTask';
import { assertProjectDetailsIdentity, NewTaskReceiptVerificationRequiredError, ProjectTaskVerificationRequiredError, TASK_VERIFICATION_MESSAGE } from '../../lib/projectTaskVerification';
import type { TaskCreationState } from './components/TaskCreationNotice';
import type { Feedback } from './components/FeedbackToast';
import { NewProjectReceiptVerificationRequiredError, NEW_PROJECT_TASK_VERIFICATION_MESSAGE, NEW_PROJECT_VERIFICATION_MESSAGE, ProjectReceiptVerificationRequiredError, PROJECT_VERIFICATION_MESSAGE } from '../../lib/projectReceiptVerification';
import type { Project, ProjectStatus, ProjectTask, ProjectTaskDraft } from '../../types/project';

type AlertState = {
  type: 'success' | 'info' | 'error';
  message: string;
};


type RefreshProjectsOptions = {
  signal?: AbortSignal;
  search?: string;
  status?: string;
  priority?: string;
  dueBefore?: string;
  dueAfter?: string;
  view?: ViewMode;
  page?: number;
  silent?: boolean;
  throwOnError?: boolean;
};

type ProjectQueryState = {
  search: string;
  status: string;
  priority: string;
  dueBefore: string;
  dueAfter: string;
  view: ViewMode;
};

type DetailSelection = { projectId: string; readRevision: number };
type TaskConfirmations = { revision: number; changes: Map<string, ProjectTask | null>; latest: Map<string, TaskConfirmation> };
type SelectedProjectDetails = { project: Project; taskItems: ProjectTask[] };
type ConfirmedProject = { details: SelectedProjectDetails; newerTasks: boolean };
type NewProjectReceiptIssue = { kind: 'create' | 'duplicate'; title: string; sourceId?: string; verificationId?: string };
type VerifiedCreation = { id: string; title: string };

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Delay before a list choice (status, priority, due date, view) reads the projects page. */
export const PROJECT_FILTER_DEBOUNCE_MS = 250;
/** MAIR-1421: delay before a typed search reads it: one read per word typed, not per letter. */
export const PROJECT_SEARCH_DEBOUNCE_MS = 500;

/** MAIR-846 (C7): the PATCH body keeps only the fields that differ from the project shown. */
export function changedProjectBody(form: ProjectFormState, shown: ProjectFormState) {
  const next = updateProjectBodyFromForm(form) as Record<string, unknown>;
  const before = updateProjectBodyFromForm(shown) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]))) as ReturnType<typeof updateProjectBodyFromForm>;
}

function validateProjectForm(form: ProjectFormState) {
  return Boolean(
    // MAIR-836: the description is optional (BFF_Project and Project API accept an empty one).
    form.title.trim() &&
      form.dueDate &&
      (form.responsible.trim() || form.assignees.length > 0)
  );
}

export function useProjectsController({ currentAgentSource, initial, workflowPort = publishedProjectWorkflowPort }: { currentAgentSource?: CurrentAgentSource; initial?: InitialProjectsPage; workflowPort?: ProjectWorkflowPort } = {}) {
  const [initialReceipt] = useState(() => readInitialProjectsPage(initial));
  const initialQueryRef = useRef(initialReceipt ? projectQueryKey(initialReceipt.query) : null);
  // MAIR-1421: the search of the last filter change, to wait for the end of a typed word (see the debounce below).
  const lastSearchRef = useRef<string | null>(null);
  const [projectsPage, setProjectsPage] = useState<ProjectsPageResponse | null>(initialReceipt?.data ?? null);
  const readCurrentTaskAssignee = useCallback(async (signal: AbortSignal) => {
    const agent = await (currentAgentSource ?? loginCurrentAgentSource).read(signal);
    signal.throwIfAborted();
    return selectableCurrentAgent(agent, projectsPage?.options.members ?? []);
  }, [currentAgentSource, projectsPage?.options.members]);
  const [projects, setProjects] = useState<Project[]>(initialReceipt?.data.projects ?? []);
  const [selectedProjectDetails, setSelectedProjectDetails] = useState<SelectedProjectDetails | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  // MAIR-1404: the linked task when it is a completed (archived) one, which the project detail does not list.
  const [linkedArchivedTask, setLinkedArchivedTask] = useState<ProjectTask | null>(null);
  // Each opening owns a distinct lifetime, even when reopening the same ID.
  const detailSelectionRef = useRef<DetailSelection | null>(null);
  const taskConfirmationsRef = useRef(new Map<string, TaskConfirmations>());
  const knownTaskIdsRef = useRef(new Map<string, Set<string>>());
  const confirmedNewTaskIdsRef = useRef(new Map<string, Set<string>>());
  const taskCreationWritesRef = useRef(new Set<string>());
  const uncertainTaskCreationsRef = useRef(new Map<string, string>());
  const taskCreationInspectionsRef = useRef(new Set<string>());
  const [taskCreationStates, setTaskCreationStates] = useState<ReadonlyMap<string, TaskCreationState>>(() => new Map());
  const [detailRefreshError, setDetailRefreshError] = useState('');
  const [detailRefreshPending, setDetailRefreshPending] = useState(false);
  const detailRetryRef = useRef<symbol | null>(null);
  const taskWritesRef = useRef(new Set<string>());
  const [pendingTasksByProject, setPendingTasksByProject] = useState(() => new Map<string, ReadonlySet<string>>());
  const [taskWriteErrorsByProject, setTaskWriteErrorsByProject] = useState(() => new Map<string, ReadonlyMap<string, string>>());
  const taskVerificationsRef = useRef(new Map<string, ReadonlySet<string>>());
  // MAIR-570: projects whose statuses are being saved accept no task write, and the reverse.
  const workflowSavesRef = useRef(new Set<string>());
  const [unverifiedTasksByProject, setUnverifiedTasksByProject] = useState(() => new Map<string, ReadonlySet<string>>());
  const projectVerificationsRef = useRef(new Map<string, symbol>());
  const [unverifiedProjectIds, setUnverifiedProjectIds] = useState<ReadonlySet<string>>(() => new Set());
  const projectVerificationReadsRef = useRef(new Set<string>());
  const [projectVerificationPendingIds, setProjectVerificationPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [projectVerificationErrors, setProjectVerificationErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  // IDs are learned only from coherent server reads/confirmations, never drafts.
  const knownProjectIdsRef = useRef(new Set(initialReceipt?.data.projects.map(project => project.id) ?? []));
  const confirmedNewProjectIdsRef = useRef(new Set<string>());
  const newProjectReceiptIssuesRef = useRef(new Map<string, NewProjectReceiptIssue>());
  const [newProjectReceiptIssues, setNewProjectReceiptIssues] = useState<ReadonlyMap<string, NewProjectReceiptIssue>>(() => new Map());
  const unverifiedDuplicationSourceIds = useMemo(() => new Set(
    [...newProjectReceiptIssues.values()].flatMap(issue => issue.kind === 'duplicate' && issue.sourceId ? [issue.sourceId] : []),
  ), [newProjectReceiptIssues]);
  const uncertainCreationDraftRef = useRef<ProjectFormState | null>(null);
  const verifiedCreationRef = useRef<VerifiedCreation | null>(null);
  const [verifiedCreation, setVerifiedCreation] = useState<VerifiedCreation | null>(null);
  const newProjectReceiptOwnersRef = useRef(new Map<string, string>());
  const newProjectReceiptReadsRef = useRef(new Map<string, symbol>());
  const [newProjectReceiptPendingKeys, setNewProjectReceiptPendingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [newProjectReceiptErrors, setNewProjectReceiptErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const newProjectCatalogueReadRef = useRef(false);
  const [newProjectCatalogueReadPending, setNewProjectCatalogueReadPending] = useState(false);
  const [newProjectCatalogueReadError, setNewProjectCatalogueReadError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>((initialReceipt?.query.view as ViewMode) ?? 'kanban');
  const [statusFilter, setStatusFilter] = useState(initialReceipt?.query.status ?? 'all');
  const [priorityFilter, setPriorityFilter] = useState(initialReceipt?.query.priority ?? 'all');
  const [dueBeforeFilter, setDueBeforeFilter] = useState(initialReceipt?.query.dueBefore ?? '');
  const [dueAfterFilter, setDueAfterFilter] = useState(initialReceipt?.query.dueAfter ?? '');
  const [searchTerm, setSearchTerm] = useState(initialReceipt?.query.q ?? '');
  const pageUrl = usePageUrlState(projectUrlSchema);
  const urlInitialized = useRef(Boolean(initialReceipt));
  const [alert, setAlert] = useState<AlertState | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutPendingRef = useRef(false);
  const [pageLoading, setPageLoading] = useState(!initialReceipt);
  const [pageError, setPageError] = useState(initial?.status === 'unavailable' ? initial.message : '');
  const retryPendingRef = useRef(false);
  const pageRevisionRef = useRef(0);
  const requestedPageRef = useRef(Number(initialReceipt?.query.page ?? 1));
  const pageReadPendingRef = useRef(false);
  const navigationReadRef = useRef<AbortController | null>(null);
  // Async writes must read the latest event-owned query, not a render captured
  // before their response. UI state remains the owner of the displayed controls.
  const queryRef = useRef<ProjectQueryState>({
    search: initialReceipt?.query.q ?? '', status: initialReceipt?.query.status ?? 'all', priority: initialReceipt?.query.priority ?? 'all', dueBefore: initialReceipt?.query.dueBefore ?? '', dueAfter: initialReceipt?.query.dueAfter ?? '', view: (initialReceipt?.query.view as ViewMode) ?? 'kanban',
  });
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectPendingDeletion, setProjectPendingDeletion] = useState<Project | null>(null);
  // MAIR-833: table selection. Only the projects of the loaded page can be selected; a page, filter or
  // view change resets it explicitly.
  const [selectedProjectIds, setSelectedProjectIds] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkDeletionOpen, setBulkDeletionOpen] = useState(false);
  const [bulkDeletionPending, setBulkDeletionPending] = useState(false);
  const [projectForm, setProjectForm] = useState<ProjectFormState>(() => createProjectFormState());
  const [projectFormError, setProjectFormError] = useState('');
  // MAIR-829: confirmation shown as a lib toast (« Statut mis à jour »).
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const clearFeedback = useCallback(() => setFeedback(null), []);
  const [projectFormPending, setProjectFormPending] = useState(false);
  const projectFormPendingRef = useRef(false);
  const projectFormOpeningRef = useRef<symbol | null>(null);
  const duplicatingProjects = useRef(new Set<string>());
  const [duplicatingProjectIds, setDuplicatingProjectIds] = useState<string[]>([]);
  // La session vient de la réponse /projects-page déjà chargée : aucun appel supplémentaire.
  const session = useMemo(() => authSessionFromAccess(projectsPage?.access ?? null), [projectsPage]);

  const memberOptions = useMemo<FilterOption[]>(
    () =>
      projectsPage?.options.members ??
      createSelectOptions([
        ...projects.flatMap((project) => [
          project.responsible.name,
          ...project.assignees.map((assignee) => assignee.name),
        ]),
      ]),
    [projects, projectsPage?.options.members]
  );

  const labelOptions = useMemo<FilterOption[]>(
    () =>
      projectsPage?.options.labels ??
      createSelectOptions(projects.flatMap((project) => project.labels)),
    [projects, projectsPage?.options.labels]
  );

  // MAIR-880: the groups a project can be linked to, read once; a refused read leaves the list empty and
  // the creation form explains it instead of inventing a group.
  const [projectGroups, setProjectGroups] = useState<{ id: string; name: string }[] | null>(null);
  const [projectGroupsError, setProjectGroupsError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getProjectGroups(controller.signal).then(
      (groups) => {
        if (controller.signal.aborted) return;
        setProjectGroups(groups);
        setProjectGroupsError(groups.length ? '' : 'Aucun groupe disponible : demandez à un administrateur de vous ajouter à un groupe.');
      },
      (error) => { if (!controller.signal.aborted) { setProjectGroups([]); setProjectGroupsError(getBffProjectErrorMessage(error)); } },
    );
    return () => controller.abort();
  }, []);
  const groupOptions = useMemo<FilterOption[]>(
    () => (projectGroups ?? []).map((group) => ({ value: group.id, label: group.name })),
    [projectGroups]
  );

  const statusOptionsFromBff = projectsPage?.filters.statuses;
  const priorityOptionsFromBff = projectsPage?.filters.priorities;
  const statusFilterOptions = useMemo(
    () => statusOptionsFromBff ? [
      { value: 'all', label: 'Tous les statuts' },
      ...statusOptionsFromBff.filter((option) => option.value !== 'all'),
    ] : [],
    [statusOptionsFromBff]
  );
  const priorityFilterOptions = useMemo(
    () => priorityOptionsFromBff ? [
      { value: 'all', label: 'Toutes les priorités' },
      ...priorityOptionsFromBff.filter((option) => option.value !== 'all'),
    ] : [],
    [priorityOptionsFromBff]
  );
  const projectStatusOptions = useMemo(
    () => statusFilterOptions.filter((option) => option.value !== 'all'),
    [statusFilterOptions]
  );
  const projectPriorityOptions = useMemo(
    () => priorityFilterOptions.filter((option) => option.value !== 'all'),
    [priorityFilterOptions]
  );

  const filteredProjects = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return projects.filter((project) => {
      const matchesStatus = statusFilter === 'all' || project.status === statusFilter;
      const matchesPriority = priorityFilter === 'all' || project.priority === priorityFilter;
      const matchesSearch =
        normalizedSearch.length === 0 ||
        project.title.toLowerCase().includes(normalizedSearch) ||
        project.description.toLowerCase().includes(normalizedSearch) ||
        project.labels.some((label) => label.toLowerCase().includes(normalizedSearch));

      const matchesDueDate = matchesProjectDueBounds(project.dueDate, { dueBefore: dueBeforeFilter, dueAfter: dueAfterFilter });

      return matchesStatus && matchesPriority && matchesSearch && matchesDueDate;
    });
  }, [dueAfterFilter, dueBeforeFilter, priorityFilter, projects, searchTerm, statusFilter]);

  const refreshProjectsPage = useCallback(
    async (options: RefreshProjectsOptions = {}) => {
      initialQueryRef.current = null;
      const revision = ++pageRevisionRef.current;
      const isCurrent = () => revision === pageRevisionRef.current && !options.signal?.aborted;
      const query = queryRef.current;
      const nextSearch = options.search ?? query.search;
      const nextStatus = options.status ?? query.status;
      const nextPriority = options.priority ?? query.priority;
      const nextDueBefore = options.dueBefore ?? query.dueBefore;
      const nextDueAfter = options.dueAfter ?? query.dueAfter;
      const nextView = options.view ?? query.view;
      const nextPage = options.page ?? requestedPageRef.current;
      pageReadPendingRef.current = true;
      // Even a silent post-mutation refresh locks paging; retained rows stay mounted.
      setPageLoading(true);

      try {
        const response = await getProjectsPage(
          {
            q: nextSearch.trim() || undefined,
            status: nextStatus as Project['status'] | 'all',
            priority: nextPriority as Project['priority'] | 'all',
            dueBefore: nextDueBefore || undefined,
            dueAfter: nextDueAfter || undefined,
            view: nextView,
            page: nextPage,
            limit: 50,
          },
          options.signal
        );

        // Neither an older read nor an aborted filter request may undo a confirmed write.
        if (!isCurrent()) return;
        if (!isProjectPaginationValid(response.pagination, nextPage)) {
          throw new Error('La pagination reçue est incohérente. Réessayez le chargement des projets.');
        }
        for (const project of response.projects) knownProjectIdsRef.current.add(project.id);
        setProjectsPage(response);
        setProjects(response.projects.map((project: Project) => {
          const changes = taskConfirmationsRef.current.get(project.id)?.changes;
          return changes?.size ? { ...project, taskItems: applyTaskConfirmations(project.taskItems, changes) } : project;
        }));
        setPageError('');
      } catch (error) {
        if (isAbortError(error) || !isCurrent()) return;

        setPageError(getBffProjectErrorMessage(error));
        if (options.throwOnError) throw error;
      } finally {
        if (isCurrent()) {
          pageReadPendingRef.current = false;
          setPageLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!pageUrl.ready) return;
    const nextQuery = {
      search: pageUrl.state.q, status: pageUrl.state.status, priority: pageUrl.state.priority,
      dueBefore: pageUrl.state.dueBefore, dueAfter: pageUrl.state.dueAfter, view: pageUrl.state.view as ViewMode,
    };
    const nextPage = Number(pageUrl.state.page);
    const filtersChanged = Object.entries(nextQuery).some(([key, value]) => queryRef.current[key as keyof ProjectQueryState] !== value);
    if (!urlInitialized.current || filtersChanged) {
      prepareQueryChange(false);
      queryRef.current = nextQuery;
      requestedPageRef.current = nextPage;
      setSearchTerm(nextQuery.search);
      setStatusFilter(nextQuery.status);
      setPriorityFilter(nextQuery.priority);
      setDueBeforeFilter(nextQuery.dueBefore);
      setDueAfterFilter(nextQuery.dueAfter);
      setViewMode(nextQuery.view);
    } else if (requestedPageRef.current !== nextPage) {
      prepareQueryChange(false);
      requestedPageRef.current = nextPage;
      const controller = new AbortController();
      navigationReadRef.current = controller;
      void refreshProjectsPage({ page: nextPage, signal: controller.signal });
    }
    urlInitialized.current = true;
  }, [pageUrl.ready, pageUrl.state.q, pageUrl.state.status, pageUrl.state.priority, pageUrl.state.dueBefore, pageUrl.state.dueAfter, pageUrl.state.view, pageUrl.state.page, refreshProjectsPage]);

  useEffect(() => {
    if (!pageUrl.ready) return;
    // MAIR-1421 (slow filters): every read of /projects-page costs the BFF a read of the whole agent directory, and a
    // read the front gives up still runs to its end there (the proxy does not pass the abort on). A typed search
    // therefore waits for a pause in the typing (PROJECT_SEARCH_DEBOUNCE_MS) before it reads; a list choice reads sooner.
    const searchTyped = lastSearchRef.current !== null && lastSearchRef.current !== searchTerm;
    lastSearchRef.current = searchTerm;
    if (initialQueryRef.current !== null) {
      // Paging owns its immediate read; only filter changes drive this debounce.
      const currentQueryKey = projectQueryKey({
        q: searchTerm, status: statusFilter, priority: priorityFilter,
        dueBefore: dueBeforeFilter, dueAfter: dueAfterFilter, view: viewMode, page: String(requestedPageRef.current),
      });
      if (initialQueryRef.current === currentQueryKey) return;
      initialQueryRef.current = null;
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      void refreshProjectsPage({ signal: controller.signal });
    }, searchTyped ? PROJECT_SEARCH_DEBOUNCE_MS : PROJECT_FILTER_DEBOUNCE_MS);

    return () => {
      controller.abort();
      navigationReadRef.current?.abort();
      window.clearTimeout(timeoutId);
    };
  }, [pageUrl.ready, refreshProjectsPage, dueAfterFilter, dueBeforeFilter, priorityFilter, searchTerm, statusFilter, viewMode]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const page = document;
    const refresh = () => {
      if (pageUrl.ready && !page.hidden && !pageReadPendingRef.current && !projectFormPendingRef.current && !duplicatingProjects.current.size) void refreshProjectsPage({ silent: true });
    };
    const unsubscribe = subscribePageReturn(refresh);
    return () => unsubscribe();
  }, [pageUrl.ready, refreshProjectsPage]);

  const retryProjectsPage = async () => {
    if (pageLoading || pageReadPendingRef.current || retryPendingRef.current) return;
    retryPendingRef.current = true;
    try {
      // Retry the read with current filters; never replay a confirmed mutation.
      await refreshProjectsPage();
    } finally {
      retryPendingRef.current = false;
    }
  };

  const changeProjectPage = async (direction: 'previous' | 'next') => {
    const pagination = projectsPage?.pagination;
    if (pageLoading || pageReadPendingRef.current || pageError || !pagination) return;
    if (direction === 'previous' ? pagination.page <= 1 : !pagination.hasNextPage) return;
    const nextPage = pagination.page + (direction === 'previous' ? -1 : 1);
    setSelectedProjectIds(new Set());
    requestedPageRef.current = nextPage;
    pageUrl.update({ page: String(nextPage) });
    const controller = new AbortController();
    navigationReadRef.current = controller;
    // The event owns this read: changing the requested page must not schedule another GET.
    await refreshProjectsPage({ page: nextPage, signal: controller.signal });
  };

  const prepareQueryChange = (firstPage: boolean) => {
    setSelectedProjectIds(new Set());
    ++pageRevisionRef.current;
    navigationReadRef.current?.abort();
    if (firstPage) requestedPageRef.current = 1;
    pageReadPendingRef.current = true;
    setPageLoading(true);
  };

  const changeSearchTerm = (value: string) => {
    if (value === queryRef.current.search) return;
    prepareQueryChange(true);
    queryRef.current = { ...queryRef.current, search: value };
    setSearchTerm(value);
    pageUrl.update({ q: value, page: '1' }, 'replace');
  };
  const changeStatusFilter = (value: string) => {
    if (value === queryRef.current.status) return;
    prepareQueryChange(true);
    queryRef.current = { ...queryRef.current, status: value };
    setStatusFilter(value);
    pageUrl.update({ status: value, page: '1' });
  };
  const changePriorityFilter = (value: string) => {
    if (value === queryRef.current.priority) return;
    prepareQueryChange(true);
    queryRef.current = { ...queryRef.current, priority: value };
    setPriorityFilter(value);
    pageUrl.update({ priority: value, page: '1' });
  };
  // « Échéance »: one choice sets both bounds in a single URL update, so it costs one read.
  const changeDueRangeFilter = (range: ProjectDueRange) => {
    const { dueBefore, dueAfter } = projectDueBounds(range);
    if (dueBefore === queryRef.current.dueBefore && dueAfter === queryRef.current.dueAfter) return;
    prepareQueryChange(true);
    queryRef.current = { ...queryRef.current, dueBefore, dueAfter };
    setDueBeforeFilter(dueBefore);
    setDueAfterFilter(dueAfter);
    pageUrl.update({ dueBefore, dueAfter, page: '1' });
  };
  const changeViewMode = (value: ViewMode) => {
    if (value === queryRef.current.view) return;
    prepareQueryChange(false);
    queryRef.current = { ...queryRef.current, view: value };
    setViewMode(value);
    pageUrl.update({ view: value });
  };

  const resetProjectFilters = () => {
    setSelectedProjectIds(new Set());
    pageUrl.update({ q: '', status: 'all', priority: 'all', dueBefore: '', dueAfter: '', page: '1' });
    requestedPageRef.current = 1;
    queryRef.current = { ...queryRef.current, search: '', status: 'all', priority: 'all', dueBefore: '', dueAfter: '' };
    setSearchTerm('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setDueBeforeFilter('');
    setDueAfterFilter('');
  };

  const showInfo = (message: string) => {
    setAlert({ type: 'info', message });
  };

  const showError = (error: unknown) => {
    setAlert({ type: 'error', message: getBffProjectErrorMessage(error) });
  };

  const completeProjectVerification = useCallback((projectId: string, verification: symbol | undefined) => {
    if (!verification || projectVerificationsRef.current.get(projectId) !== verification) return;
    projectVerificationsRef.current.delete(projectId);
    setUnverifiedProjectIds(new Set(projectVerificationsRef.current.keys()));
    setProjectVerificationErrors(current => {
      const next = new Map(current);
      next.delete(projectId);
      return next;
    });
  }, []);

  const requireProjectReceipt = (projectId: string, details: ProjectDetailsResponse) => {
    try {
      assertProjectDetailsIdentity(projectId, details);
    } catch {
      // A 2xx response was received: do not turn uncertain acceptance into a
      // retryable refusal or apply another project's DTO to the page.
      projectVerificationsRef.current.set(projectId, Symbol('project receipt verification'));
      setUnverifiedProjectIds(new Set(projectVerificationsRef.current.keys()));
      ++pageRevisionRef.current;
      pageReadPendingRef.current = false;
      setPageLoading(false);
      const selection = detailSelectionRef.current;
      if (selection?.projectId === projectId) {
        ++selection.readRevision;
        detailRetryRef.current = null;
        setDetailRefreshPending(false);
        setDetailRefreshError(PROJECT_VERIFICATION_MESSAGE);
      }
      throw new ProjectReceiptVerificationRequiredError();
    }
  };

  const requireVerifiedProject = (projectId: string, permission: 'canEdit' | 'canClose' | 'canReopen' = 'canEdit') => {
    if (projectVerificationsRef.current.has(projectId)) throw new ProjectReceiptVerificationRequiredError();
    if (projects.find(project => project.id === projectId)?.permissions?.[permission] === false) {
      throw new Error('Cette opération sur le projet est non autorisée.');
    }
  };

  const applyConfirmedProject = (details: ProjectDetailsResponse, insert = false, taskRevision?: number): ConfirmedProject => {
    knownProjectIdsRef.current.add(details.project.id);
    const knownTasks = knownTaskIdsRef.current.get(details.project.id) ?? new Set<string>();
    for (const task of details.taskItems) knownTasks.add(task.id);
    knownTaskIdsRef.current.set(details.project.id, knownTasks);
    if (insert) confirmedNewProjectIdsRef.current.add(details.project.id);
    ++pageRevisionRef.current;
    const confirmations = taskConfirmationsRef.current.get(details.project.id);
    const changes = taskRevision === undefined ? new Map<string, ProjectTask | null>()
      : taskConfirmationsAfter(confirmations?.latest, taskRevision);
    const taskItems = applyTaskConfirmations(details.taskItems, changes);
    const confirmed = { ...mergeProjectDetails(details), taskItems };
    // Even a successful intervening GET may have cleared the pending overlay.
    // Keep newer tasks through this project's subsequent catalogue refresh;
    // only a new coherent detail GET reconciles this mixed-age presentation.
    if (confirmations && taskRevision !== undefined) {
      // This response is authoritative over tasks confirmed before its request.
      // Do not let their old pending overlays undo it in the next page GET.
      for (const [id, confirmation] of confirmations.latest) {
        if (confirmation.revision <= taskRevision) confirmations.changes.delete(id);
      }
      for (const [id, task] of changes) confirmations.changes.set(id, task);
    }
    setProjects((current) => current.some((project) => project.id === confirmed.id)
      ? current.map((project) => project.id === confirmed.id ? confirmed : project)
      : insert ? [...current, confirmed] : current);
    // Page totals, options and pagination still belong to the last successful page DTO.
    return { details: { project: confirmed, taskItems }, newerTasks: changes.size > 0 };
  };

  const requireNewProjectReceipt = (details: ProjectDetailsResponse, key: string, issue: NewProjectReceiptIssue, knownAtDispatch: ReadonlySet<string>) => {
    const id = details.project.id;
    let verificationId: string | undefined;
    try {
      // A GET while this request is pending may already show its legitimately
      // created project. Reject pre-existing IDs and another confirmed write,
      // not that new read observation alone.
      const otherOwner = newProjectReceiptOwnersRef.current.get(id);
      if (otherOwner && otherOwner !== key) {
        // Two accepted new writes claiming one ID are not attributable. Neither
        // uncertainty may be resolved from a coincidentally matching GET.
        const otherIssue = newProjectReceiptIssuesRef.current.get(otherOwner);
        if (otherIssue) newProjectReceiptIssuesRef.current.set(otherOwner, { ...otherIssue, verificationId: undefined });
        throw new Error('The new project identity has conflicting receipts.');
      }
      if (!id.trim() || knownAtDispatch.has(id) || confirmedNewProjectIdsRef.current.has(id) || id === issue.sourceId) {
        throw new Error('The new project identity is not distinct.');
      }
      newProjectReceiptOwnersRef.current.set(id, key);
      verificationId = id;
      assertProjectDetailsIdentity(id, details);
    } catch {
      newProjectReceiptIssuesRef.current.set(key, { ...issue, verificationId });
      setNewProjectReceiptIssues(new Map(newProjectReceiptIssuesRef.current));
      if (issue.kind === 'create') uncertainCreationDraftRef.current = projectForm;
      ++pageRevisionRef.current;
      pageReadPendingRef.current = false;
      setPageLoading(false);
      throw new NewProjectReceiptVerificationRequiredError(verificationId ? NEW_PROJECT_TASK_VERIFICATION_MESSAGE : NEW_PROJECT_VERIFICATION_MESSAGE);
    }
  };

  const completeNewProjectVerification = useCallback((details: ProjectDetailsResponse, captured: ReadonlyMap<string, NewProjectReceiptIssue>) => {
    let resolved = false;
    for (const [key, issue] of captured) {
      if (issue.verificationId !== details.project.id || newProjectReceiptIssuesRef.current.get(key) !== issue) continue;
      newProjectReceiptIssuesRef.current.delete(key);
      resolved = true;
      if (issue.kind === 'create') {
        const result = { id: details.project.id, title: details.project.title };
        verifiedCreationRef.current = result;
        setVerifiedCreation(result);
      }
      setNewProjectReceiptErrors(current => {
        const next = new Map(current);
        next.delete(key);
        return next;
      });
    }
    if (!resolved) return;
    knownProjectIdsRef.current.add(details.project.id);
    confirmedNewProjectIdsRef.current.add(details.project.id);
    setNewProjectReceiptIssues(new Map(newProjectReceiptIssuesRef.current));
    const project = mergeProjectDetails(details);
    ++pageRevisionRef.current;
    pageReadPendingRef.current = false;
    setPageLoading(false);
    setProjects(current => current.some(row => row.id === project.id)
      ? current.map(row => row.id === project.id ? project : row) : [...current, project]);
    setAlert({ type: 'info', message: `Fiche "${project.title}" vérifiée par lecture. L’action n’a pas été répétée.` });
  }, []);

  const readNewProjectCatalogue = async () => {
    if (newProjectCatalogueReadRef.current) return;
    newProjectCatalogueReadRef.current = true;
    setNewProjectCatalogueReadPending(true);
    setNewProjectCatalogueReadError('');
    try {
      await refreshProjectsPage({ silent: true, throwOnError: true });
      // The contract has no creation request ID/idempotency receipt. Even a
      // matching title or successful read cannot identify this accepted write.
    } catch (error) {
      setNewProjectCatalogueReadError(getBffProjectErrorMessage(error));
    } finally {
      newProjectCatalogueReadRef.current = false;
      setNewProjectCatalogueReadPending(false);
    }
  };

  const beginDetailSelection = useCallback((projectId: string) => {
    const selection = { projectId, readRevision: 0 };
    detailSelectionRef.current = selection;
    setLinkedTaskId(null);
    setLinkedArchivedTask(null);
    detailRetryRef.current = null;
    setDetailRefreshError('');
    setDetailRefreshPending(false);
    return selection;
  }, []);

  const closeProjectDetails = useCallback((options: { keepLocation?: boolean } = {}) => {
    // MAIR-846: the project page is addressable; leaving it goes back to the list URL (filters kept).
    if (!options.keepLocation) writeProjectLocation(null);
    detailSelectionRef.current = null;
    setSelectedProjectDetails(null);
    setLinkedTaskId(null);
    setLinkedArchivedTask(null);
    detailRetryRef.current = null;
    setDetailRefreshError('');
    setDetailRefreshPending(false);
  }, []);

  const updateSelectedProject = ({ details, newerTasks }: ConfirmedProject, selection: DetailSelection | null) => {
    if (!selection || detailSelectionRef.current !== selection || selection.projectId !== details.project.id) return;
    ++selection.readRevision;
    setSelectedProjectDetails(details);
    if (newerTasks) {
      setDetailRefreshError(current => current || 'Des tâches ont été confirmées pendant la modification du projet. Vérifiez la fiche pour actualiser les compteurs et la progression.');
    }
  };

  useEffect(() => () => {
    detailSelectionRef.current = null;
    projectFormOpeningRef.current = null;
    newProjectReceiptReadsRef.current.clear();
  }, []);

  const completeTaskVerifications = useCallback((projectId: string) => {
    const ids = taskVerificationsRef.current.get(projectId);
    if (!ids) return;
    taskVerificationsRef.current.delete(projectId);
    setUnverifiedTasksByProject(new Map(taskVerificationsRef.current));
    setTaskWriteErrorsByProject(current => {
      const next = new Map(current);
      const errors = new Map(current.get(projectId));
      for (const id of ids) errors.delete(id);
      if (errors.size) next.set(projectId, errors);
      else next.delete(projectId);
      return next;
    });
  }, []);

  const readCurrentProjectDetails = useCallback(async (projectId: string, isCurrent: () => boolean) => {
    // A task confirmed during an opening requires a fresh GET, never a replay
    // of its write. Stop rereading as soon as this opening is superseded.
    const readLatest = async (): Promise<Awaited<ReturnType<typeof getProjectDetails>> | null> => {
      if (!isCurrent()) return null;
      const revision = taskConfirmationsRef.current.get(projectId)?.revision ?? 0;
      const verification = projectVerificationsRef.current.get(projectId);
      const newReceipts = new Map([...newProjectReceiptIssuesRef.current].filter(([, issue]) => issue.verificationId === projectId));
      try {
        const details = await getProjectDetails(projectId);
        if (!isCurrent()) return null;
        if (projectVerificationsRef.current.get(projectId) !== verification) return null;
        if ((taskConfirmationsRef.current.get(projectId)?.revision ?? 0) !== revision) return readLatest();
        assertProjectDetailsIdentity(projectId, details);
        const known = knownTaskIdsRef.current.get(projectId) ?? new Set<string>();
        for (const task of details.taskItems) known.add(task.id);
        knownTaskIdsRef.current.set(projectId, known);
        knownProjectIdsRef.current.add(projectId);
        const confirmations = taskConfirmationsRef.current.get(projectId);
        if (confirmations) {
          confirmations.latest = reconcileTaskConfirmations(confirmations.latest, details.taskItems);
          confirmations.changes.clear();
        }
        completeTaskVerifications(projectId);
        completeProjectVerification(projectId, verification);
        completeNewProjectVerification(details, newReceipts);
        return details;
      } catch (error) {
        if (!isCurrent()) return null;
        if (projectVerificationsRef.current.get(projectId) !== verification) return null;
        // Existing session/permission decisions and navigation remain terminal;
        // do not repeat their side effects as task-read recovery.
        if (error instanceof BffProjectNavigationRequiredError ||
          (error instanceof BffProjectError && (error.status === 401 || error.status === 403))) throw error;
        if ((taskConfirmationsRef.current.get(projectId)?.revision ?? 0) !== revision) return readLatest();
        throw error;
      }
    };
    return readLatest();
  }, [completeTaskVerifications, completeProjectVerification, completeNewProjectVerification]);

  useEffect(() => {
    const target = parseProjectDeepLink(window.location.search ?? '');
    if (!target) return;
    if ('error' in target) {
      setAlert({ type: 'error', message: target.error });
      return;
    }

    let active = true;
    const selection = beginDetailSelection(target.projectId);
    const revision = ++selection.readRevision;
    const isCurrent = () => active && detailSelectionRef.current === selection && selection.readRevision === revision;
    void readCurrentProjectDetails(target.projectId, isCurrent).then(async (details) => {
      if (!details || !isCurrent()) return;
      let archived: ProjectTask | null = null;
      if (target.taskId && !details.taskItems.some((task: { id: string }) => task.id === target.taskId)) {
        // MAIR-1404: not among the active tasks, it may be a completed one.
        archived = await findArchivedTask(target.projectId, target.taskId).catch(() => null);
        if (!isCurrent()) return;
        if (!archived) {
          setAlert({ type: 'error', message: 'La tâche demandée est introuvable dans ce projet.' });
          return;
        }
      }
      setSelectedProjectDetails(details);
      setLinkedTaskId(target.taskId);
      setLinkedArchivedTask(archived);
    }).catch((error) => {
      if (active && detailSelectionRef.current === selection && selection.readRevision === revision) {
        // MAIR-1421: a project the caller may not see, or a deleted one, says so above the list, and the address
        // goes back to that list (no page without its detail).
        if (error instanceof BffProjectError && (error.status === 403 || error.status === 404)) writeProjectLocation(null, 'overview', 'replace');
        setAlert({ type: 'error', message: getProjectReadErrorMessage(error) });
      }
    });
    return () => { active = false; };
  }, [beginDetailSelection, readCurrentProjectDetails]);

  // MAIR-846: browser Back / Forward between the list and a project page.
  const openProjectDetailsRef = useRef<((project: Pick<Project, 'id'>, options: { keepLocation?: boolean }) => Promise<void>) | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const followHistory = () => {
      const target = parseProjectDeepLink(window.location.search ?? '');
      const current = detailSelectionRef.current?.projectId ?? null;
      if (!target || 'error' in target) {
        if (current) closeProjectDetails({ keepLocation: true });
        return;
      }
      if (target.projectId !== current) void openProjectDetailsRef.current?.({ id: target.projectId }, { keepLocation: true });
    };
    window.addEventListener('popstate', followHistory);
    return () => window.removeEventListener('popstate', followHistory);
  }, [closeProjectDetails]);

  const refreshProjectDetails = async (projectId: string, selection: DetailSelection | null, reportDetailError = true) => {
    const revision = selection && detailSelectionRef.current === selection && selection.projectId === projectId
      ? ++selection.readRevision : null;
    const taskRevision = taskConfirmationsRef.current.get(projectId)?.revision ?? 0;
    const verification = projectVerificationsRef.current.get(projectId);
    const newReceipts = new Map([...newProjectReceiptIssuesRef.current].filter(([, issue]) => issue.verificationId === projectId));
    let details: ProjectDetailsResponse;
    try {
      details = await getProjectDetails(projectId);
      assertProjectDetailsIdentity(projectId, details);
      knownProjectIdsRef.current.add(projectId);
    } catch (error) {
      if (projectVerificationsRef.current.get(projectId) !== verification) return null;
      if ((taskConfirmationsRef.current.get(projectId)?.revision ?? 0) !== taskRevision) return null;
      if (reportDetailError && selection && detailSelectionRef.current === selection && selection.readRevision === revision) {
        setDetailRefreshError(getBffProjectErrorMessage(error));
      }
      throw error;
    }
    if (projectVerificationsRef.current.get(projectId) !== verification) return null;
    if ((taskConfirmationsRef.current.get(projectId)?.revision ?? 0) !== taskRevision) return null;
    const known = knownTaskIdsRef.current.get(projectId) ?? new Set<string>();
    for (const task of details.taskItems) known.add(task.id);
    knownTaskIdsRef.current.set(projectId, known);
    const confirmations = taskConfirmationsRef.current.get(projectId);
    if (confirmations) {
      confirmations.latest = reconcileTaskConfirmations(confirmations.latest, details.taskItems);
      confirmations.changes.clear();
    }
    completeTaskVerifications(projectId);
    completeProjectVerification(projectId, verification);
    if (!selection || (detailSelectionRef.current === selection && selection.readRevision === revision)) {
      completeNewProjectVerification(details, newReceipts);
    }
    const projectWithTasks = mergeProjectDetails(details);

    setProjects((currentProjects) =>
      currentProjects.map((project) => (project.id === projectId ? { ...project, ...projectWithTasks } : project))
    );

    if (revision !== null && selection && detailSelectionRef.current === selection && selection.readRevision === revision) {
      setSelectedProjectDetails(details);
      setDetailRefreshError('');
    }

    return details;
  };

  const applyConfirmedTask = (projectId: string, taskId: string, task: ProjectTask | null, selection: DetailSelection | null) => {
    const known = knownTaskIdsRef.current.get(projectId) ?? new Set<string>();
    known.add(taskId);
    knownTaskIdsRef.current.set(projectId, known);
    const previous = taskConfirmationsRef.current.get(projectId);
    const changes = new Map(previous?.changes);
    changes.set(taskId, task);
    const revision = (previous?.revision ?? 0) + 1;
    const latest = new Map(previous?.latest);
    latest.set(taskId, { revision, task });
    taskConfirmationsRef.current.set(projectId, { revision, changes, latest });
    ++pageRevisionRef.current;
    setProjects(current => current.map(project => project.id === projectId
      ? { ...project, taskItems: applyTaskConfirmations(project.taskItems, changes) } : project));
    if (selection && detailSelectionRef.current === selection && selection.projectId === projectId) {
      detailRetryRef.current = null;
      setDetailRefreshPending(false);
      setSelectedProjectDetails(current => {
        if (current?.project.id !== projectId) return current;
        const taskItems = applyTaskConfirmations(current.taskItems, changes);
        // Counts/progress/permissions are still the last received project DTO.
        return { ...current, taskItems, project: { ...current.project, taskItems } };
      });
    }
  };

  const retryProjectDetails = async () => {
    const selection = detailSelectionRef.current;
    if (!selection || detailRetryRef.current) return;
    if (projectVerificationsRef.current.has(selection.projectId)) return verifyProjectReceipt(selection.projectId);
    const request = Symbol('detail recovery');
    detailRetryRef.current = request;
    setDetailRefreshPending(true);
    try {
      const details = await refreshProjectDetails(selection.projectId, selection);
      if (details && detailSelectionRef.current === selection && detailRetryRef.current === request) {
        await refreshProjectsPage({ silent: true });
        if (detailSelectionRef.current === selection && detailRetryRef.current === request) {
          setAlert({ type: 'success', message: `Fiche "${details.project.title}" actualisée.` });
        }
      }
    } catch {
      // refreshProjectDetails exposes only the error owned by this selection.
    } finally {
      if (detailRetryRef.current === request) {
        detailRetryRef.current = null;
        setDetailRefreshPending(false);
      }
    }
  };

  const verifyProjectReceipt = async (projectId: string) => {
    const verification = projectVerificationsRef.current.get(projectId);
    if (!verification || projectVerificationReadsRef.current.has(projectId)) return;
    projectVerificationReadsRef.current.add(projectId);
    setProjectVerificationPendingIds(new Set(projectVerificationReadsRef.current));
    const selection = detailSelectionRef.current;
    try {
      const details = await refreshProjectDetails(projectId, selection);
      if (details && !projectVerificationsRef.current.has(projectId)) {
        showInfo(`Fiche "${details.project.title}" vérifiée par lecture. L’action n’a pas été répétée.`);
      }
    } catch (error) {
      if (projectVerificationsRef.current.get(projectId) === verification) {
        setProjectVerificationErrors(current => new Map(current).set(projectId, getBffProjectErrorMessage(error)));
      }
    } finally {
      projectVerificationReadsRef.current.delete(projectId);
      setProjectVerificationPendingIds(new Set(projectVerificationReadsRef.current));
    }
  };

  const verifyNewProjectReceipt = async (key: string) => {
    const issue = newProjectReceiptIssuesRef.current.get(key);
    if (!issue) return;
    if (!issue.verificationId) return readNewProjectCatalogue();
    if (newProjectReceiptReadsRef.current.has(key)) return;
    const request = Symbol('new project detail verification');
    newProjectReceiptReadsRef.current.set(key, request);
    setNewProjectReceiptPendingKeys(new Set(newProjectReceiptReadsRef.current.keys()));
    setNewProjectReceiptErrors(current => { const next = new Map(current); next.delete(key); return next; });
    const isCurrent = () => newProjectReceiptReadsRef.current.get(key) === request && newProjectReceiptIssuesRef.current.get(key) === issue;
    try {
      // Does not begin a consultation or replace the form: only the accepted
      // receipt's distinct identity owns this read and its completion.
      await readCurrentProjectDetails(issue.verificationId, isCurrent);
    } catch (error) {
      if (isCurrent()) setNewProjectReceiptErrors(current => new Map(current).set(key, getBffProjectErrorMessage(error)));
    } finally {
      if (newProjectReceiptReadsRef.current.get(key) === request) {
        newProjectReceiptReadsRef.current.delete(key);
        setNewProjectReceiptPendingKeys(new Set(newProjectReceiptReadsRef.current.keys()));
      }
    }
  };

  const openCreateProject = (status: Project['status'] = 'todo') => {
    if (projectFormPendingRef.current) return;
    projectFormOpeningRef.current = null;
    // A single linkable group is the only possible choice, so it starts selected.
    const onlyGroup = projectGroups?.length === 1 ? projectGroups[0].id : '';
    setProjectForm(uncertainCreationDraftRef.current ?? { ...createProjectFormState(status), groupId: onlyGroup });
    setEditingProjectId(null);
    setProjectFormError('');
    setCreateProjectOpen(true);
  };

  const openProjectDetails = async (project: Pick<Project, 'id'>, options: { keepLocation?: boolean } = {}) => {
    if (!options.keepLocation) writeProjectLocation(project.id);
    const selection = beginDetailSelection(project.id);
    const revision = ++selection.readRevision;

    try {
      const details = await readCurrentProjectDetails(project.id, () => detailSelectionRef.current === selection && selection.readRevision === revision);
      if (details) setSelectedProjectDetails(details);
    } catch (error) {
      if (detailSelectionRef.current === selection && selection.readRevision === revision) {
        // No page without its detail: the URL goes back to the list it was opened from.
        if (!options.keepLocation) writeProjectLocation(null, 'overview', 'replace');
        // MAIR-1421: « Ce projet n’existe pas ou vous n’y avez pas accès. » rather than the BFF's generic text.
        setAlert({ type: 'error', message: getProjectReadErrorMessage(error) });
      }
    }
  };

  openProjectDetailsRef.current = openProjectDetails;

  const openEditProject = async (project: Project) => {
    if (projectFormPendingRef.current || project.permissions?.canEdit === false) return;
    const opening = Symbol('project form opening');
    projectFormOpeningRef.current = opening;
    const verification = projectVerificationsRef.current.get(project.id);
    const isCurrent = () => projectFormOpeningRef.current === opening && !projectFormPendingRef.current &&
      projectVerificationsRef.current.get(project.id) === verification;
    let form = projectToFormState(project);
    let formError = '';
    let verifiedDetail = false;
    const denyEdit = (error: unknown) => {
      // A newly denied current project cannot keep its older editor available.
      if (editingProjectId === project.id) {
        setCreateProjectOpen(false);
        setEditingProjectId(null);
      }
      showError(error);
    };

    try {
      const details = await getProjectDetails(project.id);
      if (!isCurrent()) return;
      try {
        assertProjectDetailsIdentity(project.id, details);
      } catch (error) {
        showError(error);
        return;
      }
      if (details.project.permissions?.canEdit === false) {
        denyEdit(new Error('La modification de ce projet est non autorisée.'));
        return;
      }
      form = projectToFormState(mergeProjectDetails(details));
      verifiedDetail = true;
    } catch (error) {
      if (!isCurrent() || isAbortError(error)) return;
      if (error instanceof BffProjectNavigationRequiredError ||
          (error instanceof BffProjectError && (error.status === 401 || error.status === 403))) {
        denyEdit(error);
        return;
      }
      // Retain the existing displayed-record fallback, but disclose that its
      // newer detail could not be read. Never use a foreign/denied detail.
      formError = `Les données récentes n’ont pas pu être chargées : ${getBffProjectErrorMessage(error)}. Le formulaire reprend le projet déjà affiché.`;
      showError(error);
    }

    if (!isCurrent()) return;
    // Commit target and fields together; a waiting replacement must not
    // silently retarget a currently displayed draft before its data arrives.
    projectFormOpeningRef.current = null;
    setEditingProjectId(project.id);
    setProjectForm(form);
    setProjectFormError(formError);
    setCreateProjectOpen(true);
    if (verifiedDetail) completeProjectVerification(project.id, verification);
  };

  const closeCreateProject = () => {
    if (projectFormPendingRef.current) return;
    projectFormOpeningRef.current = null;
    if (!editingProjectId && newProjectReceiptIssuesRef.current.has('create')) uncertainCreationDraftRef.current = projectForm;
    if (!editingProjectId && verifiedCreationRef.current) {
      // Only explicit dismissal releases the accepted creation draft; a GET
      // never makes the same create form capable of sending its POST again.
      uncertainCreationDraftRef.current = null;
      verifiedCreationRef.current = null;
      setVerifiedCreation(null);
    }
    setCreateProjectOpen(false);
    setEditingProjectId(null);
    setProjectFormError('');
  };

  const updateProjectForm = (patch: Partial<ProjectFormState>) => {
    if (projectFormPendingRef.current) return;
    projectFormOpeningRef.current = null;
    setProjectForm((current) => ({ ...current, ...patch }));
    if (projectFormError) setProjectFormError('');
  };

  const keepProjectFormCurrent = () => {
    if (!projectFormPendingRef.current) projectFormOpeningRef.current = null;
  };

  // MAIR-880: a saved update that moved the project out of the caller's groups (204) removes it from the page.
  const forgetMovedProject = async (projectId: string, title: string) => {
    ++pageRevisionRef.current;
    setProjects((current) => current.filter((value) => value.id !== projectId));
    if (detailSelectionRef.current?.projectId === projectId) closeProjectDetails();
    try {
      await refreshProjectsPage({ silent: true, throwOnError: true });
    } catch {
      // The write is confirmed: a failed refresh must not invite a second PATCH.
    }
    // MAIR-846 (C7): back to the list with the « Modifications enregistrées » toast.
    setFeedback({ title: 'Modifications enregistrées', message: `Projet « ${title} » enregistré dans un groupe dont vous n’êtes pas membre : il ne fait plus partie de vos projets.` });
  };

  const updateProjectFromForm = async (projectId: string, form: ProjectFormState) => {
    setAlert(null);
    requireVerifiedProject(projectId);
    const selection = detailSelectionRef.current;
    const taskRevision = taskConfirmationsRef.current.get(projectId)?.revision ?? 0;
    if (!validateProjectForm(form)) {
      const error = new Error('Les champs obligatoires doivent être renseignés.');
      showError(error);
      throw error;
    }

    // MAIR-846 (C7): only the fields changed on the page are sent; nothing changed, nothing written.
    const shown = selectedProjectDetails?.project.id === projectId ? selectedProjectDetails.project : projects.find((project) => project.id === projectId);
    const body = shown ? changedProjectBody(form, projectToFormState(shown)) : updateProjectBodyFromForm(form);
    if (Object.keys(body).length === 0) return;

    let details: ProjectDetailsResponse | null;
    try {
      details = await updateProject(projectId, body);
    } catch (error) {
      showError(error);
      throw error;
    }
    if (!details) {
      await forgetMovedProject(projectId, form.title.trim());
      return;
    }
    requireProjectReceipt(projectId, details);
    const confirmed = applyConfirmedProject(details, false, taskRevision);
    updateSelectedProject(confirmed, selection);
    try {
      await refreshProjectsPage({ silent: true, throwOnError: true });
      setFeedback({ title: 'Modifications enregistrées', message: `Projet « ${details.project.title} » modifié.` });
    } catch (error) {
      // The mutation is confirmed: a failed refresh must not invite a second PATCH.
      setAlert({ type: 'info', message: `Projet "${details.project.title}" enregistré. Actualisation impossible : ${getBffProjectErrorMessage(error)}` });
    }
  };

  const moveProjectStatus = async (project: Project, status: ProjectStatus) => {
    // MAIR-1088: the project's own rights decide (a member with the `manager` role manages it whatever their role).
    // A closed project is read-only: its managers may only reopen it in an open status (`canReopen`).
    if (project.status === status || !projectStatusTargets(project).includes(status)) return;
    const reopening = project.status === 'done' && project.permissions?.canEdit !== true;
    setAlert(null);

    const selection = detailSelectionRef.current;
    const taskRevision = taskConfirmationsRef.current.get(project.id)?.revision ?? 0;
    try {
      requireVerifiedProject(project.id, reopening ? 'canReopen' : 'canEdit');
      const details = await updateProject(project.id, { status });
      if (!details) {
        await forgetMovedProject(project.id, project.title);
        return;
      }
      requireProjectReceipt(project.id, details);
      const confirmed = applyConfirmedProject(details, false, taskRevision);
      updateSelectedProject(confirmed, selection);
      await refreshProjectsPage({ silent: true });
      setFeedback(reopening
        ? { title: 'Projet rouvert', message: `« ${project.title} » est rouvert en « ${projectStatusLabel(status)} ».` }
        : { title: 'Statut mis à jour', message: `« ${project.title} » est maintenant « ${projectStatusLabel(status)} ».` });
    } catch (error) {
      showError(error);
    }
  };

  const saveProject = async (event: React.FormEvent<HTMLFormElement>, template?: ProjectTemplate) => {
    event.preventDefault();
    // The ref also protects two events captured before React renders disabled controls.
    if (projectFormPendingRef.current || (!editingProjectId && (newProjectReceiptIssuesRef.current.has('create') || verifiedCreationRef.current))) return;
    projectFormOpeningRef.current = null;
    setAlert(null);

    if (!validateProjectForm(projectForm)) {
      setProjectFormError('Les champs obligatoires doivent être renseignés.');
      return;
    }
    // A single linkable group is the only possible choice: it is sent even when the field was left empty.
    const submittedForm = editingProjectId || projectForm.groupId || projectGroups?.length !== 1
      ? projectForm
      : { ...projectForm, groupId: projectGroups[0].id };
    if (!editingProjectId && !submittedForm.groupId) {
      setProjectFormError('Le groupe est obligatoire.');
      return;
    }

    projectFormPendingRef.current = true;
    const selection = detailSelectionRef.current;
    const taskRevision = editingProjectId ? taskConfirmationsRef.current.get(editingProjectId)?.revision ?? 0 : undefined;
    const knownAtDispatch = new Set(knownProjectIdsRef.current);
    setProjectFormPending(true);
    setProjectFormError('');
    try {
      if (editingProjectId) requireVerifiedProject(editingProjectId);
      const details = editingProjectId
        ? await updateProject(editingProjectId, updateProjectBodyFromForm(projectForm))
        : template
          ? await (() => {
            if (!workflowPort?.createProjectFromTemplate) throw new Error('La création depuis un modèle est indisponible.');
            return workflowPort.createProjectFromTemplate(template, createProjectBodyFromForm(submittedForm));
          })()
          : await createProject(createProjectBodyFromForm(submittedForm));
      if (!details) {
        // Only an update answers without a body (204): the project left the caller's groups.
        setCreateProjectOpen(false);
        setEditingProjectId(null);
        setProjectForm(createProjectFormState());
        await forgetMovedProject(editingProjectId ?? '', projectForm.title.trim());
        return;
      }
      if (editingProjectId) requireProjectReceipt(editingProjectId, details);
      else requireNewProjectReceipt(details, 'create', { kind: 'create', title: projectForm.title }, knownAtDispatch);
      const confirmed = applyConfirmedProject(details, !editingProjectId, taskRevision);

      // Only the confirmed write discards the draft. A later read failure is not a refusal.
      setCreateProjectOpen(false);
      setEditingProjectId(null);
      setProjectForm(createProjectFormState());
      if (editingProjectId) {
        updateSelectedProject(confirmed, selection);
      } else {
        // MAIR-836 (Figma F3 3.5): the new card shows in its column of the unfiltered first page, no detail opens.
        resetProjectFilters();
      }
      try {
        await refreshProjectsPage(editingProjectId
          ? { silent: true, throwOnError: true }
          : { search: '', status: 'all', priority: 'all', dueBefore: '', dueAfter: '', page: 1, silent: true, throwOnError: true });
        if (editingProjectId) setAlert({ type: 'success', message: `Projet "${details.project.title}" modifié.` });
        else setFeedback({ title: 'Projet créé', message: `Projet « ${details.project.title} » créé.` });
      } catch (error) {
        setAlert({ type: 'info', message: `Projet "${details.project.title}" enregistré. Actualisation impossible : ${getBffProjectErrorMessage(error)}` });
      }
    } catch (error) {
      // A refused write keeps every field and nested task, with an error inside the dialog.
      if (!(error instanceof ProjectReceiptVerificationRequiredError) && !(error instanceof NewProjectReceiptVerificationRequiredError)) setProjectFormError(getBffProjectErrorMessage(error));
    } finally {
      projectFormPendingRef.current = false;
      setProjectFormPending(false);
    }
  };

  const duplicateProject = async (project: Project) => {
    if (project.permissions?.canDuplicate === false || duplicatingProjects.current.has(project.id)) return;
    const key = `duplicate:${project.id}`;
    const uncertainReceipt = newProjectReceiptIssuesRef.current.get(key);
    if (uncertainReceipt) {
      showInfo(uncertainReceipt.verificationId ? NEW_PROJECT_TASK_VERIFICATION_MESSAGE : NEW_PROJECT_VERIFICATION_MESSAGE);
      return;
    }
    // Prevent a second event before React renders the disabled action.
    setAlert(null);
    duplicatingProjects.current.add(project.id);
    setDuplicatingProjectIds((current) => [...current, project.id]);
    const knownAtDispatch = new Set(knownProjectIdsRef.current);
    try {
      const details = await duplicateBffProject(project.id);
      requireNewProjectReceipt(details, key, { kind: 'duplicate', title: project.title, sourceId: project.id }, knownAtDispatch);
      applyConfirmedProject(details, true);

      resetProjectFilters();
      await refreshProjectsPage({ search: '', status: 'all', priority: 'all', dueBefore: '', dueAfter: '', page: 1, silent: true });
      setAlert({ type: 'success', message: `Projet "${details.project.title}" dupliqué.` });
    } catch (error) {
      if (error instanceof NewProjectReceiptVerificationRequiredError) showInfo(error.message);
      else showError(error);
    } finally {
      duplicatingProjects.current.delete(project.id);
      setDuplicatingProjectIds((current) => current.filter((id) => id !== project.id));
    }
  };

  const deleteProject = async (project: Project) => {
    setProjectPendingDeletion(project);
  };

  const confirmProjectDeletion = async () => {
    const project = projectPendingDeletion;
    if (!project) return;
    setAlert(null);

    try {
      await deleteBffProject(project.id);
      ++pageRevisionRef.current;
      setProjects((current) => current.filter((value) => value.id !== project.id));
      setProjectPendingDeletion(null);
      if (detailSelectionRef.current?.projectId === project.id) closeProjectDetails();
      if (editingProjectId === project.id) closeCreateProject();
      await refreshProjectsPage({ silent: true });
      setAlert({ type: 'success', message: `Projet "${project.title}" supprimé.` });
    } catch (error) {
      showError(error);
    }
  };

  const selectedProjects = projects.filter((project) => selectedProjectIds.has(project.id));

  const changeProjectSelection = (projectIds: string[], selected: boolean) => {
    setSelectedProjectIds((current) => {
      const next = new Set(current);
      for (const id of projectIds) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const clearProjectSelection = () => setSelectedProjectIds(new Set());

  const requestBulkProjectDeletion = () => {
    if (selectedProjects.length > 0) setBulkDeletionOpen(true);
  };

  const cancelBulkProjectDeletion = () => {
    if (!bulkDeletionPending) setBulkDeletionOpen(false);
  };

  // MAIR-833 / MAIR-1089: one `POST /projects/bulk-delete` for the selection, one result per project. Deleted
  // projects leave the page and the selection; refused ones stay selected and are reported with their reason.
  const confirmBulkProjectDeletion = async () => {
    const targets = selectedProjects;
    if (targets.length === 0 || bulkDeletionPending) return;
    setAlert(null);
    setBulkDeletionPending(true);
    try {
      let results: Map<string, BulkDeletionResult['status']> | null = null;
      let failure = '';
      try {
        results = new Map((await bulkDeleteProjects(targets.map((project) => project.id))).map((result) => [result.projectId, result.status]));
      } catch (error) {
        failure = getBffProjectErrorMessage(error);
      }
      const deleted = targets.filter((project) => results?.get(project.id) === 'deleted');
      const refused = targets.flatMap((project) => {
        const status = results?.get(project.id);
        if (status === 'deleted') return [];
        const message = !results ? failure : status === 'forbidden' ? 'suppression non autorisée' : status === 'not_found' ? 'projet introuvable ou plus visible' : 'aucun résultat reçu';
        return [{ project, message }];
      });
      setBulkDeletionOpen(false);
      if (deleted.length > 0) {
        const deletedIds = new Set(deleted.map((project) => project.id));
        ++pageRevisionRef.current;
        setProjects((current) => current.filter((project) => !deletedIds.has(project.id)));
        setSelectedProjectIds((current) => new Set([...current].filter((id) => !deletedIds.has(id))));
        if (detailSelectionRef.current && deletedIds.has(detailSelectionRef.current.projectId)) closeProjectDetails();
        if (editingProjectId && deletedIds.has(editingProjectId)) closeCreateProject();
        setFeedback(bulkDeletionFeedback(deleted.map((project) => project.title)));
        await refreshProjectsPage({ silent: true });
      } else if (results && refused.some(({ project }) => results?.get(project.id) === 'not_found')) {
        // A project deleted meanwhile by someone else leaves the page with the refresh.
        await refreshProjectsPage({ silent: true });
      }
      if (refused.length > 0) {
        const plural = refused.length > 1;
        setAlert({
          type: 'error',
          message: `${refused.length} projet${plural ? 's' : ''} n’${plural ? 'ont' : 'a'} pas pu être supprimé${plural ? 's' : ''} : ${
            refused.map(({ project, message }) => `« ${project.title} » (${message})`).join(', ')
          }. ${plural ? 'Ils restent sélectionnés' : 'Il reste sélectionné'}.`,
        });
      }
    } finally {
      setBulkDeletionPending(false);
    }
  };

  const addProjectTask = async (project: Project, taskDraft: ProjectTaskDraft) => {
    const selection = detailSelectionRef.current;
    const title = taskDraft.title.trim();
    if (!title) return;
    if (uncertainTaskCreationsRef.current.has(project.id)) throw new NewTaskReceiptVerificationRequiredError();
    if (taskCreationWritesRef.current.has(project.id)) throw new Error('Une création de tâche est déjà en cours pour ce projet. Le brouillon est conservé.');
    if (workflowSavesRef.current.has(project.id)) throw new Error(`${WORKFLOW_STATUS_SAVE_PENDING} Le brouillon est conservé.`);
    setAlert(null);
    taskCreationWritesRef.current.add(project.id);
    setTaskCreationStates(current => new Map(current).set(project.id, { ...current.get(project.id), pending: true }));
    try {
      // The page DTO does not supply tasks for a never-opened card. Establish
      // a coherent baseline before dispatch rather than trusting an unseen ID.
      if (!knownTaskIdsRef.current.has(project.id)) {
        const baseline = await getProjectDetails(project.id);
        assertProjectDetailsIdentity(project.id, baseline);
        knownTaskIdsRef.current.set(project.id, new Set(baseline.taskItems.map(task => task.id)));
      }
      // Capture before dispatch: a GET during the POST can legitimately observe
      // the new task. Previously confirmed creations stay independently guarded.
      const knownAtDispatch = new Set(knownTaskIdsRef.current.get(project.id));
      for (const task of project.taskItems ?? []) knownAtDispatch.add(task.id);
      if (selectedProjectDetails?.project.id === project.id) for (const task of selectedProjectDetails.taskItems) knownAtDispatch.add(task.id);
      const confirmed = await createProjectTask(project.id, taskBodyFromDraft(taskDraft));
      if (!confirmed.id.trim() || knownAtDispatch.has(confirmed.id) || confirmedNewTaskIdsRef.current.get(project.id)?.has(confirmed.id)) {
        uncertainTaskCreationsRef.current.set(project.id, title);
        setTaskCreationStates(current => new Map(current).set(project.id, {
          pending: true, uncertainTitle: title,
          draft: { title: taskDraft.title, status: taskDraft.status, ...(taskDraft.statusId ? { statusId: taskDraft.statusId } : {}), priority: taskDraft.priority, dueDate: taskDraft.dueDate, labels: [...taskDraft.labels], assignees: taskDraft.assignees.map(getPersonValue) },
        }));
        // Invalidate reads begun before this receipt without fabricating a task
        // confirmation or locking the existing row whose ID was reused.
        const previous = taskConfirmationsRef.current.get(project.id);
        taskConfirmationsRef.current.set(project.id, { revision: (previous?.revision ?? 0) + 1, changes: new Map(previous?.changes), latest: new Map(previous?.latest) });
        ++pageRevisionRef.current;
        pageReadPendingRef.current = false;
        setPageLoading(false);
        throw new NewTaskReceiptVerificationRequiredError();
      }
      const created = confirmedNewTaskIdsRef.current.get(project.id) ?? new Set<string>();
      created.add(confirmed.id);
      confirmedNewTaskIdsRef.current.set(project.id, created);
      applyConfirmedTask(project.id, confirmed.id, confirmed, selection);
      // A confirmed creation followed by a failed GET must not offer the POST again.
      try {
        if (!await refreshProjectDetails(project.id, selection)) return;
        await refreshProjectsPage({ silent: true });
        // MAIR-859 (Figma F6 6.6): the confirmation floats as a toast over the board.
        setFeedback({ title: 'Tâche ajoutée', message: `Tâche « ${confirmed.title} » ajoutée à « ${project.title} ».` });
      } catch (error) {
        showInfo(`Tâche "${confirmed.title}" enregistrée. Actualisation impossible : ${getBffProjectErrorMessage(error)}`);
      }
    } catch (error) {
      if (error instanceof NewTaskReceiptVerificationRequiredError) showInfo(error.message);
      else showError(error);
      throw error;
    } finally {
      taskCreationWritesRef.current.delete(project.id);
      setTaskCreationStates(current => new Map(current).set(project.id, { ...current.get(project.id), pending: false }));
    }
  };

  const inspectTaskCreation = async (projectId: string) => {
    if (!uncertainTaskCreationsRef.current.has(projectId) || taskCreationInspectionsRef.current.has(projectId) || taskCreationWritesRef.current.has(projectId)) return;
    taskCreationInspectionsRef.current.add(projectId);
    setTaskCreationStates(current => new Map(current).set(projectId, { ...current.get(projectId), inspectionPending: true, inspectionError: '', inspectionMessage: '' }));
    try {
      const details = await refreshProjectDetails(projectId, detailSelectionRef.current, false);
      if (!details) throw new Error('La fiche a changé pendant la lecture. Inspectez à nouveau les données, sans renvoyer la création.');
      // This DTO has no creation-request correlation. Never resolve uncertainty
      // by title matching, a successful GET, or the colliding existing task ID.
      setTaskCreationStates(current => new Map(current).set(projectId, { ...current.get(projectId), inspectionMessage: 'Données du projet relues. La création acceptée reste non vérifiée ; aucune écriture n’a été répétée.' }));
    } catch (error) {
      setTaskCreationStates(current => new Map(current).set(projectId, { ...current.get(projectId), inspectionError: getBffProjectErrorMessage(error) }));
    } finally {
      taskCreationInspectionsRef.current.delete(projectId);
      setTaskCreationStates(current => new Map(current).set(projectId, { ...current.get(projectId), inspectionPending: false }));
    }
  };

  const preserveUncertainTaskDraft = useCallback((projectId: string, patch: Partial<TaskFormState>) => {
    if (!uncertainTaskCreationsRef.current.has(projectId)) return;
    setTaskCreationStates(current => {
      const state = current.get(projectId);
      if (!state?.draft) return current;
      return new Map(current).set(projectId, { ...state, draft: { ...state.draft, ...patch } });
    });
  }, []);

  const setTaskWriteError = (projectId: string, taskId: string, message?: string) => {
    setTaskWriteErrorsByProject(current => {
      const next = new Map(current);
      const errors = new Map(current.get(projectId));
      if (message) errors.set(taskId, message);
      else errors.delete(taskId);
      if (errors.size) next.set(projectId, errors);
      else next.delete(projectId);
      return next;
    });
  };

  const showTaskWriteError = (projectId: string, taskId: string, error: unknown) => {
    setTaskWriteError(projectId, taskId, getBffProjectErrorMessage(error));
    showError(error);
  };

  const runTaskWrite = async (projectId: string, taskId: string, write: () => Promise<void>, rejectIfPending = false) => {
    if (taskVerificationsRef.current.get(projectId)?.has(taskId)) {
      if (rejectIfPending) throw new ProjectTaskVerificationRequiredError();
      return;
    }
    if (workflowSavesRef.current.has(projectId)) {
      if (rejectIfPending) throw new WorkflowWriteRefusedError(WORKFLOW_STATUS_SAVE_PENDING);
      showInfo(WORKFLOW_STATUS_SAVE_PENDING);
      return;
    }
    // Tuple encoding avoids collisions between arbitrary project/task IDs.
    const key = JSON.stringify([projectId, taskId]);
    if (taskWritesRef.current.has(key)) {
      // An edit form must retain its draft, not interpret a skipped write as a
      // confirmation and clear itself. Row status/delete repeats are ignored.
      if (rejectIfPending) throw new Error('Une opération est déjà en cours pour cette tâche. Réessayez après sa confirmation.');
      return;
    }
    setAlert(null);
    taskWritesRef.current.add(key);
    setTaskWriteError(projectId, taskId);
    setPendingTasksByProject(current => {
      const next = new Map(current);
      next.set(projectId, new Set(current.get(projectId)).add(taskId));
      return next;
    });
    try {
      await write();
    } finally {
      taskWritesRef.current.delete(key);
      setPendingTasksByProject(current => {
        const next = new Map(current);
        const tasks = new Set(current.get(projectId));
        tasks.delete(taskId);
        if (tasks.size) next.set(projectId, tasks);
        else next.delete(projectId);
        return next;
      });
    }
  };

  const verifyInconsistentTaskReceipt = async (projectId: string, taskId: string, selection: DetailSelection | null) => {
    taskVerificationsRef.current.set(projectId, new Set(taskVerificationsRef.current.get(projectId)).add(taskId));
    setUnverifiedTasksByProject(new Map(taskVerificationsRef.current));
    // A read started before this uncertain confirmation cannot unlock it.
    const previous = taskConfirmationsRef.current.get(projectId);
    taskConfirmationsRef.current.set(projectId, { revision: (previous?.revision ?? 0) + 1, changes: new Map(previous?.changes), latest: new Map(previous?.latest) });
    ++pageRevisionRef.current;
    setTaskWriteError(projectId, taskId, TASK_VERIFICATION_MESSAGE);
    showInfo(TASK_VERIFICATION_MESSAGE);
    try {
      const details = await refreshProjectDetails(projectId, selection);
      if (!details) return false;
      showInfo('La fiche a été vérifiée par lecture. Consultez les données reçues avant toute nouvelle action.');
      await refreshProjectsPage({ silent: true });
      return true;
    } catch {
      // The accepted write is never replayed. Only a coherent detail GET may
      // release this target; uncertainty stays distinct from write refusal.
      return false;
    }
  };

  const updateProjectTask = async (projectId: string, taskId: string, taskDraft: ProjectTaskDraft) => {
    const selection = detailSelectionRef.current;
    const title = taskDraft.title.trim();
    if (!title) return;

    return runTaskWrite(projectId, taskId, async () => {
      let confirmed: ProjectTask;
      try {
        confirmed = await updateBffProjectTask(projectId, taskId, taskBodyFromDraft(taskDraft));
      } catch (error) {
        showTaskWriteError(projectId, taskId, error);
        throw error;
      }
      if (confirmed.id !== taskId) {
        if (!await verifyInconsistentTaskReceipt(projectId, taskId, selection)) throw new ProjectTaskVerificationRequiredError();
        return;
      }
      applyConfirmedTask(projectId, confirmed.id, confirmed, selection);
      try {
        if (!await refreshProjectDetails(projectId, selection)) return;
        await refreshProjectsPage({ silent: true });
        setFeedback({ title: 'Tâche mise à jour', message: `Tâche « ${confirmed.title} » modifiée.` });
      } catch (error) {
        showInfo(`Tâche "${confirmed.title}" enregistrée. Actualisation impossible : ${getBffProjectErrorMessage(error)}`);
      }
    }, true);
  };

  const changeProjectTaskStatus = async (
    projectId: string,
    taskId: string,
    status: ProjectStatus,
    statusId?: string
  ) => {
    const selection = detailSelectionRef.current;
    // MAIR-859: `true` once the BFF confirmed the status, so the board keeps the card in its new column (C2).
    let confirmedStatus = false;
    await runTaskWrite(projectId, taskId, async () => {
      let updatedTask: ProjectTask;
      try {
        updatedTask = await updateProjectTaskStatus(projectId, taskId, status, statusId);
      } catch (error) {
        // The board puts the card back in its column; the refusal floats as an error toast (Figma F6).
        setTaskWriteError(projectId, taskId, getBffProjectErrorMessage(error));
        setFeedback({ tone: 'error', title: 'Statut non modifié', message: getBffProjectErrorMessage(error) });
        return;
      }
      if (updatedTask.id !== taskId || (statusId && updatedTask.statusId !== statusId)) {
        await verifyInconsistentTaskReceipt(projectId, taskId, selection);
        return;
      }
      confirmedStatus = true;
      applyConfirmedTask(projectId, updatedTask.id, updatedTask, selection);
      try {
        if (!await refreshProjectDetails(projectId, selection)) return;
        await refreshProjectsPage({ silent: true });
        // MAIR-859 (Figma F6 6.4): « Tâche terminée » / « Statut mis à jour » toast, the progress is the refreshed one.
        setFeedback(status === 'done'
          ? { title: 'Tâche terminée', message: `« ${updatedTask.title} » est terminée.` }
          : { title: 'Statut mis à jour', message: `« ${updatedTask.title} » est maintenant « ${updatedTask.statusName ?? updatedTask.statusLabel ?? projectStatusLabel(status)} ».` });
      } catch (error) {
        showInfo(`Tâche "${updatedTask.title}" enregistrée. Actualisation impossible : ${getBffProjectErrorMessage(error)}`);
      }
    });
    return confirmedStatus;
  };

  // Workflow writes (MAIR-570) share the task write guards. A refusal before dispatch is a
  // WorkflowWriteRefusedError; a dispatched write keeps the port's receipt and re-read checks.
  const refreshAfterWorkflowWrite = async (projectId: string, selection: DetailSelection | null) => {
    try {
      if (await refreshProjectDetails(projectId, selection)) await refreshProjectsPage({ silent: true });
    } catch (error) {
      showInfo(`Modification enregistrée. Actualisation impossible : ${getBffProjectErrorMessage(error)}`);
    }
  };

  const saveWorkflowStatuses = async (draft: { projectId: string; revision: string; statuses: TaskStatusDefinition[]; migrations: StatusMigration[] }, signal: AbortSignal): Promise<ProjectWorkflowSnapshot> => {
    if (!workflowPort?.saveProjectStatuses) throw new WorkflowWriteRefusedError(WORKFLOW_UNAVAILABLE);
    const { projectId } = draft;
    if (workflowSavesRef.current.has(projectId)) throw new WorkflowWriteRefusedError(WORKFLOW_STATUS_SAVE_PENDING);
    const taskWriteInFlight = [...taskWritesRef.current].some(key => (JSON.parse(key) as [string, string])[0] === projectId);
    if (taskWriteInFlight || taskCreationWritesRef.current.has(projectId)) throw new WorkflowWriteRefusedError(WORKFLOW_TASK_WRITE_PENDING);
    if (taskVerificationsRef.current.get(projectId)?.size) throw new WorkflowWriteRefusedError(WORKFLOW_TASKS_UNVERIFIED);
    const selection = detailSelectionRef.current;
    workflowSavesRef.current.add(projectId);
    try {
      const snapshot = await workflowPort.saveProjectStatuses(draft, signal);
      await refreshAfterWorkflowWrite(projectId, selection);
      return snapshot;
    } finally {
      workflowSavesRef.current.delete(projectId);
    }
  };

  const deleteProjectTask = async (projectId: string, taskId: string, taskTitle: string) => {
    const selection = detailSelectionRef.current;
    return runTaskWrite(projectId, taskId, async () => {
      try {
        await deleteBffProjectTask(projectId, taskId);
      } catch (error) {
        showTaskWriteError(projectId, taskId, error);
        return;
      }
      applyConfirmedTask(projectId, taskId, null, selection);
      try {
        if (!await refreshProjectDetails(projectId, selection)) return;
        await refreshProjectsPage({ silent: true });
        setFeedback({ title: 'Tâche supprimée', message: `Tâche « ${taskTitle} » supprimée.` });
      } catch (error) {
        showInfo(`Tâche "${taskTitle}" supprimée. Actualisation impossible : ${getBffProjectErrorMessage(error)}`);
      }
    });
  };

  // MAIR-1084: « Suspendre » puts the project on hold (`on-hold`), no longer in review.
  const closeProject = async (projectId: string, status: 'done' | 'on-hold' | 'review') => {
    setAlert(null);
    const selection = detailSelectionRef.current;
    const taskRevision = taskConfirmationsRef.current.get(projectId)?.revision ?? 0;
    try {
      requireVerifiedProject(projectId, 'canClose');
      const details = await closeBffProject(projectId, status);
      requireProjectReceipt(projectId, details);
      const confirmed = applyConfirmedProject(details, false, taskRevision);
      updateSelectedProject(confirmed, selection);
      await refreshProjectsPage({ silent: true });
      setAlert({
        type: 'success',
        message: status === 'done' ? `Projet "${details.project.title}" clôturé.` : status === 'on-hold' ? `Projet "${details.project.title}" suspendu.` : `Projet "${details.project.title}" mis en revue.`,
      });
    } catch (error) {
      showError(error);
    }
  };

  const logout = async () => {
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    setAlert(null);
    setLogoutError(null);
    try { await logoutAndReload(); } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'La déconnexion n’a pas abouti. Veuillez réessayer.');
    } finally {
      logoutPendingRef.current = false;
    }
  };

  const selectedProject = selectedProjectDetails?.project ?? null;
  const selectedProjectTasks = selectedProjectDetails?.taskItems ?? [];
  const pendingTaskIds = pendingTasksByProject.get(selectedProject?.id ?? '') ?? new Set<string>();
  const taskWriteErrors = taskWriteErrorsByProject.get(selectedProject?.id ?? '') ?? new Map<string, string>();
  const unverifiedTaskIds = unverifiedTasksByProject.get(selectedProject?.id ?? '') ?? new Set<string>();
  const canCreateProject =
    projectsPage?.access?.canCreateProject ?? false;
  const pageTitle = projectsPage?.page.title ?? 'Projets';
  const pageSubtitle = projectsPage?.page.subtitle ?? '';
  const frontHrefs = getActiveFrontHrefs();

  return {
    workflowPort,
    saveWorkflowStatuses,
    readCurrentTaskAssignee,
    projectsPage,
    projects,
    closeProjectDetails,
    detailRefreshError,
    detailRefreshPending,
    pendingTaskIds,
    taskWriteErrors,
    unverifiedTaskIds,
    taskCreationStates,
    inspectTaskCreation,
    preserveUncertainTaskDraft,
    unverifiedProjectIds,
    projectVerificationPendingIds,
    projectVerificationErrors,
    newProjectReceiptIssues,
    verifiedCreation,
    newProjectReceiptPendingKeys,
    newProjectReceiptErrors,
    verifyNewProjectReceipt,
    unverifiedDuplicationSourceIds,
    newProjectCatalogueReadPending,
    newProjectCatalogueReadError,
    readNewProjectCatalogue,
    verifyProjectReceipt,
    retryProjectDetails,
    linkedTaskId,
    linkedArchivedTask,
    viewMode,
    setViewMode: changeViewMode,
    statusFilter,
    setStatusFilter: changeStatusFilter,
    priorityFilter,
    setPriorityFilter: changePriorityFilter,
    dueRangeFilter: projectDueRange({ dueBefore: dueBeforeFilter, dueAfter: dueAfterFilter }),
    dueCustomLabel: projectDueCustomLabel({ dueBefore: dueBeforeFilter, dueAfter: dueAfterFilter }),
    setDueRangeFilter: changeDueRangeFilter,
    searchTerm,
    setSearchTerm: changeSearchTerm,
    alert,
    logoutError,
    setAlert,
    pageLoading,
    pageError,
    createProjectOpen,
    editingProjectId,
    projectPendingDeletion,
    setProjectPendingDeletion,
    projectForm,
    projectFormError,
    projectFormPending,
    duplicatingProjectIds,
    session,
    memberOptions,
    labelOptions,
    groupOptions,
    projectGroupsError,
    statusFilterOptions,
    priorityFilterOptions,
    projectStatusOptions,
    projectPriorityOptions,
    filteredProjects,
    feedback,
    clearFeedback,
    resetProjectFilters,
    filtersActive: Boolean(searchTerm.trim()) || statusFilter !== 'all' || priorityFilter !== 'all' || Boolean(dueBeforeFilter) || Boolean(dueAfterFilter),
    retryProjectsPage,
    changeProjectPage,
    openCreateProject,
    openProjectDetails,
    openEditProject,
    closeCreateProject,
    keepProjectFormCurrent,
    updateProjectForm,
    updateProjectFromForm,
    moveProjectStatus,
    saveProject,
    duplicateProject,
    deleteProject,
    confirmProjectDeletion,
    selectedProjects,
    changeProjectSelection,
    clearProjectSelection,
    bulkDeletionOpen,
    bulkDeletionPending,
    requestBulkProjectDeletion,
    cancelBulkProjectDeletion,
    confirmBulkProjectDeletion,
    addProjectTask,
    updateProjectTask,
    changeProjectTaskStatus,
    deleteProjectTask,
    closeProject,
    selectedProject,
    selectedProjectTasks,
    canCreateProject,
    pageTitle,
    pageSubtitle,
    frontHrefs,
    logout,
  };
}

export type ProjectsController = ReturnType<typeof useProjectsController>;

/** « 2 projets supprimés » / « « A » et « B » ont été supprimés. » (Figma F1 1.5). */
export function bulkDeletionFeedback(titles: string[]) {
  const quoted = titles.map((title) => `« ${title} »`);
  const list = quoted.length > 1 ? `${quoted.slice(0, -1).join(', ')} et ${quoted.at(-1)}` : quoted[0];
  const plural = titles.length > 1;
  return {
    title: `${titles.length} projet${plural ? 's' : ''} supprimé${plural ? 's' : ''}`,
    message: `${list} ${plural ? 'ont' : 'a'} été supprimé${plural ? 's' : ''}.`,
  };
}
