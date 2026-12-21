import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CalendarViews } from './CalendarViews';

const make = (overrides: Record<string, unknown> = {}) => ({ ready: true, readError: null, refreshData: vi.fn(), periodTitle: 'Octobre 2026', view: 'month', currentDate: new Date(2026, 9, 21), selectedDate: new Date(2026, 9, 21), events: [], handlePrevious: vi.fn(), handleNext: vi.fn(), setView: vi.fn(), handleSelectDate: vi.fn(), handleSelectSlot: vi.fn(), handleEventClick: vi.fn(), ...overrides }) as never;

describe('CalendarViews', () => {
  it('renders the toolbar and the month grid of the current view', () => {
    const { container } = render(<CalendarViews calendar={make()} gridRef={React.createRef()} />);
    // MAIR-1256: the period is the heading of the toolbar row, between the arrows and « Aujourd’hui ».
    expect(screen.getByRole('heading', { level: 2, name: 'Octobre 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aujourd’hui' })).toBeInTheDocument();
    expect(container.querySelector('.calendar-month-grid')).not.toBeNull();
    expect(screen.getByRole('button', { name: /précédent/i })).toBeInTheDocument();
  });

  it('MAIR-911: keeps the toolbar and shows a skeleton while the calendar loads', () => {
    const { container } = render(<CalendarViews calendar={make()} gridRef={React.createRef()} state="loading" />);
    // MAIR-484: the skeleton is decorative, the page's permanent region announces the load (RGAA 7.5).
    // MAIR-1215: the toolbar's period region stays mounted, empty, so that a change of period is announced.
    const statuses = screen.queryAllByRole('status').filter((node) => !node.classList.contains('calendar-period-status'));
    expect(statuses).toEqual([]);
    expect(container.querySelector('[data-calendar-skeleton="month"][aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /précédent/i })).toBeInTheDocument();
    expect(container.querySelector('.calendar-month-grid')).toBeNull();
  });

  it('MAIR-911: a failed read shows the unavailable state whose retry reloads the calendar', async () => {
    const calendar = make({ readError: 'Calendar API unavailable', filters: { from: '', to: '', categories: [], service: '' }, categories: [], services: [], filterCounts: { shown: 0, total: 0 }, activeFilterCount: 0 });
    const { container } = render(<CalendarViews calendar={calendar} gridRef={React.createRef()} state="unavailable" />);
    // MAIR-1380: the artifact's texts, and no filter bar over an unavailable calendar.
    expect(screen.getByText('Le calendrier est temporairement indisponible.')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Le service ne répond pas. Vos événements restent enregistrés.');
    expect(screen.queryByRole('search', { name: 'Filtrer les événements' })).toBeNull();
    expect(container.querySelector('.calendar-month-grid')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect((calendar as unknown as { refreshData: ReturnType<typeof vi.fn> }).refreshData).toHaveBeenCalledTimes(1);
  });

  it('does not render a server-dated toolbar before the browser initialisation', () => {
    render(<CalendarViews calendar={make({ ready: false })} gridRef={React.createRef()} state="loading" />);
    expect(screen.queryByRole('group', { name: /Octobre 2026/ })).toBeNull();
  });

  it.each(['month', 'week', 'day'])('MAIR-1498: in the %s view each occurrence of a weekly series opens with its own day', async (view) => {
    const series = { id: 7, title: 'Réunion hebdo', date: '2027-02-03', endDate: '2027-02-03', startTime: '10:00', endTime: '11:00', recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [], endsOn: '2027-02-17' } };
    const handleEventClick = vi.fn();
    const day = new Date(2027, 1, 17);
    render(<CalendarViews calendar={make({ view, periodTitle: 'Février 2027', currentDate: day, selectedDate: day, events: [series], displayedEvents: [series], handleEventClick })} gridRef={React.createRef()} />);
    const pills = screen.getAllByRole('button', { name: /Réunion hebdo/ });
    await userEvent.click(pills[view === 'month' ? pills.length - 1 : 0]);
    expect(handleEventClick).toHaveBeenCalledWith(series, day);
  });
});
