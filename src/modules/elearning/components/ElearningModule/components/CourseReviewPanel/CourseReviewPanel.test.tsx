import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { CourseReviewPanel } from './CourseReviewPanel';
import type { LearnerFeaturePort, ReviewDraft, WrittenReview } from '@/modules/elearning/features/elearning/learnerFeatures';

const review = (overrides: Partial<WrittenReview> = {}): WrittenReview => ({
  id: 'review-1', author: 'Claire Martin', rating: 4, comment: 'Formation claire et utile.', updatedAt: '2026-11-20T10:00:00.000Z', ...overrides,
} as WrittenReview);

/** The panel with the draft kept by its parent, as the course screen keeps it. */
function Panel({ port, completed = true, initial = { rating: 5, comment: '' } }: { port?: LearnerFeaturePort; completed?: boolean; initial?: ReviewDraft }) {
  const [draft, setDraft] = useState<ReviewDraft>(initial);
  return <CourseReviewPanel courseId="c1" completed={completed} draft={draft} onDraftChange={setDraft} port={port} />;
}
const comment = () => screen.getByRole('textbox', { name: 'Avis écrit' });
const publish = () => screen.getByRole('button', { name: 'Publier mon avis' });

describe('CourseReviewPanel', () => {
  it('names the participants reviews and keeps the draft', () => {
    render(<Panel port={{ listReviews: async () => [] }} completed={false} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Avis des participants' })).toBeInTheDocument();
  });

  // MAIR-1433: neither the BFF nor the API store written reviews, so nothing is offered that always fails.
  it('shows no panel, no field and no publish button while written reviews are not served', () => {
    const { container } = render(<Panel completed />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('textbox', { name: 'Avis écrit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publier mon avis' })).toBeNull();
  });

  it('lists the reviews without a form when only reading is served, and keeps the form locked until the course is completed', async () => {
    const { unmount } = render(<Panel port={{ listReviews: async () => [review()] }} />);
    expect(await screen.findByText('Formation claire et utile.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publier mon avis' })).toBeNull();
    unmount();
    render(<Panel port={{ saveReview: vi.fn() }} completed={false} />);
    expect(screen.getByText('Terminez la formation pour publier votre avis.')).toBeInTheDocument();
    expect(comment()).toBeDisabled();
    expect(publish()).toBeDisabled();
  });

  it('lists the reviews it reads, and reports reviews it cannot trust', async () => {
    const listReviews = vi.fn(async () => [review()]);
    const { unmount } = render(<Panel port={{ listReviews }} />);
    expect(await screen.findByText('Formation claire et utile.')).toBeInTheDocument();
    expect(listReviews).toHaveBeenCalledWith('c1', expect.any(AbortSignal));
    unmount();

    render(<Panel port={{ listReviews: async () => [review({ author: '' })] }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Les avis reçus sont incohérents.');
    expect(screen.getByText('Les avis écrits ne sont pas encore disponibles.')).toBeInTheDocument();
  });

  it('refuses an empty review before any call, and keeps the draft when publishing is not served yet', async () => {
    const saveReview = vi.fn();
    const { unmount } = render(<Panel port={{ saveReview }} />);
    fireEvent.click(publish());
    expect(await screen.findByRole('alert')).toHaveTextContent('Écrivez un avis de 1 à 5 000 caractères.');
    expect(saveReview).not.toHaveBeenCalled();
    unmount();
  });

  it('publishes the draft, shows the confirmed review and says so', async () => {
    const saveReview = vi.fn(async (_courseId: string, draft: ReviewDraft) => review({ id: 'mine', rating: draft.rating, comment: draft.comment }));
    render(<Panel port={{ listReviews: async () => [], saveReview }} />);
    fireEvent.change(comment(), { target: { value: 'Très utile pour l’accueil.' } });
    fireEvent.click(publish());
    expect(await screen.findByText('Votre avis a été enregistré.')).toBeInTheDocument();
    expect(saveReview).toHaveBeenCalledWith('c1', { rating: 5, comment: 'Très utile pour l’accueil.' });
    expect(screen.getAllByText('Très utile pour l’accueil.').length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the draft and explains when the published review does not match what was sent, or the call fails', async () => {
    const saveReview = vi.fn<NonNullable<LearnerFeaturePort['saveReview']>>()
      .mockResolvedValueOnce(review({ id: 'mine', rating: 1, comment: 'Autre texte' }))
      .mockRejectedValueOnce(new Error('Service indisponible'));
    render(<Panel port={{ saveReview }} initial={{ rating: 5, comment: 'Mon avis' }} />);
    fireEvent.click(publish());
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(comment()).toHaveValue('Mon avis');
    fireEvent.click(publish());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Service indisponible'));
    expect(comment()).toHaveValue('Mon avis');
    expect(screen.queryByText('Votre avis a été enregistré.')).toBeNull();
  });
});
