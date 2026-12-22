import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import type { MyTask } from '@/modules/projects/lib/bffProjectClient';
import { MyTasksTable } from './MyTasksTable';

const task = (overrides: Partial<MyTask> = {}): MyTask => ({
  id: 'task-87', title: 'Consulter les riverains', status: 'in-progress', statusLabel: 'En cours', priority: 'high', priorityLabel: 'Haute',
  dueDate: '2000-10-15', projectId: 'project-12', projectName: 'Place du marché', assignedToMe: true, ...overrides,
});

describe('MyTasksTable', () => {
  it('MAIR-1506 F19 shows each task with its project, status, priority and due date, linked to the task in its project', () => {
    render(<MyTasksTable loading={false} tasks={[task(), task({ id: 'task-3', title: 'Commander les plants', status: 'todo', statusName: 'À planifier', priority: 'low', dueDate: '', projectId: 'project-7', projectName: 'Parc' })]} />);
    const [, late, undated] = screen.getAllByRole('row');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Tâche', 'Projet', 'État', 'Priorité', 'Échéance']);
    for (const text of ['Place du marché', 'En cours', 'Haute', 'En retard']) expect(within(late).getByText(text)).toBeTruthy();
    expect(late.textContent).toMatch(/15 oct\.? 2000/);
    expect(within(late).getByRole('link', { name: 'Consulter les riverains' }).getAttribute('href')).toBe('/projets?project=project-12&task=task-87');
    // The project's own status name, and no invented deadline.
    for (const text of ['Parc', 'À planifier', 'Basse', 'Sans échéance']) expect(within(undated).getByText(text)).toBeTruthy();
    expect(within(undated).queryByText('En retard')).toBeNull();
    // Every task is the agent's: nothing to tell apart.
    expect(screen.queryByText('Assignée à vous')).toBeNull();
  });

  it('MAIR-1506 F19 marks the tasks of a manager among those of others', () => {
    render(<MyTasksTable loading={false} tasks={[task(), task({ id: 'task-3', title: 'Commander les plants', assignedToMe: false })]} />);
    expect(screen.getAllByText('Assignée à vous')).toHaveLength(1);
    expect(within(screen.getByRole('row', { name: /Consulter les riverains/ })).getByText('Assignée à vous')).toBeTruthy();
  });

  it('keeps the rows while another page is read, skeletons before the first one', () => {
    const { rerender } = render(<MyTasksTable loading tasks={[]} />);
    expect(screen.queryByRole('link')).toBeNull();
    rerender(<MyTasksTable loading tasks={[task()]} />);
    expect(screen.getByRole('link', { name: 'Consulter les riverains' })).toBeTruthy();
  });
});
