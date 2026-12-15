import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { DashboardRowProgress, progressPercent } from '.';

describe('DashboardRowProgress (MAIR-1378)', () => {
  it('draws an 8 px meter, keeps its label for screen readers and shows the rounded percentage on its right', () => {
    const { container } = render(<DashboardRowProgress value={64.6} />);
    const bar = screen.getByRole('progressbar', { name: 'Progression' });
    expect(bar).toHaveAttribute('aria-valuenow', '65');
    expect(bar.style.height).toBe('8px');
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass('dashboard-row-progress', 'dashboard-row-progress-accent');
    // The meter first, then the percentage, 14 px and muted as in the artifact.
    const percent = wrapper.lastElementChild as HTMLElement;
    expect(percent).toHaveClass('dashboard-row-percent');
    expect(percent).toHaveTextContent('65 %');
    expect(percent).toHaveAttribute('data-size', 's');
    expect(percent).toHaveAttribute('data-tone', 'muted');
    // The lib meter draws no percentage of its own: the row shows it once.
    expect(wrapper.textContent?.match(/%/g)).toHaveLength(1);
  });

  it('fills a training track with the e-learning module colour and clamps the value', () => {
    const { container } = render(<DashboardRowProgress value={140} tone="training" />);
    expect(container.firstElementChild).toHaveClass('dashboard-training-progress');
    expect(screen.getByRole('progressbar').parentElement).toHaveAttribute('data-tone', 'module-training');
    expect(screen.getByText('100 %')).toBeInTheDocument();
    expect([progressPercent(-3), progressPercent(Number.NaN), progressPercent(33.4)]).toEqual([0, 0, 33]);
  });
});
