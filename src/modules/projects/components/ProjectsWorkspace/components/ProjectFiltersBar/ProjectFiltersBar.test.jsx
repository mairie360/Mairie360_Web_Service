import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { priorityOptions, statusOptions } from '@tests/component/units/project-fixtures';
import { ProjectFiltersBar } from './ProjectFiltersBar';

function renderBar(overrides = {}) {
  const handlers = { onSearchChange: vi.fn(), onStatusChange: vi.fn(), onPriorityChange: vi.fn(), onDueRangeChange: vi.fn(), onViewModeChange: vi.fn(), onResetFilters: vi.fn() };
  const view = render(<ProjectFiltersBar search="" status="all" priority="all" dueRange="" statusOptions={[{ label: 'Tous les statuts', value: 'all' }, ...statusOptions]}
    priorityOptions={[{ label: 'Toutes les priorités', value: 'all' }, ...priorityOptions]} viewMode="kanban"
    views={[{ value: 'kanban', label: 'Kanban' }, { value: 'grid', label: 'Grille' }, { value: 'table', label: 'Tableau' }]} {...handlers} {...overrides} />);
  return { ...handlers, view };
}

/** Opens a filter by its button and picks a choice of its menu. */
async function choose(filter, choice) {
  await userEvent.click(screen.getByRole('button', { name: filter }));
  await userEvent.click(screen.getByRole('menuitemradio', { name: choice }));
}

describe('ProjectFiltersBar', () => {
  it('reports search, due range, filters and the view through the lib controls (MAIR-828)', async () => {
    const handlers = renderBar();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un projet' }), { target: { value: 'école' } });
    await choose('Échéance', 'En retard');
    await choose('Tous les statuts', statusOptions[0].label);
    await userEvent.click(screen.getByRole('radio', { name: /Tableau/ }));
    expect(handlers.onSearchChange).toHaveBeenCalledWith('école');
    expect(handlers.onDueRangeChange).toHaveBeenCalledWith('overdue');
    expect(handlers.onStatusChange).toHaveBeenCalledWith(statusOptions[0].value);
    expect(handlers.onViewModeChange).toHaveBeenCalledWith('table');
  });

  it('maps the lib "no filter" choice back to the BFF `all` option', async () => {
    const handlers = renderBar({ priority: priorityOptions[0].value });
    await choose(`Toutes les priorités : ${priorityOptions[0].label}`, 'Toutes les priorités');
    expect(handlers.onPriorityChange).toHaveBeenCalledWith('all');
  });

  it('MAIR-1254 shows the artifact filters without labels above them', async () => {
    const { view } = renderBar();
    expect(screen.getByRole('searchbox', { name: 'Rechercher un projet' }).getAttribute('placeholder')).toBe('Rechercher un projet, une étiquette…');
    const text = view.container.textContent;
    for (const trigger of ['Tous les statuts', 'Toutes les priorités', 'Échéance']) expect(text).toContain(trigger);
    expect(text).not.toMatch(/Statut(?!s)|Priorité(?!s)|Échéance avant/);
    // The due-date filter is a menu of ranges, never a native date input.
    expect(view.container.querySelector('input[type="date"]')).toBeNull();
    // MAIR-1479: a menu of the page, the same on every browser, not the browser's own list.
    expect(view.container.querySelector('select')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Échéance' }));
    expect(screen.getAllByRole('menuitemradio').map((option) => option.textContent))
      .toEqual(['Toutes les échéances', 'En retard', 'Ce mois-ci', 'Plus tard']);
  });

  it('MAIR-1254 orders the views Kanban, Tableau, Grille', () => {
    renderBar();
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent.trim())).toEqual(['Kanban', 'Tableau', 'Grille']);
  });

  it('MAIR-1254 shows « Effacer » only while a filter is set', async () => {
    renderBar();
    expect(screen.queryByRole('button', { name: 'Effacer' })).toBeNull();
    const handlers = renderBar({ filtersActive: true, dueRange: 'later' });
    await userEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(handlers.onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1254 shows bounds that match no range as the selected « Échéance » option, without reporting it', async () => {
    const handlers = renderBar({ dueCustomLabel: 'Jusqu’au 31/12/2026' });
    const due = 'Échéance : Jusqu’au 31/12/2026';
    await choose(due, 'Jusqu’au 31/12/2026');
    expect(handlers.onDueRangeChange).not.toHaveBeenCalled();
    await choose(due, 'Plus tard');
    expect(handlers.onDueRangeChange).toHaveBeenCalledWith('later');
  });

  it('MAIR-1254 has no custom « Échéance » option without custom bounds', async () => {
    renderBar({ dueRange: 'overdue' });
    await userEvent.click(screen.getByRole('button', { name: 'Échéance : En retard' }));
    expect(screen.queryByRole('menuitemradio', { name: /^Jusqu’au|^Du |^À partir du/ })).toBeNull();
  });

  it('MAIR-1379 draws no rule and uses the artifact view icons', () => {
    const { view } = renderBar();
    expect(screen.getByRole('region', { name: 'Filtres des projets' }).className).not.toContain('border');
    // MAIR-1479: every filter draws its funnel and its chevron, as in the artifact.
    for (const name of ['Tous les statuts', 'Toutes les priorités', 'Échéance']) expect(screen.getByRole('button', { name }).querySelectorAll('svg').length).toBe(2);
    const viewIcons = screen.getAllByRole('radio').map((radio) => radio.querySelector('svg')?.getAttribute('class') ?? '');
    expect(viewIcons[0]).toMatch(/lucide-kanban/);
    expect(viewIcons[1]).toMatch(/lucide-table-?2/);
    expect(viewIcons[2]).toMatch(/lucide-layout-grid/);
    expect(view.container.querySelector('[disabled]')).toBeNull();
  });

  it('MAIR-1379 disables every control of the loading state', () => {
    renderBar({ disabled: true });
    expect(screen.getByRole('searchbox', { name: 'Rechercher un projet' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Échéance' }).disabled).toBe(true);
    for (const radio of screen.getAllByRole('radio')) expect(radio.disabled).toBe(true);
  });
});
