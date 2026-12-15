import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MessagesBootstrapState } from './MessagesBootstrapState';

describe('MessagesBootstrapState', () => {
  // MAIR-1381 (artifact « loading »): a full-height card, centred, the title and its sentence, no button.
  it('MAIR-1381 shows the loading state centred in a full-height card, without a button', () => {
    const onRetry = vi.fn();
    const { container } = render(<MessagesBootstrapState loading onRetry={onRetry} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Chargement de la messagerie' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Les conversations sont en cours de chargement.');
    expect(screen.queryByRole('button')).toBeNull();
    const card = container.querySelector('[data-m360-component~="Card"]');
    expect(card).toHaveAttribute('aria-busy', 'true');
    expect(card).toHaveClass('flex-1', 'items-center', 'justify-center', 'text-center');
    expect(container.querySelector('[data-m360-component~="Spinner"]')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // MAIR-1381 (artifact « error »): « Messagerie indisponible », « …Réessayez dans un instant. », « Réessayer »; the
  // reason of the refusal is a discreet line, no red banner.
  it('MAIR-1381 shows the unavailable state, the reason in a discreet alert line, and a working « Réessayer »', async () => {
    const onRetry = vi.fn();
    const { container } = render(<MessagesBootstrapState loading={false} error="La messagerie est en maintenance" onRetry={onRetry} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Messagerie indisponible' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Les conversations n’ont pas pu être chargées. Réessayez dans un instant.');
    expect(screen.getByRole('alert')).toHaveTextContent('La messagerie est en maintenance');
    expect(container.querySelector('[data-m360-component~="ErrorAlert"]')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-m360-component~="Spinner"]')).toBeNull();
  });

  it('MAIR-847 hard-codes no colour', () => {
    const { container } = render(<MessagesBootstrapState loading={false} error="Refus" onRetry={() => {}} />);
    expect(container.innerHTML).not.toMatch(/bg-white|bg-gray-|text-white|#[0-9a-f]{3,6}/i);
  });
});
