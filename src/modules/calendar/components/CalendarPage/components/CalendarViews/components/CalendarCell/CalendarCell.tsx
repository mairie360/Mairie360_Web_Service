import React from 'react';

import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import type { CalendarCellProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

export type { CalendarCellProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

/**
 * MAIR-905: a day of the month view (Figma `Calendrier/MonthCell`). Default, Selected, Today (the today
 * marker sets `aria-current="date"`: accent border and the number on an accent pill, see app-overrides.css)
 * and Outside (a day of the previous or next month, shown on `surface-raised` and not interactive).
 */
export const CalendarCell = ({
  selected = false,
  muted = false,
  outside = false,
  day,
  children,
  className = '',
  type = 'button',
  ...props
}: CalendarCellProps) => {
  const number = day !== undefined && (
    // Artifact `.cell .d`: 14 px semibold on a 24 px pill, medium for the days of the adjacent months.
    <span className={joinClasses('calendar-day-number inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm leading-5 tabular-nums',
      outside ? 'font-medium' : 'font-semibold', selected && !outside && 'text-[var(--mairie-accent)]')}>{day}</span>
  );
  if (outside) {
    return (
      <div aria-hidden="true" data-state="outside"
        className={joinClasses('calendar-cell-outside rounded-[8px] border p-1.5 border-[var(--mairie-border)] bg-[var(--mairie-surface-raised)] text-[var(--mairie-muted)]', className)}>
        {number}
      </div>
    );
  }
  return (
    <button
      type={type}
      data-state={selected ? 'selected' : 'default'}
      className={joinClasses(
        'min-h-16 w-full rounded-[8px] border bg-[var(--mairie-surface)] p-1.5 text-left align-top text-sm leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]/30',
        // A month day keeps its number at the top, above the events (a button centres its content otherwise).
        day !== undefined && 'flex flex-col items-start justify-start',
        selected
          ? 'border-[var(--mairie-accent)] bg-[var(--mairie-accent-surface)] text-[var(--mairie-accent)]'
          : 'border-[var(--mairie-border)] text-[var(--mairie-text)] hover:bg-[var(--mairie-surface-raised)]',
        muted && 'text-[var(--mairie-muted)]',
        className
      )}
      {...props}
    >
      {number}
      {children}
    </button>
  );
};
