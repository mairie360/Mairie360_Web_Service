import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { CalendarModals } from './CalendarModals';

const calendar = { createModalOpen: false, selectedEvent: null, people: [], categories: [], createInitialValues: undefined, saving: false, mutationError: null, setCreateModalOpen: vi.fn(), handleCreateEvent: vi.fn(), setSelectedEvent: vi.fn(), handleSaveEvent: vi.fn(), handleDeleteEvent: vi.fn(), handleValidateEvent: vi.fn() } as never;

describe('CalendarModals', () => {
  it('renders no dialog while nothing is open', () => {
    const { container } = render(<CalendarModals calendar={calendar} />);
    expect(container).toBeEmptyDOMElement();
  });

  const state = (overrides: Record<string, unknown> = {}) => ({
    createModalOpen: false, selectedEvent: null, people: [], categories: [], createInitialValues: undefined, saving: false, mutationError: null,
    setCreateModalOpen: vi.fn(), handleCreateEvent: vi.fn(), setSelectedEvent: vi.fn(), handleSaveEvent: vi.fn(async () => true), handleDeleteEvent: vi.fn(),
    handleValidateEvent: vi.fn(async () => undefined), handleRespond: vi.fn(async () => undefined), ...overrides,
  });
  const event = { id: 5, title: 'Conseil municipal', date: '2026-10-21', startTime: '18:00', endTime: '20:00', location: 'Salle du conseil', category: 'meeting', approvalStatus: 'pending' as const, assigneeIds: [], canEdit: true, canDelete: true, canValidate: true };
  const button = (name: string) => screen.getByRole('button', { name });

  it('opens the creation dialog from the page state and closes it through « Annuler »', () => {
    const calendar = state({ createModalOpen: true });
    render(<CalendarModals calendar={calendar as never} />);
    expect(screen.getByRole('heading', { name: 'Nouvel événement' })).toBeInTheDocument();
    fireEvent.click(button('Annuler'));
    expect(calendar.setCreateModalOpen).toHaveBeenCalledWith(false);
  });

  it('opens the details of the selected event and clears the selection through « Fermer »', () => {
    const calendar = state({ selectedEvent: event });
    render(<CalendarModals calendar={calendar as never} />);
    expect(screen.getByRole('dialog', { name: 'Conseil municipal' })).toBeInTheDocument();
    fireEvent.click(button('Fermer'));
    expect(calendar.setSelectedEvent).toHaveBeenCalledWith(null);
  });

  it('sends the validation of the selected event to the page, approved or rejected', () => {
    const calendar = state({ selectedEvent: event });
    render(<CalendarModals calendar={calendar as never} />);
    fireEvent.click(button('Valider'));
    expect(calendar.handleValidateEvent).toHaveBeenLastCalledWith(expect.objectContaining({ id: 5 }), 'approved');
    fireEvent.click(button('Refuser'));
    expect(calendar.handleValidateEvent).toHaveBeenLastCalledWith(expect.objectContaining({ id: 5 }), 'rejected');
  });

  it('offers neither edit, deletion nor validation of an event the agent may only read', () => {
    render(<CalendarModals calendar={state({ selectedEvent: { ...event, canEdit: false, canDelete: false, canValidate: false } }) as never} />);
    for (const name of ['Modifier', 'Supprimer', 'Valider', 'Refuser']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('locks edit, deletion and validation while a write is running', () => {
    render(<CalendarModals calendar={state({ selectedEvent: event, saving: true }) as never} />);
    for (const name of ['Modifier', 'Supprimer', 'Valider', 'Refuser']) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});
