import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { CourseChapterOutline } from './CourseChapterOutline';

describe('CourseChapterOutline', () => {
  it('ticks the completed chapters and highlights the next one', () => {
    render(<CourseChapterOutline nextId="b" chapters={[{ id: 'a', title: 'A', duration: '5 min', completed: true }, { id: 'b', title: 'B', duration: '' }]} />);
    expect(screen.getByLabelText('Terminé')).toBeInTheDocument();
    expect(screen.getByText('2. B').closest('li')).toHaveAttribute('aria-current', 'step');
  });

  it('says when the course has no chapter', () => {
    render(<CourseChapterOutline chapters={[]} />);
    expect(screen.getByText('Aucun chapitre disponible.')).toBeVisible();
  });

  it('MAIR-1382 titles the framed list « Contenu · n chapitres » with the type and duration of each chapter on the right', () => {
    const { container } = render(<CourseChapterOutline chapters={[
      { id: 'a', title: 'Bienvenue', duration: '12 min', contents: [{ id: 'a1', title: 'Accueil', type: 'video' }] },
      { id: 'b', title: 'Outils', duration: '25 min', contents: [{ id: 'b1', title: 'Guide', type: 'document' }] },
    ]} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Contenu · 2 chapitres' })).toBeVisible();
    expect(container.querySelector('[data-chapter-outline]')).toHaveClass('border');
    expect(screen.getByText('Vidéo · 12 min')).toBeVisible();
    expect(screen.getByText('Document · 25 min')).toBeVisible();
  });
});
