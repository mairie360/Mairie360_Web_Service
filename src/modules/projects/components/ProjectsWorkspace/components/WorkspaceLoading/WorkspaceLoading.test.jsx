import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WorkspaceLoading } from './WorkspaceLoading';

describe('WorkspaceLoading', () => {
  it('announces the page read', () => {
    render(<WorkspaceLoading />);
    expect(screen.getByRole('status').textContent).toContain('Chargement du tableau des projets...');
  });

  it('MAIR-1379 keeps the header, the disabled filter bar and five columns of skeleton cards, like the artifact', () => {
    const { container } = render(<WorkspaceLoading />);
    expect(screen.getByRole('heading', { level: 1, name: 'Projets' })).toBeTruthy();
    expect(screen.getByText('Pilotez les projets de votre mairie')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Paramètres' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Nouveau projet' })).toBeNull();
    expect(screen.getByRole('searchbox', { name: 'Rechercher un projet' }).disabled).toBe(true);
    for (const name of ['Tous les statuts', 'Toutes les priorités', 'Échéance']) expect(screen.getByRole('combobox', { name }).disabled).toBe(true);
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent.trim())).toEqual(['Kanban', 'Tableau', 'Grille']);
    expect(container.querySelector('[data-projects-loading-columns]').children.length).toBe(5);
    // The status is read by assistive technology only: the artifact shows no loading text.
    expect(screen.getByRole('status').className).toContain('sr-only');
  });
});
