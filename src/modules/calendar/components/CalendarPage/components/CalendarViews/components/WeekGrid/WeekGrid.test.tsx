import { it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WeekGrid } from './WeekGrid';
import { axe } from 'jest-axe';

it('selects an actual day, time slot and event through distinct callbacks', async () => {
  const user = userEvent.setup(); const onSelectDate = vi.fn(); const onSelectSlot = vi.fn(); const onEventClick = vi.fn();
  const event = { id: 'e1', title: 'Conseil', date: '2026-10-15', startTime: '09:00', endTime: '10:00' };
  const { container } = render(<WeekGrid currentDate="2026-10-15" selectedDate="2026-10-16" hours={['08:00', '09:00', '10:00']} events={[event]} onSelectDate={onSelectDate} onSelectSlot={onSelectSlot} onEventClick={onEventClick} />);
  await user.click(screen.getByRole('button', { name: 'Sélectionner le Ven 16 Octobre 2026' })); expect(onSelectDate).toHaveBeenCalledWith(new Date(2026, 9, 16));
  const slot = screen.getByRole('button', { name: '15 Octobre 2026 à 09:00' }); slot.focus(); await user.keyboard('{Enter}'); expect(onSelectSlot).toHaveBeenCalledWith(new Date(2026, 9, 15), '09:00');
  await user.click(screen.getByRole('button', { name: /Conseil/ })); expect(onEventClick).toHaveBeenCalledWith(event, new Date(2026, 9, 15)); expect(onSelectDate).toHaveBeenCalledTimes(1);
  expect((await axe(container)).violations).toEqual([]);
});
it('keeps a cross-day event visible and does not fabricate empty timeline hours', () => {
  const { rerender } = render(<WeekGrid currentDate="2026-10-15" hours={['08:00', '09:00']} events={[{ id: 'ongoing', title: 'Mission', date: '2026-10-14', endDate: '2026-10-16', startTime: '08:00', endTime: '10:00' }]} />);
  expect(screen.getAllByText('Mission').length).toBe(3);
  rerender(<WeekGrid currentDate="2026-10-15" hours={[]} />); expect(screen.queryByRole('button', { name: /à 08:00/ })).not.toBeInTheDocument();
});

const overlapping = [
  { id: 'a', title: 'Conseil municipal extraordinaire', date: '2026-10-15', startTime: '09:00', endTime: '10:00' },
  { id: 'b', title: 'Commission', date: '2026-10-15', startTime: '09:30', endTime: '11:00' },
  { id: 'c', title: 'Point presse', date: '2026-10-15', startTime: '10:00', endTime: '10:30' },
  { id: 'd', title: 'Déjeuner', date: '2026-10-15', startTime: '12:00', endTime: '13:00' },
];

it('MAIR-1123: overlapping meetings show one readable event at full width and a « +N » that opens the day', async () => {
  const user = userEvent.setup(); const onShowDay = vi.fn(); const onEventClick = vi.fn();
  const { container } = render(<WeekGrid currentDate="2026-10-15" hours={['08:00', '09:00', '10:00', '11:00', '12:00']} events={overlapping} onShowDay={onShowDay} onEventClick={onEventClick} />);
  const shown = screen.getByText('Conseil municipal extraordinaire');
  // MAIR-1479: an hour has room for one line of title above the time, which used to be cut.
  expect(shown).toHaveClass('truncate');
  expect(shown).not.toHaveClass('line-clamp-2');
  expect(shown.parentElement).toHaveStyle({ left: '3px', right: '3px' });
  expect(shown.parentElement?.style.width).toBe('');
  // MAIR-1222 (B5): the time range, not only the start.
  expect(screen.getByText('09:00 – 10:00', { selector: '[role="button"] div' })).toBeInTheDocument();
  expect(screen.queryByText('Commission')).not.toBeInTheDocument();
  expect(screen.queryByText('Point presse')).not.toBeInTheDocument();
  const more = screen.getByRole('button', { name: '2 autres rendez-vous le 15 Octobre 2026, ouvrir la vue Jour' });
  expect(more).toHaveTextContent('+2');
  more.focus(); await user.keyboard('{Enter}');
  expect(onShowDay).toHaveBeenCalledWith(new Date(2026, 9, 15));
  expect(onEventClick).not.toHaveBeenCalled();
  expect((await axe(container)).violations).toEqual([]);
});

it('MAIR-1123: a meeting alone keeps the full width even when others overlap earlier in the column', () => {
  render(<WeekGrid currentDate="2026-10-15" hours={['08:00', '09:00', '10:00', '11:00', '12:00']} events={overlapping} />);
  const alone = screen.getByText('Déjeuner').parentElement;
  expect(alone).toHaveStyle({ left: '3px', right: '3px' });
  expect(alone?.style.width).toBe('');
  expect(screen.getAllByRole('button', { name: /autres? rendez-vous/ })).toHaveLength(1);
});

it('MAIR-1123: two overlapping meetings give « +1 » with a singular label, no « +N » without overlap', () => {
  const { rerender } = render(<WeekGrid currentDate="2026-10-15" hours={['09:00', '10:00']} events={overlapping.slice(0, 2)} />);
  expect(screen.getByRole('button', { name: '1 autre rendez-vous le 15 Octobre 2026, ouvrir la vue Jour' })).toHaveTextContent('+1');
  rerender(<WeekGrid currentDate="2026-10-15" hours={['09:00', '10:00']} events={overlapping.slice(3)} />);
  expect(screen.queryByRole('button', { name: /rendez-vous le/ })).not.toBeInTheDocument();
});

it('MAIR-1222 continuous hour lines, today’s column tinted and a red line at the current time', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 10, 12, 14, 30));
  try {
    const { container } = render(<WeekGrid currentDate="2026-11-12" hours={['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00']} events={[]} />);
    const slots = Array.from(container.querySelectorAll('.calendar-hour-slot'));
    expect(slots.length).toBeGreaterThan(0);
    // Lines, not rounded boxes.
    for (const slot of slots) { expect(slot).toHaveClass('border-t'); expect(slot).not.toHaveClass('rounded-md'); }
    const columns = Array.from(container.querySelectorAll('.calendar-week-column'));
    expect(columns.filter((column) => column.getAttribute('data-today') === 'true')).toHaveLength(1);
    expect(columns[3]).toHaveAttribute('data-today', 'true');
    const line = screen.getByTestId('calendar-current-time');
    expect(columns[3]).toContainElement(line);
    // 14:30 is 6.5 hours after 08:00, 48 px per hour (artifact `ROW`, MAIR-1380).
    expect(line).toHaveStyle({ top: `${6.5 * 48}px` });
    // MAIR-1380 (artifact `.nowline`): a red dot opens the line.
    expect(line.querySelector('span')).not.toBeNull();
    // The header shows the day name over its number, the number on a round button.
    const day = screen.getByRole('button', { name: /^Sélectionner le Jeu 12 novembre 2026$/i });
    expect(day).toHaveClass('calendar-day-number', 'rounded-full');
    expect(day.closest('.calendar-week-day')).toHaveTextContent('Jeu12');
  } finally {
    vi.useRealTimers();
  }
});

it('MAIR-1222 no current-time line outside the displayed week', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 10, 20, 10, 0));
  try {
    const { container } = render(<WeekGrid currentDate="2026-11-12" events={[]} />);
    expect(screen.queryByTestId('calendar-current-time')).not.toBeInTheDocument();
    expect(container.querySelector('[data-today]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('MAIR-1215 names each day header by the day name and number it shows (RGAA 11.9)', () => {
  render(<WeekGrid currentDate="2026-10-15" events={[]} onSelectDate={vi.fn()} />);
  const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const headers = screen.getAllByRole('button', { name: /^Sélectionner le / });
  expect(headers).toHaveLength(7);
  for (const header of headers) expect(normalize(header.getAttribute('aria-label') ?? '')).toContain(normalize(header.textContent ?? ''));
});

it('MAIR-1380 the week sits in a scrolling grid opened at 08:00, its head sticky', () => {
  const hours = Array.from({ length: 14 }, (_, index) => `${String(7 + index).padStart(2, '0')}:00`);
  const { container } = render(<WeekGrid currentDate="2026-11-12" hours={hours} events={[]} />);
  const grid = container.querySelector('.calendar-time-grid') as HTMLElement;
  expect(grid).toHaveClass('max-h-[640px]', 'overflow-auto');
  expect(grid.scrollTop).toBe(48);
  expect(container.querySelector('.calendar-time-grid-head')).toHaveClass('sticky', 'top-0');
});

it('MAIR-1479 gives a title two lines once the event lasts more than an hour', () => {
  render(<WeekGrid currentDate="2026-10-15" hours={['09:00', '10:00', '11:00']} events={[{ id: 'l', title: 'Commission urbanisme', date: '2026-10-15', startTime: '09:00', endTime: '10:30' }]} />);
  expect(screen.getByText('Commission urbanisme')).toHaveClass('calendar-event-title', 'line-clamp-2');
});
