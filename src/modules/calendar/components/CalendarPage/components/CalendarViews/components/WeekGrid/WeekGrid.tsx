import React, { useLayoutEffect, useMemo, useRef } from 'react';

import { defaultDayLabels, defaultHours } from '@/modules/calendar/components/CalendarPage/calendar-constants';
import {
  dateKey,
  formatFullDate,
  getWeekDates,
  isSameDay,
  parseDateInput,
  timeToMinutes,
} from '@/modules/calendar/components/CalendarPage/calendar-date';
import { EventPill } from '../EventPill';
import { calendarHourHeight, getEventGroupsForDate, initialScrollTop } from '../../layout';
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
  const timelineHeight = hours.length * calendarHourHeight;
  const now = useCurrentTime();
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const nowTop = ((nowMinutes - visibleStartMinutes) / 60) * calendarHourHeight;
  // MAIR-1380: the grid scrolls inside the card and opens on 08:00, like the artifact.
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstHour = hours[0];
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = initialScrollTop(firstHour ? [firstHour] : []);
  }, [firstHour]);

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
        <div aria-hidden="true" className="calendar-time-labels">
          {hours.map((hour, index) => (
            <div key={hour} className={joinClasses('-translate-y-2 px-2 text-right text-xs leading-4 tabular-nums text-[var(--mairie-muted)]', index === 0 && 'invisible')}
              style={{ height: calendarHourHeight }}>
              {hour}
            </div>
          ))}
        </div>

        {weekDates.map((date) => {
          const groups = getEventGroupsForDate(events, date, visibleStartMinutes, visibleEndMinutes);

          // Continuous hour lines, today's column tinted and a red line with its dot at the current time.
          const today = now !== null && isSameDay(date, now);

          return (
            <div key={dateKey(date)} data-today={today || undefined}
              className={joinClasses('calendar-week-column relative border-l border-[var(--mairie-border)]', today && 'bg-[var(--mairie-accent-surface)]')} style={{ height: timelineHeight }}>
              {hours.map((hour, index) => (
                <button
                  key={`${dateKey(date)}-${hour}`}
                  type="button"
                  aria-label={`${formatFullDate(date)} à ${hour}`}
                  className="calendar-hour-slot absolute left-0 right-0 border-t border-[var(--mairie-border)] bg-transparent transition-colors hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--mairie-accent)]/30"
                  style={{ top: index * calendarHourHeight, height: calendarHourHeight }}
                  onClick={() => onSelectSlot?.(date, hour)}
                />
              ))}
              {today && nowTop >= 0 && nowTop <= timelineHeight && (
                <div aria-hidden="true" data-testid="calendar-current-time"
                  className="calendar-current-time pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-[var(--mairie-danger)]" style={{ top: nowTop }}>
                  <span className="absolute -left-[5px] -top-1 h-2.5 w-2.5 rounded-full bg-[var(--mairie-danger)]" />
                </div>
              )}

              {/* MAIR-1123: one readable event per overlapping group, at full width; « +N » opens the day. */}
              {groups.map(({ event, range, hiddenCount, endOffsetMinutes }) => {
                const top = (range.offsetMinutes / 60) * calendarHourHeight + 2;
                const height = Math.max(22, ((hiddenCount ? endOffsetMinutes - range.offsetMinutes : range.durationMinutes) / 60) * calendarHourHeight - 4);

                return (
                  <React.Fragment key={`${event.id}-${dateKey(date)}-${range.startMinutes}`}>
                    <EventPill
                      event={event}
                      onClick={onEventClick}
                      compact
                      className={joinClasses(
                        'absolute z-10',
                        !range.isStart && 'rounded-l-sm border-l-4 border-l-[var(--mairie-accent)]',
                        !range.isEnd && 'rounded-r-sm border-r-4 border-r-[var(--mairie-accent)]'
                      )}
                      style={{ top, height, left: 3, right: 3, paddingRight: hiddenCount ? '2.5rem' : undefined }}
                    />
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        className="calendar-more-events absolute z-20 rounded-full border border-[var(--mairie-border)] bg-[var(--mairie-surface)] px-1.5 text-xs font-semibold leading-5 text-[var(--mairie-text)] hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]"
                        style={{ top: top + 4, right: 6 }}
                        aria-label={`${hiddenCount} autre${hiddenCount > 1 ? 's' : ''} rendez-vous le ${formatFullDate(date)}, ouvrir la vue Jour`}
                        onClick={() => onShowDay?.(date)}
                      >
                        +{hiddenCount}
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
