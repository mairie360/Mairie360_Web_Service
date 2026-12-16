import React, { useMemo } from 'react';
import { useChildrenCssProperties, useCssProperties } from '@mairie360/lib-components/react';

import { CalendarCell } from '../CalendarCell';
import { defaultDayLabels, defaultHours } from '@/modules/calendar/components/CalendarPage/calendar-constants';
import {
  dateKey,
  formatFullDate,
  getWeekDates,
  isSameDay,
  parseDateInput,
  timeToMinutes,
} from '@/modules/calendar/components/CalendarPage/calendar-date';
import { calendarHourHeight } from '../../layout';
import { WeekDayColumn } from './components/WeekDayColumn';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import { useCurrentTime } from './use-current-time';
import type { WeekGridProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

export type { CalendarDateInput, CalendarEvent, WeekGridProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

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
  const timelineHeight = hours.length * calendarHourHeight;
  const now = useCurrentTime();
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const nowTop = ((nowMinutes - visibleStartMinutes) / 60) * calendarHourHeight;
  // The hour labels are positioned through the CSSOM (the CSP refuses style attributes).
  const labels = useChildrenCssProperties<HTMLDivElement>(hours.map((_hour, index) => ({ top: index * calendarHourHeight - 10 })));
  const labelColumn = useCssProperties<HTMLDivElement>({ height: timelineHeight }, labels);

  return (
    <div className={joinClasses('min-w-[780px] space-y-2', className)} {...props}>
      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] gap-1">
        <div aria-hidden="true" />
        {weekDates.map((date, index) => (
          // Mockup `Écran/Semaine`: the day name over its number, no box; today's number on the accent pill.
          <CalendarCell
            key={dateKey(date)}
            // Holds what the cell shows, the day name over its number (« Ven 16 »), so the name contains the
            // visible text (RGAA 11.9).
            aria-label={`Sélectionner le ${dayLabels[index]} ${formatFullDate(date)}`}
            selected={isSameDay(date, selected)}
            className="calendar-week-day flex h-14 min-h-0 flex-col items-center justify-center gap-1 border-transparent bg-transparent text-center"
            onClick={() => onSelectDate?.(date)}
          >
            <span className="text-xs font-medium text-[var(--mairie-muted)]">{dayLabels[index]}</span>
            <span className="calendar-day-number inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-bold">{date.getDate()}</span>
          </CalendarCell>
        ))}
      </div>

      <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] gap-1">
        <div ref={labelColumn} className="relative">
          {hours.map((hour) => (
            <div
              key={hour}
              className="absolute right-1 text-right text-xs leading-5 text-[var(--mairie-muted)]"
            >
              {hour}
            </div>
          ))}
        </div>

        {weekDates.map((date) => (
          // Mockup `Écran/Semaine`: continuous hour lines, today's column tinted and a red line at the current time.
          <WeekDayColumn key={dateKey(date)} date={date} events={events} hours={hours}
            visibleStartMinutes={visibleStartMinutes} visibleEndMinutes={visibleEndMinutes}
            today={now !== null && isSameDay(date, now)} nowTop={nowTop}
            onSelectSlot={onSelectSlot} onEventClick={onEventClick} onShowDay={onShowDay} />
        ))}
      </div>
    </div>
  );
};
