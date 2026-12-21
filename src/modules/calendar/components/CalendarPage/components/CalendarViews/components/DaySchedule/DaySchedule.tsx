import React, { useLayoutEffect, useRef } from 'react';
import { useChildrenCssProperties, useCssProperties } from '@mairie360/lib-components/react';

import { defaultDayLabels, defaultHours } from '@/modules/calendar/components/CalendarPage/calendar-constants';
import {
  dateKey,
  formatFullDate,
  isSameDay,
  parseDateInput,
  timeToMinutes,
} from '@/modules/calendar/components/CalendarPage/calendar-date';
import { EventPill } from '../EventPill';
import { calendarHourHeight, getPositionedEventsForDate, initialScrollTop } from '../../layout';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import { useCurrentTime } from '../../use-current-time';
import type { DayScheduleProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

export type { CalendarDateInput, CalendarEvent, DayScheduleProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

/** Hour column and the day's column (artifact `.tgrid` with one day). */
const columns = 'grid grid-cols-[56px_minmax(0,1fr)]';

/**
 * Day view (artifact `timeView([day])`, MAIR-1380): the week grid with one continuous column — « Lun » over its
 * number, hour lines, today's column tinted with the current-time line — overlapping events side by side.
 */
export const DaySchedule = ({
  currentDate,
  events = [],
  hours = defaultHours,
  onSelectSlot,
  onEventClick,
  className = '',
  ...props
}: DayScheduleProps) => {
  const parsedDate = parseDateInput(currentDate);
  const weekDayLabel = defaultDayLabels[(parsedDate.getDay() + 6) % 7];
  const visibleStartMinutes = timeToMinutes(hours[0] || '00:00');
  const visibleEndMinutes = timeToMinutes(hours[hours.length - 1] || '23:00') + 60;
  const timelineHeight = hours.length * calendarHourHeight;
  const positionedEvents = getPositionedEventsForDate(events, parsedDate, visibleStartMinutes, visibleEndMinutes);
  const now = useCurrentTime();
  const today = now !== null && isSameDay(parsedDate, now);
  const nowTop = now ? ((now.getHours() * 60 + now.getMinutes() - visibleStartMinutes) / 60) * calendarHourHeight : -1;
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstHour = hours[0];
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = initialScrollTop(firstHour ? [firstHour] : []);
  }, [firstHour]);
  // Timeline geometry is computed: set through the CSSOM (the CSP refuses style attributes, MAIR-1307).
  const labels = useChildrenCssProperties<HTMLDivElement>(hours.map(() => ({ height: calendarHourHeight })));
  const slots = useChildrenCssProperties<HTMLDivElement>(hours.map((_hour, index) => ({ top: index * calendarHourHeight, height: calendarHourHeight })));
  const dayColumn = useCssProperties<HTMLDivElement>({ height: timelineHeight }, slots);
  const currentTime = useCssProperties<HTMLDivElement>({ top: nowTop });

  return (
    <div ref={scrollRef}
      className={joinClasses('calendar-day-schedule calendar-time-grid max-h-[640px] overflow-auto rounded-[10px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)]', className)}
      {...props}>
      <div className={joinClasses(columns, 'calendar-time-grid-head sticky top-0 z-40 border-b border-[var(--mairie-border)] bg-[var(--mairie-surface)]')}>
        <div aria-hidden="true" />
        {/* The period title of the toolbar already names the day: this heading is visual only. */}
        <div aria-hidden="true" className="calendar-day-heading flex flex-col items-center gap-0.5 py-2 text-xs font-semibold leading-4 text-[var(--mairie-muted)]" data-today={today || undefined}>
          <span>{weekDayLabel}</span>
          <span
            className={joinClasses('calendar-day-number inline-grid h-8 w-8 place-items-center rounded-full text-base font-semibold tabular-nums',
              today ? 'bg-[var(--mairie-accent)] text-[var(--mairie-on-module)]' : 'text-[var(--mairie-text)]')}>
            {parsedDate.getDate()}
          </span>
        </div>
      </div>

      <div className={columns}>
        <div ref={labels} aria-hidden="true" className="calendar-time-labels">
          {hours.map((hour, index) => (
            <div key={hour} className={joinClasses('-translate-y-2 px-2 text-right text-xs leading-4 tabular-nums text-[var(--mairie-muted)]', index === 0 && 'invisible')}>
              {hour}
            </div>
          ))}
        </div>

        <div ref={dayColumn} data-today={today || undefined}
          className={joinClasses('calendar-day-column relative border-l border-[var(--mairie-border)]', today && 'bg-[var(--mairie-accent-surface)]')}>
          {hours.map((hour) => (
            <button
              key={`${dateKey(parsedDate)}-${hour}`}
              type="button"
              aria-label={`${formatFullDate(parsedDate)} à ${hour}`}
              className="calendar-hour-slot absolute left-0 right-0 border-t border-[var(--mairie-border)] bg-transparent transition-colors hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--mairie-accent)]/30"
              onClick={() => onSelectSlot?.(parsedDate, hour)}
            />
          ))}
          {today && nowTop >= 0 && nowTop <= timelineHeight && (
            <div ref={currentTime} aria-hidden="true" data-testid="calendar-current-time"
              className="calendar-current-time pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-[var(--mairie-danger)]">
              <span className="absolute -left-[5px] -top-1 h-2.5 w-2.5 rounded-full bg-[var(--mairie-danger)]" />
            </div>
          )}

          {positionedEvents.map(({ event, range, lane, laneCount }) => {
            const width = 100 / laneCount;
            const top = (range.offsetMinutes / 60) * calendarHourHeight + 2;
            const height = Math.max(22, (range.durationMinutes / 60) * calendarHourHeight - 4);

            return (
              <EventPill
                key={`${event.id}-${dateKey(parsedDate)}-${range.startMinutes}-${lane}`}
                event={event}
                day={parsedDate}
                onClick={onEventClick}
                className={joinClasses(
                  // Artifact: the day view gives its events more room (6 × 10 px, 14 px text).
                  'absolute z-10 !px-2.5 !py-1.5 !text-sm',
                  !range.isStart && 'rounded-l-sm border-l-4 border-l-[var(--mairie-accent)]',
                  !range.isEnd && 'rounded-r-sm border-r-4 border-r-[var(--mairie-accent)]'
                )}
                cssProperties={{
                  top,
                  height,
                  left: `calc(${lane * width}% + 3px)`,
                  width: `calc(${width}% - 6px)`,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
