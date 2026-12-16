import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CatalogReadError } from './CatalogReadError';

describe('CatalogReadError', () => {
  it('renders nothing without a read error', () => {
    const { container } = render(<CatalogReadError hasCatalog loading={false} error={null} onRetry={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the last catalogue on screen under a warning and retries the read', async () => {
    const onRetry = vi.fn();
    render(<CatalogReadError hasCatalog loading={false} error="Lecture impossible" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Le service de formation est momentanément indisponible.');
    expect(screen.getByRole('alert')).toHaveTextContent('Les dernières données confirmées restent affichées.');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1382 keeps the page header and « Catalogue » above the error card when nothing could be read', () => {
    render(<CatalogReadError hasCatalog={false} loading error="Lecture impossible" onRetry={vi.fn()} subtitle="Développez vos compétences à votre rythme." />);
    expect(screen.getByRole('heading', { level: 1, name: 'E-learning' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Catalogue' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Le service de formation est momentanément indisponible.');
    expect(screen.getByText('Les formations n’ont pas pu être chargées.')).toBeVisible();
    expect(screen.getByText('Le catalogue ne répond pas. Vos progressions sont conservées.')).toBeVisible();
    expect(screen.getByRole('button', { name: /Réessayer/ })).toHaveAttribute('aria-busy', 'true');
  });
});
