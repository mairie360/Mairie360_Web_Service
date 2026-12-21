import React from 'react';
import { useChildrenCssProperties, useCssProperties, type CssProperties } from '@mairie360/lib-components/react';

import { dateKey, formatFullDate } from '@/modules/calendar/components/CalendarPage/calendar-date';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import type { CalendarEvent } from '@/modules/calendar/components/CalendarPage/calendar-types';
import { EventPill } from '../../../EventPill';
import { calendarHourHeight, getEventGroupsForDate } from '../../../../layout';

export interface WeekDayColumnProps {
  date: Date;
  events: CalendarEvent[];
  hours: string[];
  visibleStartMinutes: number;
  visibleEndMinutes: number;
  /** Today's column is tinted and shows the current-time line at `nowTop` px. */
  today: boolean;
  nowTop: number;
  onSelectSlot?: (date: Date, time: string) => void;
  onEventClick?: (event: CalendarEvent, occurrenceDate?: Date) => void;
  onShowDay?: (date: Date) => void;
}

/**
 * One day of the week view (artifact `.tgrid`, MAIR-1380): continuous hour lines, today's column tinted and the
 * current-time line with its dot, then its events.
 * The positions are computed, so they are set through the CSSOM (the CSP refuses style attributes); a
 * component of its own because those hooks run once per column.
 */
export const WeekDayColumn = ({ date, events, hours, visibleStartMinutes, visibleEndMinutes, today, nowTop, onSelectSlot, onEventClick, onShowDay }: WeekDayColumnProps) => {
  const timelineHeight = hours.length * calendarHourHeight;
  const groups = getEventGroupsForDate(events, date, visibleStartMinutes, visibleEndMinutes);
  const showNow = today && nowTop >= 0 && nowTop <= timelineHeight;
  const placed = groups.map(({ range, hiddenCount, endOffsetMinutes }) => ({
    top: (range.offsetMinutes / 60) * calendarHourHeight + 2,
    height: Math.max(22, ((hiddenCount ? endOffsetMinutes - range.offsetMinutes : range.durationMinutes) / 60) * calendarHourHeight - 4),
  }));
  // Geometry of the column's children, in their DOM order: hour slots, current-time line, then each event
  // (positioned by EventPill itself) followed by its « +N ».
  const children: CssProperties[] = [
    ...hours.map((_hour, index) => ({ top: index * calendarHourHeight, height: calendarHourHeight })),
    ...(showNow ? [{ top: nowTop }] : []),
    ...groups.flatMap(({ hiddenCount }, index) => [{}, ...(hiddenCount > 0 ? [{ top: placed[index].top + 4, right: 6 }] : [])]),
  ];
  const childGeometry = useChildrenCssProperties<HTMLDivElement>(children);
  const column = useCssProperties<HTMLDivElement>({ height: timelineHeight }, childGeometry);

  return (
    <div ref={column} data-today={today || undefined}
      className={joinClasses('calendar-week-column relative border-l border-[var(--mairie-border)]', today && 'bg-[var(--mairie-accent-surface)]')}>
      {hours.map((hour) => (
        <button
          key={`${dateKey(date)}-${hour}`}
          type="button"
          aria-label={`${formatFullDate(date)} à ${hour}`}
          className="calendar-hour-slot absolute left-0 right-0 border-t border-[var(--mairie-border)] bg-transparent transition-colors hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--mairie-accent)]/30"
          onClick={() => onSelectSlot?.(date, hour)}
        />
      ))}
      {showNow && (
        <div aria-hidden="true" data-testid="calendar-current-time"
          className="calendar-current-time pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-[var(--mairie-danger)]">
          <span className="absolute -left-[5px] -top-1 h-2.5 w-2.5 rounded-full bg-[var(--mairie-danger)]" />
        </div>
      )}

      {/* MAIR-1123: one readable event per overlapping group, at full width; « +N » opens the day. */}
      {groups.map(({ event, range, hiddenCount }, index) => (
        <React.Fragment key={`${event.id}-${dateKey(date)}-${range.startMinutes}`}>
          <EventPill
            event={event}
            day={date}
            onClick={onEventClick}
            compact
            short={range.endMinutes - range.startMinutes <= 60}
            className={joinClasses(
              'absolute z-10',
              !range.isStart && 'rounded-l-sm border-l-4 border-l-[var(--mairie-accent)]',
              !range.isEnd && 'rounded-r-sm border-r-4 border-r-[var(--mairie-accent)]'
            )}
            cssProperties={{ ...placed[index], left: 3, right: 3, paddingRight: hiddenCount ? '2.5rem' : undefined }}
          />
          {hiddenCount > 0 && (
            <button
              type="button"
              className="calendar-more-events absolute z-20 rounded-full border border-[var(--mairie-border)] bg-[var(--mairie-surface)] px-1.5 text-xs font-semibold leading-5 text-[var(--mairie-text)] hover:bg-[var(--mairie-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]"
              aria-label={`${hiddenCount} autre${hiddenCount > 1 ? 's' : ''} rendez-vous le ${formatFullDate(date)}, ouvrir la vue Jour`}
              onClick={() => onShowDay?.(date)}
            >
              +{hiddenCount}
            </button>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
