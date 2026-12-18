import { it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MessagingComposer } from './MessagingComposer';
import { axe } from 'jest-axe';
it('retains a refused draft and clears it only after an accepted explicit send', async () => {
  const user = userEvent.setup(); const onSendMessage = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true); const { container } = render(<MessagingComposer onSendMessage={onSendMessage} />); const input = screen.getByPlaceholderText(/^Écrire un message/); await user.type(input, 'Bonjour'); await user.click(screen.getByRole('button', { name: 'Envoyer' })); await waitFor(() => expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled()); expect(input).toHaveValue('Bonjour'); await user.click(screen.getByRole('button', { name: 'Envoyer' })); await waitFor(() => expect(input).toHaveValue('')); expect(onSendMessage.mock.calls.map(call => call[0])).toEqual(['Bonjour', 'Bonjour']); expect((await axe(container)).violations).toEqual([]);
});

it('MAIR-1421 closes the `#` suggestions once a reference is chosen, so that Entrée sends the message', async () => {
  const user = userEvent.setup();
  const onSendMessage = vi.fn().mockResolvedValue(true);
  const reference = { id: 'project-12', kind: 'project' as const, title: 'Conseil municipal' };
  const links = vi.fn(async () => [reference]);
  render(<MessagingComposer onSendMessage={onSendMessage} suggestionSources={{ links }} />);
  const input = screen.getByPlaceholderText(/^Écrire un message/);
  await user.type(input, 'Voir #con');
  await screen.findByRole('option', { name: /Conseil municipal/ });
  await user.keyboard('{Enter}');
  await waitFor(() => expect(input).toHaveValue('Voir #Conseil municipal '));
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(input).not.toHaveAttribute('aria-controls');
  await user.keyboard('{Enter}');
  await waitFor(() => expect(onSendMessage).toHaveBeenCalledTimes(1));
  expect(onSendMessage.mock.calls[0][0]).toBe('Voir #Conseil municipal');
  expect(onSendMessage.mock.calls[0][3]).toEqual([expect.objectContaining({ id: 'project-12' })]);
});

it('MAIR-1479 writes on several lines: Maj + Entrée starts a line, Entrée sends the whole text', async () => {
  const user = userEvent.setup();
  const onSendMessage = vi.fn().mockResolvedValue(true);
  render(<MessagingComposer onSendMessage={onSendMessage} />);
  const input = screen.getByRole('textbox', { name: 'Écrire un message' });
  await user.type(input, 'Bonjour,{Shift>}{Enter}{/Shift}le devis est prêt.');
  expect(input).toHaveValue('Bonjour,\nle devis est prêt.');
  expect(onSendMessage).not.toHaveBeenCalled();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(onSendMessage).toHaveBeenCalledTimes(1));
  expect(onSendMessage.mock.calls[0][0]).toBe('Bonjour,\nle devis est prêt.');
});
