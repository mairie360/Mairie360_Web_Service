'use client';

import React from 'react';
import { Alert, ConfirmModal, Skeleton, ToastProvider, useMountedAnnouncement } from '@mairie360/lib-components/primitives';
import { KanbanBoard } from './components/KanbanBoard';
import { CreateProjectModal } from './components/CreateProjectModal';
import { ProjectPage } from './components/ProjectPage';
import { ProjectPagination } from './components/ProjectPagination';
import { TaskCreationNotice } from './components/TaskCreationNotice';
import { GridView } from './components/GridView';
import { TableView } from './components/TableView';
import { ProjectsEmptyState } from './components/ProjectsEmptyState';
import { FeedbackToast } from './components/FeedbackToast';
import { ProjectFiltersBar } from './components/ProjectFiltersBar';
import { WorkspaceHeader } from './components/WorkspaceHeader';
import { LogoutErrorNotice } from './components/LogoutErrorNotice';
import { PageReadError } from './components/PageReadError';
import { VerificationNotice } from './components/VerificationNotice';
import { WorkspaceLoading } from './components/WorkspaceLoading';
import { PAGE_SUBTITLE } from './page-text';
import { getNavigationHref } from '@/lib/navigation';
import { useSectionNavigation } from '@/lib/section-navigation';
import { useFrameSlot } from '@/components/AppFrame';
import { returnToLogin } from '../../lib/auth-token';
import { shellUser } from '../../lib/auth-session';
import type { ProjectsController } from './use-projects-controller';
import type { Project } from '@/modules/projects/types/project';
import { NEW_PROJECT_TASK_VERIFICATION_MESSAGE, NEW_PROJECT_VERIFICATION_MESSAGE, PROJECT_VERIFICATION_MESSAGE } from '../../lib/projectReceiptVerification';

export { PAGE_SUBTITLE }; // MAIR-1134: the subtitle of the page (MAIR-1379: in its own file, the loading state shows it).

export function ProjectsWorkspace({
  commune, workflowPort,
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
  verifyProjectReceipt,
  retryProjectDetails,
  linkedTaskId, linkedArchivedTask,
  viewMode,
  setViewMode,
  statusFilter,
  setStatusFilter,
  priorityFilter,
  setPriorityFilter,
  dueRangeFilter, dueCustomLabel,
  setDueRangeFilter,
  searchTerm,
  setSearchTerm,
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
  groupOptions,
  projectGroupsError,
  labelOptions,
  statusFilterOptions,
  priorityFilterOptions,
  projectStatusOptions,
  projectPriorityOptions,
  filteredProjects,
  feedback,
  clearFeedback,
  resetProjectFilters,
  filtersActive,
  retryProjectsPage,
  changeProjectPage,
  openCreateProject,
  openProjectDetails,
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
  openEditProject,
  logout,
}: ProjectsController & { /** Commune of the deployment, named in the shared header. */ commune?: string }) {
  // « Paramètres » of the header opens the settings section through the client router: the shell stays in place.
  const openSection = useSectionNavigation();
  const creationReceipt = newProjectReceiptIssues.get('create');
  const verifiesCreationDetail = Boolean(creationReceipt?.verificationId);
  const editedProject = editingProjectId ? projects.find(project => project.id === editingProjectId) : undefined;
  // The shared shell shows the account of the page's `access`, the commune of the deployment and signs out through this section.
  const account = shellUser(session);
  const duplicatingMessage = useMountedAnnouncement(duplicatingProjectIds.length > 0 ? 'Duplication du projet en cours…' : '');
  useFrameSlot({ user: { name: account.name, role: account.role }, commune, onLogout: logout });
  return (
    <ToastProvider regionLabel="Notifications des projets">
      <FeedbackToast feedback={feedback} onShown={clearFeedback} />
      <ConfirmModal
        open={Boolean(projectPendingDeletion)}
        title="Supprimer le projet"
        message={projectPendingDeletion && <>Le projet <strong>{projectPendingDeletion.title}</strong> et ses tâches seront supprimés définitivement.</>}
        confirmLabel="Supprimer"
        destructive
        initialFocus="cancel"
        onCancel={() => setProjectPendingDeletion(null)}
        onConfirm={() => void confirmProjectDeletion()}
      />

      {/* MAIR-833 (Figma F1 1.4): bulk deletion of the table selection. */}
      <ConfirmModal
        open={bulkDeletionOpen}
        title="Supprimer les projets"
        message={bulkDeletionMessage(selectedProjects)}
        confirmLabel="Confirmer la suppression"
        destructive
        busy={bulkDeletionPending}
        initialFocus="cancel"
        onCancel={cancelBulkProjectDeletion}
        onConfirm={() => void confirmBulkProjectDeletion()}
      />

      {createProjectOpen && (
        <CreateProjectModal
          key={editingProjectId ?? 'create'}
          mode={editingProjectId ? 'edit' : 'create'}
          workflowPort={workflowPort}
          form={projectForm}
          error={projectFormError}
          pending={projectFormPending}
          verificationRequired={editingProjectId ? unverifiedProjectIds.has(editingProjectId) : newProjectReceiptIssues.has('create')}
          verificationPending={editingProjectId ? projectVerificationPendingIds.has(editingProjectId) : verifiesCreationDetail ? newProjectReceiptPendingKeys.has('create') : newProjectCatalogueReadPending}
          verificationError={editingProjectId ? projectVerificationErrors.get(editingProjectId) : verifiesCreationDetail ? newProjectReceiptErrors.get('create') : newProjectCatalogueReadError}
          verificationMessage={editingProjectId ? PROJECT_VERIFICATION_MESSAGE : verifiesCreationDetail ? NEW_PROJECT_TASK_VERIFICATION_MESSAGE : NEW_PROJECT_VERIFICATION_MESSAGE}
          verificationLabel={editingProjectId || verifiesCreationDetail ? 'Vérifier le projet' : 'Actualiser le catalogue'}
          verificationPendingLabel={editingProjectId || verifiesCreationDetail ? 'Vérification du projet…' : 'Actualisation du catalogue…'}
          confirmedCreationTitle={!editingProjectId ? verifiedCreation?.title : undefined}
          canSave={!editingProjectId || editedProject?.permissions?.canEdit !== false}
          onVerify={() => editingProjectId ? verifyProjectReceipt(editingProjectId) : verifyNewProjectReceipt('create')}
          memberOptions={memberOptions}
          labelOptions={labelOptions}
          groupOptions={groupOptions}
          groupsError={projectGroupsError}
          statusOptions={projectStatusOptions}
          priorityOptions={projectPriorityOptions}
          onChange={updateProjectForm}
          onClose={closeCreateProject}
          onInteract={keepProjectFormCurrent}
          onSubmit={saveProject}
          onDelete={editedProject && editedProject.permissions?.canDelete !== false ? () => { closeCreateProject(); void deleteProject(editedProject); } : undefined}
        />
      )}

            {/* MAIR-846: a project reached by its URL shows as soon as its detail is in, even before the list. */}
            {!projectsPage && !pageError && !selectedProject && <WorkspaceLoading />}
            {/* The list spans the full content width like the artifact (24 px gutters); the project page keeps its own width. */}
            <div hidden={!projectsPage && !pageError && !selectedProject} className="w-full p-6">
              {logoutError && <LogoutErrorNotice message={logoutError} onBackToLogin={returnToLogin} />}
              {[...taskCreationStates].filter(([, state]) => state.uncertainTitle).map(([projectId, state]) => (
                <TaskCreationNotice key={projectId} state={state} onInspect={() => inspectTaskCreation(projectId)} />
              ))}
              {[...newProjectReceiptIssues].map(([key, issue]) => (
                <VerificationNotice
                  key={key}
                  title={`${issue.kind === 'create' ? 'Création' : 'Duplication'} non vérifiée : ${issue.title}`}
                  message={issue.verificationId ? NEW_PROJECT_TASK_VERIFICATION_MESSAGE : NEW_PROJECT_VERIFICATION_MESSAGE}
                  error={issue.verificationId ? newProjectReceiptErrors.get(key) : newProjectCatalogueReadError}
                  pending={issue.verificationId ? newProjectReceiptPendingKeys.has(key) : newProjectCatalogueReadPending}
                  label={issue.verificationId ? 'Vérifier le projet' : 'Actualiser le catalogue'}
                  pendingLabel={issue.verificationId ? 'Vérification du projet…' : 'Actualisation du catalogue…'}
                  onVerify={() => void verifyNewProjectReceipt(key)}
                />
              ))}
              {[...unverifiedProjectIds].map(projectId => {
                const title = projects.find(project => project.id === projectId)?.title ?? projectId;
                return <VerificationNotice
                  key={projectId}
                  title={title}
                  message={PROJECT_VERIFICATION_MESSAGE}
                  error={projectVerificationErrors.get(projectId)}
                  pending={projectVerificationPendingIds.has(projectId)}
                  label={`Vérifier le projet ${title}`}
                  pendingLabel="Vérification du projet…"
                  onVerify={() => void verifyProjectReceipt(projectId)}
                />;
              })}
              {alert && (
                <div className="mb-5">
                  {/* MAIR-608: in-page feedback is the lib Alert (a standalone Toast is not announced). */}
                  <Alert
                    tone={alert.type === 'error' ? 'danger' : alert.type}
                    title={alert.message}
                    onDismiss={() => setAlert(null)}
                  />
                </div>
              )}

              {/* MAIR-846: a project opens as a page in place of the list; the list stays mounted (filters, page, drafts). */}
              {selectedProject && (
                <div className="mx-auto w-full max-w-[1660px]">
                <ProjectPage
                  project={selectedProject}
                  workflowPort={workflowPort}
                  onSaveWorkflowStatuses={saveWorkflowStatuses}
                  workflowRole={projectsPage?.access.role}
                  readCurrentTaskAssignee={readCurrentTaskAssignee}
                  tasks={selectedProjectTasks}
                  highlightTaskId={linkedTaskId} linkedArchivedTask={linkedArchivedTask}
                  memberOptions={memberOptions}
                  labelOptions={labelOptions}
                  groupOptions={groupOptions}
                  groupsError={projectGroupsError}
                  statusOptions={projectStatusOptions}
                  priorityOptions={projectPriorityOptions}
                  onClose={closeProjectDetails}
                  refreshError={detailRefreshError}
                  refreshPending={detailRefreshPending}
                  projectVerificationRequired={unverifiedProjectIds.has(selectedProject.id)}
                  projectVerificationPending={projectVerificationPendingIds.has(selectedProject.id)}
                  pendingTaskIds={pendingTaskIds}
                  taskWriteErrors={taskWriteErrors}
                  unverifiedTaskIds={unverifiedTaskIds}
                  taskCreationState={taskCreationStates.get(selectedProject.id)}
                  onInspectTaskCreation={() => inspectTaskCreation(selectedProject.id)}
                  onPreserveTaskDraft={patch => preserveUncertainTaskDraft(selectedProject.id, patch)}
                  onRetry={retryProjectDetails}
                  onUpdateProject={updateProjectFromForm}
                  onAddTask={addProjectTask}
                  onUpdateTask={updateProjectTask}
                  onUpdateTaskStatus={changeProjectTaskStatus}
                  onDeleteTask={deleteProjectTask}
                  onCloseProject={closeProject}
                  onChangeStatus={moveProjectStatus}
                  onDuplicate={duplicateProject}
                  duplicationPending={duplicatingProjectIds.includes(selectedProject.id)}
                  duplicationVerificationRequired={unverifiedDuplicationSourceIds.has(selectedProject.id)}
                  onDelete={deleteProject}
                />
                </div>
              )}

              {/* Kept in the page outside the list, which the project details hide, and empty while nothing is
                  duplicated, so the message is announced from both views (RGAA 7.5). */}
              <p role="status" className="sr-only">{duplicatingMessage}</p>
              <div hidden={Boolean(selectedProject)}>
                <WorkspaceHeader
                  title={pageTitle}
                  subtitle={PAGE_SUBTITLE}
                  onCreate={canCreateProject ? () => openCreateProject() : undefined}
                  onSettings={() => openSection(getNavigationHref('settings'))}
                />

                <ProjectFiltersBar
                  search={searchTerm}
                  status={statusFilter}
                  priority={priorityFilter}
                  dueRange={dueRangeFilter} dueCustomLabel={dueCustomLabel}
                  statusOptions={statusFilterOptions}
                  priorityOptions={priorityFilterOptions}
                  viewMode={viewMode}
                  views={projectsPage?.page.views ?? []}
                  onSearchChange={setSearchTerm}
                  onStatusChange={setStatusFilter}
                  onPriorityChange={setPriorityFilter}
                  onDueRangeChange={setDueRangeFilter}
                  filtersActive={filtersActive}
                  onResetFilters={resetProjectFilters}
                  onViewModeChange={setViewMode}
                />

                <section className="pt-6">
                  {/* The text shown under the filters; the status region outside the list announces it. */}
                  {duplicatingMessage && (
                    <p aria-hidden="true" className="mb-4 text-sm font-medium text-[#57606a]">{duplicatingMessage}</p>
                  )}
                  {pageLoading && projects.length === 0 && (
                    <Skeleton label="Chargement des projets..." className="min-h-32" />
                  )}

                  {pageError && <PageReadError error={pageError} stale={projects.length > 0} loading={pageLoading} onRetry={() => void retryProjectsPage()} />}

                  {/* MAIR-1134 (C8): the view fades and rises in (260 ms) when it changes; no motion under prefers-reduced-motion. */}
                  {/* MAIR-487 (RGAA 9.1): the views sit under an h2, between the page h1 and the h3 of the columns or cards. */}
                  <h2 className="sr-only">{viewMode === 'kanban' ? 'Projets par statut' : viewMode === 'grid' ? 'Projets en grille' : 'Tableau des projets'}</h2>
                  <div key={viewMode} className="m360-view-enter">
                  {(!pageLoading || projects.length > 0) && (!pageError || projects.length > 0) && viewMode === 'kanban' && filtersActive && filteredProjects.length === 0 && (
                    <ProjectsEmptyState onReset={resetProjectFilters} />
                  )}

                  {(!pageLoading || projects.length > 0) && (!pageError || projects.length > 0) && !(filtersActive && filteredProjects.length === 0) && viewMode === 'kanban' && (
                    <KanbanBoard
                      projects={filteredProjects}
                      unverifiedDuplicationSourceIds={unverifiedDuplicationSourceIds}
                      duplicatingProjectIds={duplicatingProjectIds}
                      columns={projectsPage?.kanban.columns ?? []}
                      onProjectOpen={openProjectDetails}
                      onProjectDuplicate={duplicateProject}
                      onProjectDelete={deleteProject}
                      onProjectEdit={openEditProject}
                      onAddProject={canCreateProject ? openCreateProject : undefined}
                      onMoveProject={moveProjectStatus}
                    />
                  )}

                  {(!pageLoading || projects.length > 0) && (!pageError || projects.length > 0) && viewMode === 'grid' && (
                    <GridView
                      projects={filteredProjects}
                      unverifiedDuplicationSourceIds={unverifiedDuplicationSourceIds}
                      duplicatingProjectIds={duplicatingProjectIds}
                      onProjectOpen={openProjectDetails}
                      onProjectDuplicate={duplicateProject}
                      onProjectDelete={deleteProject}
                      onProjectEdit={openEditProject}
                      onProjectStatusChange={moveProjectStatus}
                      onResetFilters={filtersActive ? resetProjectFilters : undefined}
                    />
                  )}

                  {(!pageLoading || projects.length > 0) && (!pageError || projects.length > 0) && viewMode === 'table' && (
                    <TableView
                      projects={filteredProjects}
                      unverifiedDuplicationSourceIds={unverifiedDuplicationSourceIds}
                      duplicatingProjectIds={duplicatingProjectIds}
                      onProjectOpen={openProjectDetails}
                      onProjectDuplicate={duplicateProject}
                      onProjectDelete={deleteProject}
                      onProjectEdit={openEditProject}
                      onProjectStatusChange={moveProjectStatus}
                      onResetFilters={filtersActive ? resetProjectFilters : undefined}
                      selectedProjectIds={new Set(selectedProjects.map((project) => project.id))}
                      onSelectionChange={changeProjectSelection}
                      onClearSelection={clearProjectSelection}
                      onDeleteSelection={requestBulkProjectDeletion}
                    />
                  )}
                  </div>
                  {projectsPage && (
                    <ProjectPagination pagination={projectsPage.pagination} pending={pageLoading} stale={Boolean(pageError)} onChange={changeProjectPage} />
                  )}
                </section>
              </div>
            </div>
    </ToastProvider>
  );
}

/** « Les 2 projets sélectionnés et leurs 12 tâches seront supprimés. Cette action est irréversible. » */
export function bulkDeletionMessage(projects: Project[]) {
  const tasks = projects.reduce((total, project) => total + (project.tasks?.total ?? 0), 0);
  const taskText = `${tasks} tâche${tasks > 1 ? 's' : ''}`;
  const subject = projects.length > 1
    ? `Les ${projects.length} projets sélectionnés et leurs ${taskText} seront supprimés.`
    : `Le projet sélectionné et ses ${taskText} seront supprimés.`;
  return `${subject} Cette action est irréversible.`;
}
