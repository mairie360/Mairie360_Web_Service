import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CatalogEmptyState } from './CatalogEmptyState';

describe('CatalogEmptyState', () => {
  it('offers the reset only while filtering', async () => {
    const onResetFilters = vi.fn();
    const { rerender } = render(<CatalogEmptyState label="Aucune formation" />);
    expect(screen.getByText('Aucune formation')).toBeVisible(); expect(screen.queryByRole('button')).toBeNull();
    rerender(<CatalogEmptyState label="Aucune formation" onResetFilters={onResetFilters} />);
    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' })); expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1382 draws the empty catalogue in a card with its second line, and lets an administrator create a course', async () => {
    const onCreate = vi.fn();
    const { container } = render(<CatalogEmptyState label="Aucune formation disponible pour l’instant." description="Créez la première formation de la commune." onCreate={onCreate} />);
    expect(container.querySelector('[data-catalog-empty]')).not.toBeNull();
    expect(screen.getByText('Créez la première formation de la commune.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /Nouvelle formation/ }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
