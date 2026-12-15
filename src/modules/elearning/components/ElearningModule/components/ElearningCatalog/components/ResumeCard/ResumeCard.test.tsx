import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ResumeCard } from './ResumeCard';

const course = { id: 'c', title: 'RGPD', description: '', category: 'Juridique', deadline: '2026-06-30' };
const chapter = { id: 'b', title: 'Cas pratiques', duration: '25 min', contents: [{ id: 'v', title: 'Vidéo', type: 'video' as const }] };

describe('ResumeCard', () => {
  it('offers to resume the course in progress at its chapter', async () => {
    const onResume = vi.fn(); const onShowDetails = vi.fn();
    render(<ResumeCard busy={false} onResume={onResume} onShowDetails={onShowDetails}
      suggestion={{ course, kind: 'resume', chapterIndex: 2, chapterCount: 3, chapterTitle: 'Cas pratiques', completedChapters: 1, progress: 33, lastActivity: 'hier', chapter, deadline: '30 juin', deadlineSoon: false }} />);
    expect(screen.getByText('Reprendre où vous en étiez')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
    await userEvent.click(screen.getByRole('button', { name: 'Voir la fiche' }));
    expect(onResume).toHaveBeenCalledWith(course);
    expect(onShowDetails).toHaveBeenCalledWith(course);
  });

  it('suggests the next mandatory course to start', () => {
    render(<ResumeCard busy onResume={vi.fn()} onShowDetails={vi.fn()}
      suggestion={{ course, kind: 'priority', chapterIndex: 1, chapterCount: 0, completedChapters: 0, progress: 0, deadlineSoon: false }} />);
    expect(screen.getByText('À commencer en priorité')).toBeVisible();
    expect(screen.getByText(/Formation obligatoire à commencer/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Commencer/ })).toHaveAttribute('aria-busy', 'true');
  });

  // MAIR-1382: the artifact's card: 16 px radius and padding, a dark media tile naming the chapter's type and duration.
  it('MAIR-1382 draws the media tile with the type and duration of the chapter to follow', () => {
    const { container } = render(<ResumeCard busy={false} onResume={vi.fn()} onShowDetails={vi.fn()}
      suggestion={{ course, kind: 'resume', chapterIndex: 2, chapterCount: 5, chapterTitle: 'Cas pratiques', completedChapters: 2, progress: 40, chapter, deadlineSoon: false }} />);
    const card = container.querySelector('[data-resume-card]');
    expect(card).toHaveClass('p-[16px]');
    expect(card).toHaveStyle({ borderRadius: '16px' });
    const media = container.querySelector('[data-resume-media]');
    expect(media).toHaveClass('bg-[var(--mairie-neutral-action)]');
    expect(media).toHaveTextContent('Vidéo · 25 min');
  });

  it('MAIR-1382 reads « Catégorie · Dernière activité · à terminer avant le » and puts a close deadline forward', () => {
    const { container, rerender } = render(<ResumeCard busy={false} onResume={vi.fn()} onShowDetails={vi.fn()}
      suggestion={{ course, kind: 'resume', chapterIndex: 3, chapterCount: 5, chapterTitle: 'Reconnaître un hameçonnage', completedChapters: 2, progress: 40, lastActivity: 'hier', chapter, deadline: '30 nov.', deadlineSoon: true }} />);
    expect(container.querySelector('[data-resume-facts]')).toHaveTextContent('Juridique · Dernière activité hier · à terminer avant le 30 nov.');
    expect(screen.getByText('à terminer avant le 30 nov.')).toHaveClass('font-semibold');
    expect(container.querySelector('[data-resume-progress]')).toHaveTextContent('Progression2 / 5 chapitres · 40 %');
    expect(screen.getByRole('progressbar', { name: 'Progression' })).toBeInTheDocument();
    rerender(<ResumeCard busy={false} onResume={vi.fn()} onShowDetails={vi.fn()}
      suggestion={{ course, kind: 'resume', chapterIndex: 3, chapterCount: 5, chapterTitle: 'Reconnaître un hameçonnage', completedChapters: 2, progress: 40, lastActivity: 'hier', chapter, deadline: '30 nov.', deadlineSoon: false }} />);
    expect(screen.getByText('à terminer avant le 30 nov.')).not.toHaveClass('font-semibold');
  });
});
