import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@mairie360/lib-components/primitives';

import { CoursePlayer } from './CoursePlayer';

const course = (completed = false) => ({
  id: 'c', title: 'RGPD', description: '', category: 'Juridique', details: {
    title: 'RGPD', description: '', completionRating: { submitted: false },
    chapters: [
      { id: 'a', title: 'Introduction', duration: '5 min', contents: [{ id: 'a1', title: 'Vidéo', type: 'video' as const, completed: true }] },
      { id: 'b', title: 'Cas pratiques', duration: '10 min', contents: [
        { id: 'b1', title: 'Quiz', type: 'quiz' as const, completed },
        { id: 'b2', title: 'Fiche', type: 'pdf' as const, completed },
      ] },
    ],
  },
});
const renderPlayer = (props: Partial<React.ComponentProps<typeof CoursePlayer>> = {}) =>
  render(<ToastProvider regionLabel="Notifications"><CoursePlayer course={course()} onExit={vi.fn()} {...props} /></ToastProvider>);

describe('CoursePlayer', () => {
  it('opens at the first chapter to do, with the summary, the progress and the chapter actions', async () => {
    const onExit = vi.fn();
    renderPlayer({ onExit, onContentComplete: vi.fn() });
    expect(screen.getByRole('heading', { level: 1, name: 'RGPD' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Cas pratiques' })).toBeVisible();
    expect(screen.getByText('Chapitre 2 sur 2')).toBeVisible();
    // MAIR-1382: « Progression », with « 1 / 2 · n % » on its right.
    expect(screen.getByRole('progressbar', { name: 'Progression' })).toBeInTheDocument();
    expect(screen.getByText(/^1 \/ 2 · \d+ %$/)).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Sommaire' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.getByRole('heading', { name: 'Introduction' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Quitter la formation' }));
    expect(onExit).toHaveBeenCalled();
  });

  it('marks every content of the chapter done, one confirmation after the other, and stops on a refusal', async () => {
    const onContentComplete = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    renderPlayer({ onContentComplete });
    await userEvent.click(screen.getByRole('button', { name: 'Marquer le chapitre comme terminé' }));
    await waitFor(() => expect(onContentComplete).toHaveBeenCalledTimes(2));
    expect(onContentComplete.mock.calls.map(([, payload]) => payload.content.id)).toEqual(['b1', 'b2']);
    expect(onContentComplete.mock.calls[1][1].completed).toBe(true);
  });

  it('shows the end screen once every chapter is done and returns to the catalogue', async () => {
    const onExit = vi.fn(); const onRatingSubmit = vi.fn().mockResolvedValue(true);
    render(<ToastProvider regionLabel="Notifications"><CoursePlayer course={course(true)} onExit={onExit} onRatingSubmit={onRatingSubmit} onContentComplete={vi.fn()} /></ToastProvider>);
    expect(screen.getAllByText('Chapitre terminé').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(screen.getByRole('heading', { name: 'Formation terminée' })).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: '5 étoiles sur 5' }));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer la note' }));
    expect(onRatingSubmit).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }), 5);
    await userEvent.click(screen.getByRole('button', { name: 'Retour au catalogue' }));
    expect(onExit).toHaveBeenCalled();
  });

  it('downloads the attestation from the end screen (MAIR-1149)', async () => {
    const onCertificateDownload = vi.fn(async () => true);
    const done = { id: 'c', title: 'RGPD', description: '', details: { title: 'RGPD', description: '', completed: true, progress: 100,
      chapters: [{ id: 'a', title: 'Seul chapitre', duration: '', completed: true, contents: [] }] } };
    render(<ToastProvider regionLabel="Notifications"><CoursePlayer course={done} onExit={vi.fn()} onCertificateDownload={onCertificateDownload} /></ToastProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger l’attestation' }));
    expect(onCertificateDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }));
  });

  it('reports a refused opening of a stored file through a toast (MAIR-817)', async () => {
    const onContentDownload = vi.fn().mockRejectedValue(new Error('Support indisponible'));
    renderPlayer({ onContentDownload });
    await userEvent.click(screen.getAllByRole('button', { name: /^Ouvrir le support/ })[0]);
    const region = await screen.findByRole('region', { name: 'Notifications' });
    expect(within(region).getByText('Ouverture impossible')).toBeVisible();
  });

  it('accepts the confirmed completion of the service even without required contents', async () => {
    const done = { id: 'c', title: 'RGPD', description: '', details: { title: 'RGPD', description: '', completed: true, progress: 100,
      chapters: [{ id: 'a', title: 'Seul chapitre', duration: '', completed: true, contents: [] }] } };
    render(<ToastProvider regionLabel="Notifications"><CoursePlayer course={done} onExit={vi.fn()} onContentComplete={vi.fn()} /></ToastProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(screen.getByRole('heading', { name: 'Formation terminée' })).toBeVisible();
  });

  it('keeps « Terminer » off while one required content of 200 is left, though the rounded progress reads 100 %', () => {
    const contents = Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, title: `Contenu ${i}`, type: 'pdf' as const, completed: i < 199 }));
    const almost = { id: 'c', title: 'RGPD', description: '', details: { title: 'RGPD', description: '', chapters: [{ id: 'a', title: 'Seul chapitre', duration: '', contents }] } };
    render(<ToastProvider regionLabel="Notifications"><CoursePlayer course={almost} onExit={vi.fn()} onContentComplete={vi.fn()} /></ToastProvider>);
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeDisabled();
  });

  it('reports no failure for a download cancelled because the learner left the course screen', async () => {
    let reject: (reason: Error) => void = () => {};
    const onContentDownload = vi.fn(() => new Promise<boolean>((_, fail) => { reject = fail; }));
    const view = renderPlayer({ onContentDownload });
    await userEvent.click(screen.getAllByRole('button', { name: /^Ouvrir le support/ })[0]);
    view.rerender(<ToastProvider regionLabel="Notifications">{null}</ToastProvider>);
    reject(new Error('L’ouverture du support a été annulée.'));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText('Ouverture impossible')).toBeNull();
  });
  it('MAIR-1323 un-ticks a completed chapter through one of its contents, sent as not completed', async () => {
    const user = userEvent.setup();
    const onContentComplete = vi.fn().mockResolvedValue(true);
    renderPlayer({ onContentComplete });
    await user.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.getByRole('heading', { name: 'Introduction' })).toBeVisible();
    const actions = screen.getByRole('region', { name: 'Actions du chapitre' });
    expect(within(actions).getByText('Chapitre terminé')).toBeVisible();

    await user.click(within(actions).getByRole('button', { name: 'Marquer le chapitre comme non terminé' }));
    await waitFor(() => expect(onContentComplete).toHaveBeenCalledTimes(1));
    const [sentCourse, payload] = onContentComplete.mock.calls[0];
    expect(sentCourse.id).toBe('c');
    expect(payload.chapter).toMatchObject({ id: 'a', completed: false });
    expect(payload.content).toMatchObject({ id: 'a1', completed: false });
    expect(payload.completedChapters).toBe(0);
  });

  it('MAIR-1323 offers no un-ticking without a completion callback nor on a chapter still to do', async () => {
    const user = userEvent.setup();
    renderPlayer();
    await user.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.queryByRole('button', { name: 'Marquer le chapitre comme non terminé' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.getByRole('heading', { name: 'Cas pratiques' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Marquer le chapitre comme non terminé' })).toBeNull();
  });
  it('MAIR-1405 F54: a chapter cannot be validated while a previous one is not done', async () => {
    const onContentComplete = vi.fn();
    const outOfOrder = course();
    outOfOrder.details.chapters[0].contents[0].completed = false;
    renderPlayer({ course: outOfOrder, onContentComplete });
    // The player opens at the first chapter to do; go on to the second one.
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.getByRole('heading', { name: 'Cas pratiques' })).toBeVisible();
    expect(screen.getByText('Terminez d’abord les chapitres précédents pour valider celui-ci.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Marquer le chapitre comme terminé' })).toBeDisabled();
    expect(onContentComplete).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    expect(screen.queryByText('Terminez d’abord les chapitres précédents pour valider celui-ci.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Marquer le chapitre comme terminé' })).toBeEnabled();
  });

  it('MAIR-1506 F54: a chapter with several contents has one completion button, which names the chapter', async () => {
    const onContentComplete = vi.fn().mockResolvedValue(true);
    renderPlayer({ onContentComplete });
    expect(screen.getByRole('heading', { name: 'Cas pratiques' })).toBeVisible();
    const buttons = screen.getAllByRole('button', { name: /Marquer/ });
    expect(buttons.map(button => button.textContent)).toEqual(['Marquer le chapitre comme terminé']);
    expect(screen.getByRole('region', { name: 'Actions du chapitre' })).toContainElement(buttons[0]);
    // A quiz and a content without a file are completed with their chapter.
    await userEvent.click(buttons[0]);
    await waitFor(() => expect(onContentComplete.mock.calls.map(([, payload]) => payload.content.id)).toEqual(['b1', 'b2']));
  });

  it('MAIR-1506 sends nothing more once the service says the chapter is complete', async () => {
    const onContentComplete = vi.fn<NonNullable<React.ComponentProps<typeof CoursePlayer>['onContentComplete']>>(async (_course, _payload, onConfirmed) => { onConfirmed?.(true); return true; });
    renderPlayer({ onContentComplete });
    const button = screen.getByRole('button', { name: 'Marquer le chapitre comme terminé' });
    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(onContentComplete.mock.calls.map(([, payload]) => payload.content.id)).toEqual(['b1']);
  });
});
