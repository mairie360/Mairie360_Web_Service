import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import fixtures from '@tests/support/bff-fixtures.cjs';
import { getArchivedTasks } from '@/modules/projects/lib/bffProjectClient';
import { ProjectPage } from '../../ProjectPage';

// MAIR-1421 (F34, F36): the « Tâches terminées » section reads the tasks Project API archived.
vi.mock('@/modules/projects/lib/bffProjectClient', async (importOriginal) => ({
  ...(await importOriginal()),
  getArchivedTasks: vi.fn(),
}));

const page = fixtures.projectsPage();
const todo = fixtures.projectTask({ dueDate: '2026-01-01' });
const other = fixtures.projectTask({ id: 'task-2', title: 'Plan des voiries', priority: 'high', assignees: [fixtures.people.alice], responsible: fixtures.people.alice, dueDate: '2099-01-01' });
const props = (overrides = {}) => ({
  initialTab: 'tasks', project: { ...fixtures.projectListItem(), tasks: { total: 4, completed: 2, active: 2, archived: 2 } }, tasks: [todo, other],
  memberOptions: page.options.members, defaultTaskAssigneeId: 'user-3', labelOptions: page.options.labels, statusOptions: page.filters.statuses,
  priorityOptions: page.filters.priorities, onClose: vi.fn(), onUpdateProject: vi.fn(), onAddTask: vi.fn(), onUpdateTask: vi.fn(),
  onUpdateTaskStatus: vi.fn(async () => true), onDeleteTask: vi.fn(async () => undefined), onCloseProject: vi.fn(), ...overrides,
});
const column = (title) => screen.getByRole('heading', { name: title }).closest('[data-task-column]').getAttribute('data-task-column');
const moveTo = async (user, title, label) => {
  await user.click(screen.getByRole('button', { name: `Actions pour ${title}` }));
  await user.click(screen.getByRole('menuitemradio', { name: label }));
};

describe('ProjectTasksTab (MAIR-859)', () => {
  it('shows the board with « En retard » and the archived done tasks, filters, and switches to the list', async () => {
    const user = userEvent.setup();
    render(<ProjectPage {...props()} />);
    expect(column(todo.title)).toBe('todo');
    expect(within(screen.getByRole('heading', { name: todo.title }).closest('article')).getByText('En retard')).toBeTruthy();
    expect(screen.getByText('+ 2 tâches terminées')).toBeTruthy();
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une tâche' }), 'voiries');
    expect(screen.queryByRole('heading', { name: todo.title })).toBeNull();
    await user.clear(screen.getByRole('searchbox', { name: 'Rechercher une tâche' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /Priorité/ }), 'high');
    expect(screen.queryByRole('heading', { name: todo.title })).toBeNull();
    expect(screen.getByRole('heading', { name: other.title })).toBeTruthy();
    await user.selectOptions(screen.getByRole('combobox', { name: /Priorité/ }), '');
    await user.selectOptions(screen.getByRole('combobox', { name: /Assignée à/ }), fixtures.people.marie.id);
    expect(screen.getByRole('heading', { name: todo.title })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: other.title })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Liste' }));
    expect(screen.getByRole('table', { name: 'Tâches du projet' })).toBeTruthy();
  });

  it('MAIR-1178: combines the status and due-date filters with the others, shows the filtered empty state and resets', async () => {
    const user = userEvent.setup();
    const undated = fixtures.projectTask({ id: 'task-3', title: 'Affichage en mairie', status: 'review', dueDate: '' });
    render(<ProjectPage {...props({ tasks: [todo, other, undated] })} />);
    const heading = (title) => screen.queryByRole('heading', { name: title });
    const shown = () => [todo, other, undated].filter((task) => heading(task.title)).map((task) => task.id);
    expect(shown()).toEqual(['task-1', 'task-2', 'task-3']);
    expect(screen.queryByRole('button', { name: 'Réinitialiser les filtres' })).toBeNull();

    await user.selectOptions(screen.getByRole('combobox', { name: /Échéance/ }), 'overdue');
    expect(shown()).toEqual(['task-1']);
    await user.selectOptions(screen.getByRole('combobox', { name: /Échéance/ }), 'none');
    expect(shown()).toEqual(['task-3']);
    await user.selectOptions(screen.getByRole('combobox', { name: /Échéance/ }), 'later');
    await user.selectOptions(screen.getByRole('combobox', { name: /Priorité/ }), 'high');
    expect(shown()).toEqual(['task-2']);

    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'in-progress');
    expect(shown()).toEqual([]);
    expect(screen.getByText('Aucune tâche ne correspond aux filtres')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Liste' }));
    expect(screen.getByText('Aucune tâche ne correspond aux filtres')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Réinitialiser les filtres' })).toHaveLength(2);

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une tâche' }), 'mairie');
    await user.click(screen.getAllByRole('button', { name: 'Réinitialiser les filtres' })[1]);
    expect(screen.getByRole('searchbox', { name: 'Rechercher une tâche' }).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Réinitialiser les filtres' })).toBeNull();
    expect(screen.getByRole('table', { name: 'Tâches du projet' })).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Tableau' }));
    expect(shown()).toEqual(['task-1', 'task-2', 'task-3']);

    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'in-progress');
    expect(shown()).toEqual(['task-3']);
  });

  it('MAIR-1178: the status filter follows the column a card is shown in while its move is pending', async () => {
    const user = userEvent.setup();
    let resolve;
    const onUpdateTaskStatus = vi.fn(() => new Promise((done) => { resolve = done; }));
    render(<ProjectPage {...props({ onUpdateTaskStatus })} />);
    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'todo');
    expect(screen.getByRole('heading', { name: todo.title })).toBeTruthy();
    await moveTo(user, todo.title, 'En cours');
    expect(screen.queryByRole('heading', { name: todo.title })).toBeNull();
    await act(async () => resolve(false));
    expect(screen.getByRole('heading', { name: todo.title })).toBeTruthy();
  });

  it('moves a card with the project statuses, keeps it in « Terminé » once archived, and rolls back a refusal', async () => {
    const user = userEvent.setup();
    let resolve;
    const onUpdateTaskStatus = vi.fn(() => new Promise((done) => { resolve = done; }));
    const view = render(<ProjectPage {...props({ onUpdateTaskStatus })} />);
    await moveTo(user, todo.title, 'Terminé');
    expect(onUpdateTaskStatus).toHaveBeenCalledWith('project-1', todo.id, 'done', undefined);
    expect(column(todo.title)).toBe('done');
    await act(async () => resolve(true));
    // The BFF archived it: the detail no longer lists it, the board still shows it struck through.
    view.rerender(<ProjectPage {...props({ onUpdateTaskStatus, tasks: [other] })} />);
    expect(column(todo.title)).toBe('done');
    expect(screen.getByText('+ 1 tâche terminée')).toBeTruthy();
    await moveTo(user, other.title, 'En cours');
    expect(column(other.title)).toBe('in-progress');
    await act(async () => resolve(false));
    expect(column(other.title)).toBe('todo');
  });

  it('adds a task from a column with the current agent, or opens the sheet without one', async () => {
    const user = userEvent.setup();
    const onAddTask = vi.fn(async () => undefined);
    const view = render(<ProjectPage {...props({ onAddTask })} />);
    await user.click(screen.getByRole('button', { name: 'Ajouter dans En cours' }));
    await user.type(screen.getByLabelText('Titre de la nouvelle tâche dans En cours'), 'Consulter les riverains{Enter}');
    expect(onAddTask).toHaveBeenCalledTimes(1);
    expect(onAddTask.mock.calls[0][1]).toMatchObject({ title: 'Consulter les riverains', status: 'in-progress' });
    expect(onAddTask.mock.calls[0][1].responsible.id).toBe('user-3');
    view.unmount();
    render(<ProjectPage {...props({ onAddTask, defaultTaskAssigneeId: null })} />);
    await user.click(screen.getByRole('button', { name: 'Ajouter dans À faire' }));
    await user.type(screen.getByLabelText('Titre de la nouvelle tâche dans À faire'), 'Sans agent{Enter}');
    expect(onAddTask).toHaveBeenCalledTimes(1);
    const sheet = screen.getByRole('dialog', { name: 'Nouvelle tâche' });
    expect(within(sheet).getByLabelText(/^Titre/).value).toBe('Sans agent');
  });

  it('MAIR-1137: deletes a task from the « … » of its page after the confirmation and goes back to the board', async () => {
    const user = userEvent.setup();
    const onDeleteTask = vi.fn(async () => undefined);
    render(<ProjectPage {...props({ onDeleteTask })} />);
    await user.click(screen.getByRole('button', { name: `Ouvrir la tâche ${todo.title}` }));
    expect(screen.getByRole('article', { name: todo.title })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Modifier la tâche' })).toBeNull();
    await user.click(within(screen.getByRole('article', { name: todo.title })).getByRole('button', { name: `Actions pour ${todo.title}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Supprimer la tâche' }));
    await user.click(screen.getByRole('button', { name: 'Supprimer', exact: true }));
    expect(onDeleteTask).toHaveBeenCalledWith('project-1', todo.id, todo.title);
    expect(screen.queryByRole('article', { name: todo.title })).toBeNull();
  });

  it('MAIR-1137: changes the state from « Modifier », with « Enregistrer (n) » and the « Modifié » section', async () => {
    const user = userEvent.setup();
    const onUpdateTask = vi.fn(async () => undefined);
    render(<ProjectPage {...props({ onUpdateTask })} />);
    await user.click(screen.getByRole('button', { name: `Ouvrir la tâche ${todo.title}` }));
    await user.click(within(screen.getByRole('article', { name: todo.title })).getByRole('button', { name: 'Modifier', exact: true }));
    const dialog = within(screen.getByRole('dialog', { name: 'Modifier la tâche' }));
    expect(dialog.getByRole('button', { name: 'Enregistrer (0)' }).disabled).toBe(true);
    await user.click(within(dialog.getByRole('group', { name: /^État/ })).getByRole('radio', { name: /^Terminé/ }));
    expect(dialog.getByRole('region', { name: 'Attribution' }).textContent).toContain('Modifié');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer (1)' }));
    expect(onUpdateTask.mock.calls[0][2]).toMatchObject({ status: 'done' });
  });

  it('MAIR-1421 F34: « + N tâches terminées » opens the completed tasks, read on demand, and each opens read-only', async () => {
    const user = userEvent.setup();
    const archived = fixtures.projectTask({ id: 'task-8', title: 'Devis signé', status: 'done', completed: true });
    vi.mocked(getArchivedTasks).mockReset().mockResolvedValue(fixtures.archivedTasks([archived]));
    render(<ProjectPage {...props()} />);
    const toggle = screen.getByRole('button', { name: 'Tâches terminées (2)' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(getArchivedTasks).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '+ 2 tâches terminées' }));
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(toggle);
    const list = await screen.findByRole('list', { name: 'Liste des tâches terminées' });
    expect(vi.mocked(getArchivedTasks).mock.calls[0].slice(0, 2)).toEqual(['project-1', { page: 1, limit: 20 }]);
    await user.click(within(list).getByRole('button', { name: archived.title }));
    const page = screen.getByRole('article', { name: archived.title });
    expect(within(page).queryByRole('button', { name: 'Modifier', exact: true })).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Rouvrir' })).toBeNull();
  });

  it('MAIR-1421 F36: a closed project lists its completed tasks from the start, read-only', async () => {
    const archived = fixtures.projectTask({ id: 'task-8', title: 'Devis signé', status: 'done', completed: true });
    vi.mocked(getArchivedTasks).mockReset().mockResolvedValue(fixtures.archivedTasks([archived]));
    const project = { ...fixtures.projectListItem({ status: 'done' }), tasks: { total: 1, completed: 1, active: 0, archived: 1 } };
    render(<ProjectPage {...props({ project, tasks: [] })} />);
    expect(screen.getByRole('button', { name: 'Tâches terminées (1)' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Projet clôturé : ces tâches se consultent en lecture seule.')).toBeTruthy();
    const list = await screen.findByRole('list', { name: 'Liste des tâches terminées' });
    expect(within(list).getByRole('button', { name: archived.title })).toBeTruthy();
  });
  it('MAIR-1404 F34: the « Terminé » filter opens and lists the completed tasks, the other filters apply to them, another status leaves them out', async () => {
    const user = userEvent.setup();
    const devis = fixtures.projectTask({ id: 'task-8', title: 'Devis signé', status: 'done', completed: true, priority: 'high' });
    const bilan = fixtures.projectTask({ id: 'task-9', title: 'Bilan final', status: 'done', completed: true, priority: 'low' });
    vi.mocked(getArchivedTasks).mockReset().mockResolvedValue(fixtures.archivedTasks([devis, bilan]));
    render(<ProjectPage {...props()} />);
    expect(getArchivedTasks).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'done');
    const list = await screen.findByRole('list', { name: 'Liste des tâches terminées' });
    expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual(['Devis signé', 'Bilan final']);

    await user.selectOptions(screen.getByRole('combobox', { name: /Priorité/ }), 'high');
    expect(within(screen.getByRole('list', { name: 'Liste des tâches terminées' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['Devis signé']);
    await user.type(screen.getByRole('searchbox'), 'introuvable');
    expect(screen.getByText('Aucune tâche terminée ne correspond aux filtres.')).toBeTruthy();

    await user.clear(screen.getByRole('searchbox'));
    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'todo');
    expect(screen.queryByRole('button', { name: 'Tâches terminées (2)' })).toBeNull();
  });

  it('MAIR-1501 F34: the « Terminé » filter lists the completed task without the « Aucune tâche ne correspond » message; the message stays when nothing matches', async () => {
    const user = userEvent.setup();
    const devis = fixtures.projectTask({ id: 'task-8', title: 'Devis signé', status: 'done', completed: true });
    vi.mocked(getArchivedTasks).mockReset().mockResolvedValue(fixtures.archivedTasks([devis]));
    render(<ProjectPage {...props({ project: { ...fixtures.projectListItem(), tasks: { total: 3, completed: 1, active: 2, archived: 1 } } })} />);

    await user.selectOptions(screen.getByRole('combobox', { name: /Statut/ }), 'done');
    // While the completed tasks are read, and once they are listed, the board's empty state does not contradict them.
    expect(screen.queryByText('Aucune tâche ne correspond aux filtres')).toBeNull();
    const list = await screen.findByRole('list', { name: 'Liste des tâches terminées' });
    expect(within(list).getByRole('button', { name: 'Devis signé' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tâches terminées (1)' })).toBeTruthy();
    expect(screen.queryByText('Aucune tâche ne correspond aux filtres')).toBeNull();

    // No task, completed or not, matches: the message is back.
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher une tâche' }), 'introuvable');
    expect(screen.getByText('Aucune tâche ne correspond aux filtres')).toBeTruthy();
  });
});
