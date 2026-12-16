import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MessagesReceptionDelayed } from './MessagesReceptionDelayed';

describe('MessagesReceptionDelayed', () => {
  it.each(['connected', 'polling', 'connecting'] as const)('MAIR-1161 shows nothing while the reception is %s', (state) => {
    const { container } = render(<MessagesReceptionDelayed state={state} onRetry={() => {}} />);
    expect(container.textContent).toBe('');
    expect(screen.queryByText(/Réception automatique active|Actualisation automatique/)).toBeNull();
    expect(container.firstElementChild).toHaveAttribute('aria-live', 'polite');
  });

  it('MAIR-1161 / MAIR-1381 shows a warning pill and « Réessayer la réception » once the connection is lost, announced without taking the focus', async () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(<><button type="button">Ailleurs</button><MessagesReceptionDelayed state="connected" onRetry={onRetry} /></>);
    const elsewhere = screen.getByRole('button', { name: 'Ailleurs' }); elsewhere.focus();
    rerender(<><button type="button">Ailleurs</button><MessagesReceptionDelayed state="offline" onRetry={onRetry} /></>);
    // MAIR-1381 (artifact `receptionPill`): a discreet warning pill, not a banner.
    expect(container.querySelector('[data-m360-component~="Alert"]')).toBeNull();
    const pill = container.querySelector('[data-m360-component~="StatusPill"]')!;
    expect(pill).toHaveAttribute('data-tone', 'warning');
    expect(pill).toHaveTextContent('Réception automatique retardée');
    expect(pill.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Ailleurs' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer la réception' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<><button type="button">Ailleurs</button><MessagesReceptionDelayed state="connected" onRetry={onRetry} /></>);
    expect(container.querySelector('[data-m360-component~="StatusPill"]')).toBeNull();
  });
});
