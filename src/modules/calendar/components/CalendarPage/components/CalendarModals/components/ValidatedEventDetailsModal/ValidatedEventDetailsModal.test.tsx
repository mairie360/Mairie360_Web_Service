import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
const event = { id: 5, title: 'Conseil municipal', date: '2026-10-21', startTime: '18:00', endTime: '20:00', location: 'Salle du conseil', category: 'meeting', approvalStatus: 'pending' as const, assigneeIds: ['alice'] };

import { ValidatedEventDetailsModal } from './ValidatedEventDetailsModal';

describe('ValidatedEventDetailsModal', () => {
  it('MAIR-929: stays closed without an event, then shows the event titled by it, the page error going to the toasts', () => {
    const props = { people: [], categories: [], closeLabel: 'Fermer', editLabel: 'Modifier', deleteLabel: 'Supprimer', cancelLabel: 'Annuler', saveLabel: 'Enregistrer', onClose: vi.fn() } as unknown as Omit<React.ComponentProps<typeof ValidatedEventDetailsModal>, 'isOpen' | 'event' | 'error'>;
    const { container, rerender } = render(<ValidatedEventDetailsModal isOpen={false} event={null as never} {...props} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ValidatedEventDetailsModal isOpen event={event as never} error="Refusé" {...props} />);
    expect(screen.getByRole('dialog', { name: 'Conseil municipal' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull(); expect(screen.queryByText('Refusé')).toBeNull();
    rerender(<ValidatedEventDetailsModal isOpen event={event as never} saving {...props} />);
    expect(screen.queryByText('Enregistrement en cours…')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Conseil municipal' }).closest('fieldset')).toHaveAttribute('aria-busy', 'true');
  });

  const labels = { people: [], categories: [], closeLabel: 'Fermer', editLabel: 'Modifier', deleteLabel: 'Supprimer', cancelLabel: 'Annuler', saveLabel: 'Enregistrer' };
  const editable = { ...event, canEdit: true, canDelete: true, canValidate: true };
  const button = (name: string) => screen.getByRole('button', { name });
  const open = (overrides: Record<string, unknown> = {}) => {
    const handlers = { onClose: vi.fn(), onSave: vi.fn(async () => true), onDelete: vi.fn(), onApprove: vi.fn(), onReject: vi.fn(), onRespond: vi.fn() };
    const props = { ...labels, ...handlers, canEdit: true, canDelete: true, canValidate: true, ...overrides } as never as React.ComponentProps<typeof ValidatedEventDetailsModal>;
    const view = render(<ValidatedEventDetailsModal {...props} isOpen event={editable as never} />);
    return { ...view, props, handlers: { ...handlers, ...overrides } as typeof handlers };
  };

  it('closes through « Fermer », but not while a write is running', () => {
    const { handlers, rerender, props } = open();
    fireEvent.click(button('Fermer'));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    rerender(<ValidatedEventDetailsModal {...props} isOpen event={editable as never} saving />);
    fireEvent.click(button('Fermer'));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });

  it('offers the validation of a pending event to who may validate it', () => {
    const { handlers } = open();
    fireEvent.click(button('Valider'));
    expect(handlers.onApprove).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Refuser'));
    expect(handlers.onReject).toHaveBeenCalledTimes(1);
  });

  it('offers no edit when the page gives no save handler', () => {
    open({ onSave: undefined, canEdit: false });
    expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull();
  });

  it('saves an edit once and comes back to the details when the BFF confirms it', async () => {
    const { handlers } = open();
    fireEvent.click(button('Modifier'));
    expect(screen.getByRole('heading', { name: 'Modifier l’événement' })).toBeInTheDocument();
    await act(async () => { fireEvent.click(button('Enregistrer')); });
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
    const [saved] = handlers.onSave.mock.calls[0] as unknown as [{ id: number; title: string; endDate?: unknown }];
    expect(saved.id).toBe(5);
    expect(saved.title).toBe('Conseil municipal');
    // Confirmed: the submitted draft is dropped and the details are shown again.
    expect(screen.getByRole('dialog', { name: 'Conseil municipal' })).toBeInTheDocument();
    expect(button('Modifier')).toBeInTheDocument();
  });

  it('keeps the submitted draft in the form when the BFF refuses the edit, and lets the agent retry or give up', async () => {
    const onSave = vi.fn(async () => false);
    open({ onSave });
    fireEvent.click(button('Modifier'));
    await act(async () => { fireEvent.click(button('Enregistrer')); });
    expect(onSave).toHaveBeenCalledTimes(1);
    // Refused: the form stays, filled with what was submitted.
    expect(screen.getByRole('heading', { name: 'Modifier l’événement' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Titre/)).toHaveValue('Conseil municipal');
    await act(async () => { fireEvent.click(button('Enregistrer')); });
    expect(onSave).toHaveBeenCalledTimes(2);
    fireEvent.click(button('Annuler'));
    expect(screen.getByRole('dialog', { name: 'Conseil municipal' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Modifier l’événement' })).toBeNull();
  });

  it('does not submit a second write while the first one is running', async () => {
    const onSave = vi.fn(async () => false);
    const { rerender, props } = open({ onSave });
    fireEvent.click(button('Modifier'));
    await act(async () => { fireEvent.click(button('Enregistrer')); });
    rerender(<ValidatedEventDetailsModal {...props} isOpen event={editable as never} saving />);
    expect(screen.getByRole('heading', { name: 'Modifier l’événement' }).closest('fieldset')).toBeDisabled();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('starts a new session, without the previous draft, when another event is opened', async () => {
    const onSave = vi.fn(async () => false);
    const { rerender, props } = open({ onSave });
    fireEvent.click(button('Modifier'));
    await act(async () => { fireEvent.click(button('Enregistrer')); });
    rerender(<ValidatedEventDetailsModal {...props} isOpen event={{ ...editable, id: 6, title: 'Vœux du maire' } as never} />);
    expect(screen.getByRole('dialog', { name: 'Vœux du maire' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Modifier l’événement' })).toBeNull();
  });
});
