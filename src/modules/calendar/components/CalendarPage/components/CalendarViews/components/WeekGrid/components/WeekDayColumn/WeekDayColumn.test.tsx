import { it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen } from '@testing-library/react';

import { WeekDayColumn } from './WeekDayColumn';

const date = new Date(2026, 9, 15);
const events = [
  { id: 'a', title: 'Conseil municipal', date: '2026-10-15', startTime: '09:00', endTime: '10:00' },
  { id: 'b', title: 'Commission', date: '2026-10-15', startTime: '09:30', endTime: '11:00' },
];
const column = (today = false) => (
  <WeekDayColumn date={date} events={events} hours={['08:00', '09:00', '10:00', '11:00']} visibleStartMinutes={480}
    visibleEndMinutes={720} today={today} nowTop={96} onShowDay={vi.fn()} />
);

it('MAIR-1307: renders the column without any style attribute in the server HTML', () => {
  expect(renderToStaticMarkup(column(true))).not.toContain('style=');
});

it('MAIR-1307: positions the slots, the current-time line, the event and its « +N » through the CSSOM', () => {
  const { container } = render(column(true));
  const root = container.firstElementChild as HTMLElement;
  expect(root.style.height).toBe('256px');
  const slots = Array.from(container.querySelectorAll<HTMLElement>('.calendar-hour-slot'));
  expect(slots.map((slot) => [slot.style.top, slot.style.height])).toEqual([['0px', '64px'], ['64px', '64px'], ['128px', '64px'], ['192px', '64px']]);
  expect(screen.getByTestId('calendar-current-time').style.top).toBe('96px');
  const shown = screen.getByText('Conseil municipal').parentElement as HTMLElement;
  expect(shown.style.top).toBe('64px');
  expect(shown.style.paddingRight).toBe('2.5rem');
  const more = screen.getByRole('button', { name: /autre rendez-vous/ });
  expect(more.style.top).toBe('68px');
  expect(more.style.right).toBe('6px');
});
