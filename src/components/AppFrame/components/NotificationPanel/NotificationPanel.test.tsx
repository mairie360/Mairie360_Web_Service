import { describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NotificationPanel } from '.';

const items = [
  { id: '7', title: 'Claire Martin vous a assigné la tâche « Réparer le banc »', category: 'projects' as const, read: false, href: '/projets?project=3&task=7', clickable: true, date: '2026-12-07T09:00:00Z' },
  { id: '8', title: 'Nouvelle connexion à votre compte', category: 'other' as const, read: false, date: '2026-12-07T08:00:00Z' },
];

describe('MAIR-1399 NotificationPanel', () => {
  const handlers = () => ({ onClose: vi.fn(), onOpenItem: vi.fn(), onConsume: vi.fn(), onConsumeAll: vi.fn(), onRetry: vi.fn() });

  it('lists the notifications in the lib drawer: a row opens its object, a row without link is marked read', () => {
    const on = handlers();
    render(<NotificationPanel open items={items} state="ready" {...on} />);
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /Réparer le banc/ }));
    expect(on.onConsume).toHaveBeenCalledWith(['7']);
    expect(on.onOpenItem).toHaveBeenCalledWith('/projets?project=3&task=7', items[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme lu : Nouvelle connexion à votre compte' }));
    expect(on.onConsume).toHaveBeenLastCalledWith(['8']);
    fireEvent.click(screen.getByRole('button', { name: /Tout marquer comme lu/ }));
    expect(on.onConsumeAll).toHaveBeenCalled();
  });

  it('offers to read the list again when it could not be read, and shows nothing while closed', () => {
    const on = handlers();
    const { rerender } = render(<NotificationPanel open items={[]} state="error" {...on} />);
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(on.onRetry).toHaveBeenCalled();
    rerender(<NotificationPanel open={false} items={items} state="ready" {...on} />);
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument();
  });
});
