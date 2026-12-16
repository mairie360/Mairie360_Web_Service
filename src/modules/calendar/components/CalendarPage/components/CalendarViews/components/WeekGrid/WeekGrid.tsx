import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useChildrenCssProperties } from '@mairie360/lib-components/react';

import { defaultDayLabels, defaultHours } from '@/modules/calendar/components/CalendarPage/calendar-constants';
import {
  dateKey,
  formatFullDate,
  getWeekDates,
  isSameDay,
  parseDateInput,
  timeToMinutes,
} from '@/modules/calendar/components/CalendarPage/calendar-date';
import { calendarHourHeight, initialScrollTop } from '../../layout';
import { WeekDayColumn } from './components/WeekDayColumn';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import { useCurrentTime } from '../../use-current-time';
import type { WeekGridProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

export type { CalendarDateInput, CalendarEvent, WeekGridProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

/** Hour column and day columns of the time grid (artifact `.tgrid`: 56 px of hours). */
const columns = 'grid grid-cols-[56px_repeat(7,minmax(0,1fr))]';

export const WeekGrid = ({
  currentDate,
  selectedDate,
  events = [],
  hours = defaultHours,
  weekStartsOn = 1,
  dayLabels = defaultDayLabels,
  onSelectDate,
  onSelectSlot,
  onEventClick,
  onShowDay,
  className = '',
  ...props
}: WeekGridProps) => {
  const parsedDate = parseDateInput(currentDate);
  const selected = selectedDate ? parseDateInput(selectedDate) : parsedDate;
  const weekDates = useMemo(() => getWeekDates(parsedDate, weekStartsOn), [parsedDate, weekStartsOn]);
  const visibleStartMinutes = timeToMinutes(hours[0] || '00:00');
  const visibleEndMinutes = timeToMinutes(hours[hours.length - 1] || '23:00') + 60;
  const now = useCurrentTime();
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const nowTop = ((nowMinutes - visibleStartMinutes) / 60) * calendarHourHeight;
  // MAIR-1380: the grid scrolls inside the card and opens on 08:00, like the artifact.
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstHour = hours[0];
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = initialScrollTop(firstHour ? [firstHour] : []);
  }, [firstHour]);
  // The hour labels are sized through the CSSOM (the CSP refuses style attributes, MAIR-1307).
  const labels = useChildrenCssProperties<HTMLDivElement>(hours.map(() => ({ height: calendarHourHeight })));

  return (
    <div ref={scrollRef}
      className={joinClasses('calendar-time-grid max-h-[640px] overflow-auto rounded-[10px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)]', className)}
      {...props}>
      <div className={joinClasses(columns, 'calendar-time-grid-head sticky top-0 z-40 border-b border-[var(--mairie-border)] bg-[var(--mairie-surface)]')}>
        <div aria-hidden="true" />
        {weekDates.map((date, index) => (
          // Artifact `.tgrid .h`: the day name over its number on a 32 px round button; today's number on the accent
          // pill (set by the today marker through `aria-current`).
          <div key={dateKey(date)} data-selected={isSameDay(date, selected) || undefined} className="calendar-week-day flex flex-col items-center gap-0.5 py-2 text-xs font-semibold leading-4 text-[var(--mairie-muted)]">
            <span aria-hidden="true">{dayLabels[index]}</span>
            <button
              type="button"
              // Holds what the header shows, the day name over its number (« Ven 16 »), so the name contains the
              // visible text (RGAA 11.9).
              aria-label={`Sélectionner le ${dayLabels[index]} ${formatFullDate(date)}`}
              className="calendar-day-number inline-grid h-8 w-8 place-items-center rounded-full text-base font-semibold tabular-nums text-[var(--mairie-text)] transition-colors hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]"
              onClick={() => onSelectDate?.(date)}
            >
              {date.getDate()}
            </button>
          </div>
        ))}
      </div>

      <div className={columns}>
        <div ref={labels} aria-hidden="true" className="calendar-time-labels">
          {hours.map((hour, index) => (
            <div key={hour} className={joinClasses('-translate-y-2 px-2 text-right text-xs leading-4 tabular-nums text-[var(--mairie-muted)]', index === 0 && 'invisible')}>
              {hour}
            </div>
          ))}
        </div>

        {weekDates.map((date) => (
          // Continuous hour lines, today's column tinted and a red line with its dot at the current time.
          <WeekDayColumn key={dateKey(date)} date={date} events={events} hours={hours}
            visibleStartMinutes={visibleStartMinutes} visibleEndMinutes={visibleEndMinutes}
            today={now !== null && isSameDay(date, now)} nowTop={nowTop}
            onSelectSlot={onSelectSlot} onEventClick={onEventClick} onShowDay={onShowDay} />
        ))}
      </div>
    </div>
  );
};
