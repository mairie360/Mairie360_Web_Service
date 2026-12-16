import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BubbleReferences } from './BubbleReferences';

const project = { id: 'p1', kind: 'project' as const, title: 'Rénovation école' };
const linked = { id: 't1', kind: 'task' as const, title: 'Devis', href: 'https://projects.example/tasks/t1' };

describe('BubbleReferences', () => {
  it('renders a link, a button or a label depending on what is available', async () => {
    const onReferenceClick = vi.fn();
    const { rerender } = render(<BubbleReferences references={[project, linked]} outgoing={false} />);
    expect(screen.getByRole('link', { name: 'Tâche · Devis' })).toHaveAttribute('href', linked.href); expect(screen.queryByRole('button')).toBeNull();
    rerender(<BubbleReferences references={[project]} outgoing onReferenceClick={onReferenceClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Projet · Rénovation école' })); expect(onReferenceClick).toHaveBeenCalledWith(project);
  });
  // MAIR-1253 (design-match, Figma F2), MAIR-1381 (artifact `.ref`): « Tâche · Relire le dossier ↗ » in one text,
  // a white chip of 26 px; a button (opened in place) underlines its title.
  it('MAIR-1381 reads the kind and the title as one text and marks the openable ones with the arrow', () => {
    const { container, rerender } = render(<BubbleReferences references={[linked]} outgoing={false} />);
    const text = container.querySelector('[data-reference-text]') as HTMLElement;
    expect(text).toHaveTextContent('Tâche · Devis');
    expect(screen.getByRole('link')).toHaveClass('h-[26px]', 'bg-[var(--mairie-surface)]', 'text-[var(--mairie-text)]');
    expect(screen.getByText('Devis')).not.toHaveClass('underline');
    expect(container.querySelectorAll('svg').length).toBe(2);
    rerender(<BubbleReferences references={[project]} outgoing onReferenceClick={vi.fn()} />);
    expect(screen.getByText('Rénovation école')).toHaveClass('underline');
    rerender(<BubbleReferences references={[{ id: 'e1', kind: 'event', title: 'Conseil municipal' }]} outgoing={false} />);
    expect(container.querySelector('[data-reference-text]')).toHaveTextContent('Événement · Conseil municipal');
    expect(screen.getByText('Conseil municipal')).not.toHaveClass('underline');
    expect(container.querySelectorAll('svg').length).toBe(1);
  });
});
