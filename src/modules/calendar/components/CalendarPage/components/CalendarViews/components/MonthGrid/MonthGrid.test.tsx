import { it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MonthGrid } from './MonthGrid';
it('selects the named calendar date without confusing an event activation for a date choice', async () => { const event = { id: 1, title: 'Conseil', date: '2026-10-15' }; const onSelectDate = vi.fn(); const onEventClick = vi.fn(); render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-10-15" events={[event]} onSelectDate={onSelectDate} onEventClick={onEventClick} />); await userEvent.click(screen.getByRole('button', { name: 'Sélectionner le 16 Octobre 2026' })); expect(onSelectDate).toHaveBeenCalledWith(new Date(2026, 9, 16)); await userEvent.click(screen.getByRole('button', { name: /Conseil/ })); expect(onEventClick).toHaveBeenCalledWith(event, new Date(2026, 9, 15)); expect(onSelectDate).toHaveBeenCalledTimes(1); });

it('MAIR-905: days of the adjacent months fill the weeks as inert Outside cells', () => {
  const { container } = render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-10-15" onSelectDate={vi.fn()} />);
  // October 2026 starts on a Thursday and ends on a Saturday: 28, 29, 30 September and 1 November.
  const outside = [...container.querySelectorAll('[data-state="outside"]')];
  expect(outside.map(cell => cell.textContent)).toEqual(['28', '29', '30', '1']);
  outside.forEach(cell => expect(cell).toHaveAttribute('aria-hidden', 'true'));
  expect(screen.getAllByRole('button', { name: /^Sélectionner le/ })).toHaveLength(31);
});

it('MAIR-905: a day is a keyboard command announcing the creation dialog', async () => {
  const onSelectDate = vi.fn();
  render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-10-15" onSelectDate={onSelectDate} />);
  const day = screen.getByRole('button', { name: 'Sélectionner le 20 Octobre 2026' });
  expect(day).toHaveAttribute('aria-haspopup', 'dialog');
  expect(day).toHaveTextContent('20');
  day.focus(); await userEvent.keyboard('{Enter}'); await userEvent.keyboard(' ');
  expect(onSelectDate).toHaveBeenCalledTimes(2); expect(onSelectDate).toHaveBeenLastCalledWith(new Date(2026, 9, 20));
});

it('MAIR-905 / MAIR-1222: a lone event shows its title then its start time, several events their title only', () => {
  const events = [
    { id: 1, title: 'Seul', date: '2026-10-14', startTime: '14:00', endTime: '15:00', category: 'meeting' },
    { id: 2, title: 'Premier', date: '2026-10-15', startTime: '09:00', endTime: '10:00', category: 'activity' },
    { id: 3, title: 'Second', date: '2026-10-15', startTime: '11:00', endTime: '12:00', category: 'ceremony' },
  ];
  render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-10-15" events={events} onEventClick={vi.fn()} />);
  expect(screen.getByRole('button', { name: /Seul/ })).toHaveTextContent('Seul14:00');
  expect(screen.getByRole('button', { name: /Premier/ })).toHaveTextContent(/^Premier$/);
  expect(screen.getByRole('button', { name: /Second/ })).toHaveTextContent(/^Second$/);
  expect(screen.getByRole('button', { name: /Premier/ })).toHaveAttribute('data-tone', 'success');
  expect(screen.getByRole('button', { name: /Second/ })).toHaveAttribute('data-tone', 'warning');
});

it('MAIR-1222 MAIR-1307 a lone event takes two rows (title, then start time); two events one row each', () => {
  const events = [
    { id: 1, title: 'Réunion de service', date: '2026-11-10', startTime: '09:00', endTime: '10:00', category: 'meeting' },
    { id: 2, title: 'Commission', date: '2026-11-12', startTime: '14:00', endTime: '15:30', category: 'meeting' },
    { id: 3, title: 'Conseil municipal', date: '2026-11-12', startTime: '18:00', endTime: '20:00', category: 'meeting' },
  ];
  render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-11-12" events={events} onEventClick={vi.fn()} />);
  const lone = screen.getByRole('button', { name: /Réunion de service/ });
  expect(lone).toHaveClass('row-[1/span_2]');
  expect(lone).not.toHaveAttribute('style');
  expect(lone.children[1]).toHaveTextContent('09:00');
  expect(screen.getByRole('button', { name: /Commission/ })).toHaveClass('row-[1]');
  expect(screen.getByRole('button', { name: /Conseil municipal/ })).toHaveClass('row-[2]');
  expect(screen.getByRole('button', { name: /Commission/ })).toHaveTextContent(/^Commission$/);
  expect(screen.queryByRole('button', { name: /^Plus d’événements/ })).not.toBeInTheDocument();
});

it('MAIR-1380 a day shows two events at most, then a « +N autre(s) » link to the day view', async () => {
  const user = userEvent.setup(); const onShowDay = vi.fn();
  const events = ['Commission', 'Conseil municipal', 'Point presse', 'Réception'].map((title, index) => (
    { id: index + 1, title, date: '2026-11-12', startTime: `${String(9 + index).padStart(2, '0')}:00`, endTime: `${String(10 + index).padStart(2, '0')}:00`, category: 'meeting' }));
  render(<MonthGrid onShowDay={onShowDay} currentDate="2026-11-12" events={events.slice(0, 3)} onEventClick={vi.fn()} />);
  expect(screen.getByRole('button', { name: /Commission/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Conseil municipal/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Point presse/ })).toBeNull();
  const more = screen.getByRole('button', { name: /^Plus d’événements/ });
  expect(more).toHaveTextContent(/^\+1 autre$/);
  await user.click(more);
  expect(onShowDay).toHaveBeenCalledWith(new Date(2026, 10, 12));
  cleanup();
  render(<MonthGrid onShowDay={vi.fn()} currentDate="2026-11-12" events={events} onEventClick={vi.fn()} />);
  expect(screen.getByRole('button', { name: /^Plus d’événements/ })).toHaveTextContent(/^\+2 autres$/);
});
