import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import fixtures from '@tests/support/bff-fixtures.cjs';
import { ProjectCard } from './ProjectCard';

describe('ProjectCard', () => {
  it('opens the project from its title in both variants', async () => {
    const item = fixtures.projectListItem(); const onOpen = vi.fn();
    const { rerender } = render(<ProjectCard project={item} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole('button', { name: `Ouvrir la fiche du projet ${item.title}` }));
    rerender(<ProjectCard variant="grid" project={item} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole('button', { name: `Ouvrir la fiche du projet ${item.title}` }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe('ProjectCard V2 (MAIR-829)', () => {
  const card = (overrides = {}, variant = 'kanban') => render(<ProjectCard variant={variant} project={fixtures.projectListItem(overrides)} onOpen={vi.fn()} />);

  it('shows the key, labels, priority, due date, progress, team and « x/y tâches » (MAIR-1379), without task composer', () => {
    const { container } = card({ id: 'project-14', labels: ['Urbanisme', 'Concertation'], dueDate: '2099-03-30', progress: 40, tasks: { total: 6, completed: 2, active: 4, archived: 0 } });
    expect(screen.getByText('PRJ-14')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Étiquettes du projet' }).textContent).toContain('Concertation');
    // MAIR-1254: the artifact's long due date.
    expect(screen.getByText('30 mars 2099')).toBeTruthy();
    expect(screen.queryByText('30/03/2099')).toBeNull();
    expect(screen.getByText('2/6 tâches')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Progression' }).getAttribute('aria-valuenow')).toBe('40');
    expect(container.textContent).not.toMatch(/Ajouter une tâche|En retard/);
  });

  it('flags « En retard » a past due date unless the project is done', () => {
    card({ dueDate: '2020-01-01', status: 'in-progress' });
    expect(screen.getByText('En retard')).toBeTruthy();
    cleanup();
    card({ dueDate: '2020-01-01', status: 'done' });
    expect(screen.queryByText('En retard')).toBeNull();
  });

  it('shows the status pill in the grid only', () => {
    const { container, unmount } = card({ status: 'review' }, 'grid');
    expect(container.textContent).toContain('En revue');
    unmount();
    expect(card({ status: 'review' }).container.textContent).not.toContain('En revue');
  });

  // MAIR-1254 (design-match, artifact card): a two-digit key, and the due date pushed to the right of the priority
  // and « En retard » group.
  it('MAIR-1254 shows PRJ-09 and the due date on the right of priority and « En retard »', () => {
    const { container } = card({ id: 'project-9', dueDate: '2020-01-15', status: 'review' });
    expect(screen.getByText('PRJ-09')).toBeTruthy();
    const meta = container.querySelector('[data-project-card-meta]');
    expect(meta.className).toContain('justify-between');
    const [left, right] = meta.children;
    expect(left.textContent).toMatch(/En retard/);
    expect(right.textContent).toContain('15 janv. 2020');
    expect(right.textContent).not.toMatch(/En retard/);
  });
});

describe('ProjectCard (MAIR-1379, artifact)', () => {
  it('puts the grid status on the key row, and the priority pill has its dot', () => {
    const { container } = render(<ProjectCard variant="grid" project={fixtures.projectListItem({ id: 'project-9', status: 'review' })} onOpen={vi.fn()} />);
    const top = container.querySelector('[data-project-card-top]');
    expect(top.textContent).toContain('PRJ-09');
    expect(top.textContent).toContain('En revue');
    expect(container.querySelector('[data-priority]').children.length).toBeGreaterThan(0);
  });
});

// MAIR-1423: the server's day is not the browser's (another clock, a test runner with a fixed date). « En retard » read
// from the server's day made React discard the server HTML (hydration error #418) and re-render the board, so a click on
// a card's « … » menu made meanwhile was lost (RGAA states delete-confirmation / project-duplicated of the prod gate).
describe('ProjectCard hydration (MAIR-1423)', () => {
  const hydrateOn = async (serverDay, browserDay, overrides) => {
    const { renderToString } = await import('react-dom/server');
    const { hydrateRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const element = <ProjectCard project={fixtures.projectListItem({ dueDate: '2026-06-30', status: 'in-progress', ...overrides })} onOpen={vi.fn()} />;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(`${serverDay}T10:00:00Z`));
      const container = document.createElement('div');
      container.innerHTML = renderToString(element);
      document.body.appendChild(container);
      const serverHtml = container.innerHTML;
      vi.setSystemTime(new Date(`${browserDay}T10:00:00Z`));
      const recoverable = vi.fn();
      let root;
      await act(async () => { root = hydrateRoot(container, element, { onRecoverableError: recoverable }); });
      const result = { serverHtml, recoverable, text: container.textContent };
      await act(async () => root.unmount());
      container.remove();
      return result;
    } finally {
      vi.useRealTimers();
    }
  };

  it('MAIR-1423 a server already past the due date hydrates without error, and the browser day decides the pill', async () => {
    const { serverHtml, recoverable, text } = await hydrateOn('2026-12-15', '2026-01-15');
    expect(serverHtml).not.toMatch(/En retard/);
    expect(recoverable).not.toHaveBeenCalled();
    expect(text).not.toMatch(/En retard/);
  });

  it('MAIR-1423 a browser past the due date shows « En retard » once hydrated, still without hydration error', async () => {
    const { serverHtml, recoverable, text } = await hydrateOn('2026-01-15', '2026-12-15');
    expect(serverHtml).not.toMatch(/En retard/);
    expect(recoverable).not.toHaveBeenCalled();
    expect(text).toMatch(/En retard/);
  });
});
