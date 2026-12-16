import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { project } from '@tests/component/units/project-fixtures';
import { ProjectSummary } from './ProjectSummary';

describe('ProjectSummary', () => {
  it('lists the responsible, dates, priority, team and group of the project (MAIR-846)', () => {
    render(<ProjectSummary project={{ ...project(), group: { id: 'group-1', name: 'Voirie' } }} />);
    for (const label of ['Responsable', 'Période', 'Équipe', 'Groupe', 'Budget']) expect(screen.getByText(label)).toBeTruthy();
    // MAIR-1379 (artifact): the priority and the progress are in the header and the tiles, not repeated here.
    for (const label of ['Début', 'Priorité', 'Avancement']) expect(screen.queryByText(label)).toBeNull();
    expect(screen.getAllByText('Marie Durand').length).toBeGreaterThan(0);
    expect(screen.getByText('Voirie')).toBeTruthy();
    expect(screen.queryByText('Sans groupe')).toBeNull();
  });

  it('flags a project without group and says where to choose one (Figma 5.11)', () => {
    render(<ProjectSummary project={{ ...project(), group: null }} />);
    expect(screen.getByText('Sans groupe')).toBeTruthy();
    expect(screen.getByText('Choisissez un groupe dans « Modifier »')).toBeTruthy();
  });

  it('shows the labels of the project in « Informations » (MAIR-1135)', () => {
    const { rerender } = render(<ProjectSummary project={{ ...project(), labels: ['Énergie', 'Voirie'] }} />);
    expect(screen.getByRole('list', { name: 'Étiquettes du projet' }).textContent).toContain('Énergie');
    rerender(<ProjectSummary project={{ ...project(), labels: [] }} />);
    expect(screen.getByText('Aucune')).toBeTruthy();
  });

  it('MAIR-1379 shows the period on one line and the committed budget as a bar', () => {
    render(<ProjectSummary project={{ ...project(), createdAt: '2026-09-03T08:00:00Z', dueDate: '2026-12-15', budgetVoted: 48000000, budgetCommitted: 31200000 }} />);
    expect(screen.getByText('Période').nextElementSibling?.textContent ?? '').toMatch(/3 sept\. 2026.*15 déc\. 2026/);
    const bar = screen.getByRole('progressbar', { name: '312 k€ engagés sur 480 k€' });
    expect(bar.getAttribute('aria-valuenow')).toBe('65');
  });
});
