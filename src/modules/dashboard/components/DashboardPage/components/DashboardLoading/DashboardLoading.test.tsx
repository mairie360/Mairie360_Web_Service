import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { DashboardLoading } from './DashboardLoading';

describe('DashboardLoading', () => {
  it('announces the loading to screen readers only (MAIR-899)', () => {
    render(<DashboardLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement du tableau de bord…');
    expect(screen.getByRole('status')).toHaveClass('sr-only');
  });
});
