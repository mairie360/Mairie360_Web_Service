import { it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { EventParticipation } from './EventParticipation';

const meeting = { id: 7, title: 'Conseil', date: '2026-10-15', category: 'meeting', canRespond: true, myParticipation: 'pending' as const };

it('MAIR-1122 / MAIR-1380: an invited user answers a meeting from « Ma participation »', async () => {
  const user = userEvent.setup(); const onRespond = vi.fn();
  const { container } = render(<EventParticipation event={meeting} onRespond={onRespond} />);
  const block = screen.getByRole('region', { name: 'Ma participation' });
  expect(block).toHaveTextContent('En attente de ma réponse');
  await user.click(screen.getByRole('button', { name: 'Je participe' }));
  expect(onRespond).toHaveBeenCalledWith(meeting, 'accepted');
  screen.getByRole('button', { name: 'Je décline' }).focus(); await user.keyboard('{Enter}');
  expect(onRespond).toHaveBeenLastCalledWith(meeting, 'declined');
  expect((await axe(container)).violations).toEqual([]);
});

it('MAIR-1380: the answer is a pill and only the buttons that change it are offered', () => {
  const { rerender } = render(<EventParticipation event={{ ...meeting, myParticipation: 'declined' }} onRespond={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('Déclinée');
  expect(screen.queryByRole('button', { name: 'Je décline' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Je participe' })).toBeEnabled();
  rerender(<EventParticipation event={{ ...meeting, myParticipation: 'accepted' }} onRespond={vi.fn()} busy />);
  expect(screen.getByRole('status')).toHaveTextContent('Je participe');
  expect(screen.queryByRole('button', { name: 'Je participe' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Je décline' })).toBeDisabled();
});

it('MAIR-1380: the button just used disappears with its answer and the focus moves to the one left', async () => {
  const user = userEvent.setup(); const onRespond = vi.fn();
  const { rerender } = render(<EventParticipation event={meeting} onRespond={onRespond} />);
  await user.click(screen.getByRole('button', { name: 'Je décline' }));
  rerender(<EventParticipation event={{ ...meeting, myParticipation: 'declined' }} onRespond={onRespond} />);
  expect(screen.getByRole('button', { name: 'Je participe' })).toHaveFocus();
});

it('MAIR-1122: no block for another category nor for a user who cannot answer', () => {
  const { container, rerender } = render(<EventParticipation event={{ ...meeting, category: 'ceremony' }} onRespond={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<EventParticipation event={{ ...meeting, canRespond: false }} onRespond={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

it('MAIR-1222 the answer status exists before its text, so the text is announced (RGAA 7.5)', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  // First render (server or first client pass): the status is there, still empty.
  expect(renderToStaticMarkup(<EventParticipation event={meeting} onRespond={vi.fn()} />)).toMatch(/<p[^>]*role="status"[^>]*><\/p>/);
  render(<EventParticipation event={meeting} onRespond={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('En attente de ma réponse');
});
