import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PlayerChapter } from './PlayerChapter';

describe('PlayerChapter', () => {
  it('reads the chapter: main content, position, title and contents', async () => {
    const onComplete = vi.fn();
    render(<PlayerChapter index={1} count={3} busy={false} onComplete={onComplete} chapter={{
      id: 'b', title: 'Cas pratiques', duration: '10 min', description: 'Mise en situation',
      contents: [{ id: 'v', title: 'Vidéo du cas', type: 'video' }, { id: 'q', title: 'Quiz du cas', type: 'quiz' }, { id: 'p', title: 'Fiche', type: 'pdf', required: false }],
    }} />);
    expect(screen.getByText('Chapitre 2 sur 3')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Cas pratiques' })).toBeVisible();
    expect(screen.getByText('Mise en situation')).toBeVisible();
    expect(screen.getByText('PDF · Optionnel')).toBeVisible();
    // Several required contents: each one can be completed on its own.
    await userEvent.click(screen.getByRole('button', { name: 'Marquer Vidéo du cas comme terminé' }));
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ id: 'v' }));
  });

  it('says when a chapter has no content and shows a completed chapter', () => {
    render(<PlayerChapter index={0} count={1} busy={false} chapter={{ id: 'a', title: 'Vide', duration: '', completed: true }} />);
    expect(screen.getByText('Aucun contenu disponible pour ce chapitre.')).toBeVisible();
    expect(screen.getByText('Chapitre terminé')).toBeVisible();
  });

  it('MAIR-1382 plays a video from the round button, names its type and duration, and leaves a single content to the footer', async () => {
    const onDownload = vi.fn();
    render(<PlayerChapter index={2} count={5} busy={false} onDownload={onDownload} onComplete={vi.fn()} chapter={{
      id: 'c', title: 'Reconnaître un hameçonnage', duration: '25 min',
      contents: [{ id: 'v', title: 'Hameçonnage', type: 'video' }],
    }} />);
    expect(screen.getByText('Vidéo · 25 min')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Lire « Hameçonnage » dans un nouvel onglet' }));
    expect(onDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'v' }));
    expect(screen.queryByRole('button', { name: /Marquer .* comme terminé/ })).toBeNull();
  });
});
