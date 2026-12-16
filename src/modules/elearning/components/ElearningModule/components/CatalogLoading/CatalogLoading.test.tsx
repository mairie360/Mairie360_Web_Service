import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { CatalogLoading } from './CatalogLoading';

describe('CatalogLoading', () => {
  it('MAIR-1382 keeps the page header and « Catalogue » over six skeleton tiles', () => {
    render(<CatalogLoading subtitle="Développez vos compétences à votre rythme." />);
    expect(screen.getByRole('heading', { level: 1, name: 'E-learning' })).toBeVisible();
    expect(screen.getByText('Développez vos compétences à votre rythme.')).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Catalogue' })).toBeVisible();
    expect(screen.getByRole('status', { name: 'Chargement des formations…' })).toBeVisible();
    const tiles = document.querySelectorAll('[role="status"] .mairie-skeleton');
    expect(tiles).toHaveLength(6);
    expect(tiles[0]).toHaveClass('!h-[224px]', '!rounded-[12px]');
    expect(tiles[0]).not.toHaveAttribute('style');
  });

  it('names the administrator’s catalogue', () => {
    render(<CatalogLoading catalogTitle="Catalogue de la commune" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Catalogue de la commune' })).toBeVisible();
  });
});
