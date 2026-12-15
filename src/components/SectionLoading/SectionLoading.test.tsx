import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { SectionLoading } from './SectionLoading';

describe('SectionLoading (MAIR-1388)', () => {
  it('shows the section title and skeletons, the status for screen readers only, and no main of its own', () => {
    const { container } = render(<SectionLoading title="Projets" status="Chargement des projets…" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Projets' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Chargement des projets…');
    expect(screen.getByRole('status')).toHaveClass('sr-only');
    expect(container.querySelector('main')).toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).toHaveAttribute('aria-label', 'Chargement des projets');
    expect(container.querySelectorAll('[aria-hidden="true"] > *')).toHaveLength(3);
  });

  it('draws panels, rows or a grid of cards', () => {
    const { container, rerender } = render(<SectionLoading title="Tableau de bord" status="Chargement…" layout="cards" count={2} />);
    expect(container.querySelector('[data-section-loading="cards"] [aria-hidden="true"]')?.children).toHaveLength(2);
    rerender(<SectionLoading title="E-learning" status="Chargement…" layout="grid" count={4} />);
    expect(container.querySelector('[data-section-loading="grid"] [aria-hidden="true"]')?.children).toHaveLength(4);
  });
});
