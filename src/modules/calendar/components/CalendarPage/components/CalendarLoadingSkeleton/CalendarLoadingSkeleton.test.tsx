import { it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { CalendarLoadingSkeleton } from './CalendarLoadingSkeleton';

it('MAIR-484: the skeleton is busy and decorative, it announces no status of its own', () => {
  const { container } = render(<CalendarLoadingSkeleton className="mt-9" />);
  expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true');
  expect(container.firstElementChild).toHaveClass('mt-9');
  expect(screen.queryByRole('status')).toBeNull();
  expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
});

it('MAIR-1380: the month variant draws three weeks of day cells, hidden from assistive technologies', () => {
  const { container } = render(<CalendarLoadingSkeleton variant="month" padding="none" />);
  const grid = container.querySelector('.calendar-skeleton-month');
  expect(grid).toHaveAttribute('aria-hidden', 'true');
  expect(grid?.children).toHaveLength(21);
  expect(screen.queryByRole('status')).toBeNull();
});

it('MAIR-1307: pads the skeleton with a class, never a style attribute', () => {
  const { container, rerender } = render(<CalendarLoadingSkeleton />);
  expect(container.firstElementChild).toHaveClass('p-[var(--mairie-space-m)]');
  expect(container.firstElementChild).not.toHaveAttribute('style');
  rerender(<CalendarLoadingSkeleton padding="none" />);
  expect(container.firstElementChild).toHaveClass('p-0');
});
