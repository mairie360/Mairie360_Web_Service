import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { CourseProgressCard } from './CourseProgressCard';

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

describe('CourseProgressCard', () => {
  it('shows the status, the chapters done, the start, the next chapter and the deadline of a course in progress', () => {
    render(<CourseProgressCard statusValue="in-progress" progress={40} deadline={inDays(40)} startedAt="2026-11-04" unrated={false}
      chapters={[{ id: 'a', title: 'A', duration: '', completed: true }, { id: 'b', title: 'B', duration: '' }]}
      next={{ id: 'b', title: 'B', duration: '' }} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Votre avancement' })).toBeVisible();
    expect(screen.getByText('En cours')).toBeVisible();
    expect(screen.getByText('1 / 2 chapitres')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Progression' })).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByText('Commencée le').nextElementSibling).toHaveTextContent('4 nov.');
    expect(screen.getByText('Prochain chapitre').nextElementSibling).toHaveTextContent('2. B');
    const deadline = screen.getByText('Échéance').nextElementSibling;
    expect(deadline).toHaveTextContent(/dans (39|40|41) jours/);
    expect(deadline).not.toHaveClass('font-semibold');
  });

  it('MAIR-1382 puts a close deadline forward', () => {
    render(<CourseProgressCard statusValue="in-progress" progress={40} deadline={inDays(5)} unrated={false} chapters={[]} />);
    expect(screen.getByText('Échéance').nextElementSibling).toHaveClass('font-semibold');
  });

  it('tells a course not started yet and its deadline', () => {
    render(<CourseProgressCard statusValue="not-started" progress={0} deadline="2026-06-30" unrated={false} chapters={[]} />);
    expect(screen.getByText('Vous n’avez pas encore commencé cette formation. Elle est à terminer avant le 30 juin 2026.')).toBeVisible();
  });

  it('tells a finished course is not rated yet', () => {
    render(<CourseProgressCard statusValue="completed" progress={100} unrated completedAt="2026-11-08" chapters={[]} />);
    expect(screen.getByText('Terminée le').nextElementSibling).toHaveTextContent('8 nov.');
    expect(screen.getByText('Formation non notée')).toBeVisible();
  });
});
