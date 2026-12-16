import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConsoleMetrics } from './ConsoleMetrics';
import { consoleMetrics } from '../ConsoleTabs';

describe('ConsoleMetrics', () => {
  it('MAIR-885 shows three counters, « — » before a read, and opens a tab', async () => {
    const onOpen = vi.fn();
    render(<ConsoleMetrics metrics={consoleMetrics({ users: 12, roles: 3 })} locked={false} onOpen={onOpen} />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByText('12')).toBeTruthy(); expect(screen.getAllByText('—')).toHaveLength(1);
    expect(screen.getByText('Modèles d’accès')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Rôles/ })); expect(onOpen).toHaveBeenCalledWith('roles');
  });

  it('MAIR-1215 names each counter by its visible text alone, without an aria-label axe could not match (RGAA 11.9)', () => {
    render(<ConsoleMetrics metrics={consoleMetrics({ users: 31, activeUsers: 28, roles: 5, groups: 2 })} locked={false} onOpen={vi.fn()} />);
    for (const button of screen.getAllByRole('button')) expect(button.hasAttribute('aria-label')).toBe(false);
    expect(screen.getByRole('button', { name: /^Utilisateurs\s*31\s*28 actifs$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Rôles\s*5\s*Modèles d’accès$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Groupes\s*2\s*Équipes de la mairie$/ })).toBeTruthy();
  });

  it('MAIR-1383 no counter stands out for the current tab, and the figures are the large ones', () => {
    render(<ConsoleMetrics metrics={consoleMetrics({ users: 31, activeUsers: 28, roles: 5, groups: 2 })} locked={false} onOpen={vi.fn()} />);
    for (const button of screen.getAllByRole('button')) {
      expect(button.hasAttribute('aria-pressed')).toBe(false);
      expect(button.hasAttribute('data-active')).toBe(false);
      expect(button.getAttribute('data-size')).toBe('l');
    }
  });

  it('MAIR-1215 keeps the counters in place but inert while the console is locked', async () => {
    const onOpen = vi.fn();
    render(<ConsoleMetrics metrics={consoleMetrics({ users: 31, roles: 5, groups: 2 })} locked onOpen={onOpen} />);
    const roles = screen.getByRole('button', { name: /^Rôles/ });
    expect(roles.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(roles);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('MAIR-1259 captions the users counter « ↗ N actifs » (« — actifs » before the read), labels in plain case', () => {
    const { rerender, container } = render(<ConsoleMetrics metrics={consoleMetrics({ users: 31, roles: 5, groups: 2 })} locked={false} onOpen={vi.fn()} />);
    expect(screen.getByText('— actifs')).toBeTruthy();
    rerender(<ConsoleMetrics metrics={consoleMetrics({ users: 31, activeUsers: 28, roles: 5, groups: 2 })} locked={false} onOpen={vi.fn()} />);
    const users = screen.getByRole('button', { name: /^Utilisateurs/ });
    expect(users.textContent).toContain('28 actifs');
    expect(users.getAttribute('data-trend')).toBe('up');
    expect(screen.getByRole('button', { name: /^Rôles/ }).getAttribute('data-trend')).toBe('none');
    // MAIR-1260 lib labelCase="normal": the label is body text, never the uppercase Overline.
    expect(container.querySelectorAll('[data-preset="Overline"]')).toHaveLength(0);
    for (const label of ['Utilisateurs', 'Rôles', 'Groupes']) expect(screen.getByText(label).textContent).toBe(label);
  });
});
