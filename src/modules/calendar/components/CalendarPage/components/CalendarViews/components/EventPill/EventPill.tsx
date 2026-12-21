import React from 'react';
import { Lock } from 'lucide-react';
import { Icon } from '@mairie360/lib-components/primitives';
import { useCssProperties, type CssProperties } from '@mairie360/lib-components/react';

import { getEventTone, getShownParticipation, participationLabels } from '@/modules/calendar/page/constants';
import { getEventTimeLabel } from '@/modules/calendar/components/CalendarPage/calendar-date';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import type { CalendarEvent } from '@/modules/calendar/components/CalendarPage/calendar-types';

interface EventPillProps {
  event: CalendarEvent;
  onClick?: (event: CalendarEvent, occurrenceDate?: Date) => void;
  /** The day the pill is drawn on: with the event, what an opened recurring event shows. */
  day?: Date;
  className?: string;
  /** Computed position and size in a grid (top, height, left, width…), set through the CSSOM: the CSP refuses style attributes. */
  cssProperties?: CssProperties;
  showTime?: boolean;
  /** MAIR-905: one line « 09:00 Titre » (month cells) instead of the title above the time range. */
  inline?: boolean;
  /** MAIR-1123 (week view): the title on two lines at most, then the time range. */
  compact?: boolean;
  /** Week view, with `compact`: a short event has room for one line of title above its time. */
  short?: boolean;
  /** Month cells: the start time under the title instead of the time range. */
  startOnly?: boolean;
}

export const EventPill = ({ event, onClick, day, className, cssProperties = {}, showTime = true, inline = false, compact = false, short = false, startOnly = false }: EventPillProps) => {
  const geometry = useCssProperties<HTMLDivElement>(cssProperties);
  const timeLabel = showTime ? (startOnly ? event.startTime || null : getEventTimeLabel(event)) : null;
  const startLabel = showTime && inline ? event.startTime || null : null;
  const participation = getShownParticipation(event.category, event.myParticipation);
  const declined = participation === 'declined';
  // MAIR-1262 (Figma `Calendrier/EventPill`): a meeting waiting for my answer reads in bold, a declined one is struck through.
  const pending = participation === 'pending';
  // MAIR-1122: the state of a meeting is read after its title, it is otherwise only its look.
  const stateLabel = participation && <span className="sr-only"> ({participationLabels[participation]})</span>;
  // A private event shows a lock before its title, read « (privé) » after it.
  const privateEvent = event.visibility === 'private';
  const clickableProps = onClick
    ? {
        role: 'button',
        tabIndex: 0,
        onClick: (clickEvent: React.MouseEvent<HTMLDivElement>) => {
          clickEvent.stopPropagation();
          onClick(event, day);
        },
        onKeyDown: (keyEvent: React.KeyboardEvent<HTMLDivElement>) => {
          if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
            keyEvent.preventDefault();
            keyEvent.stopPropagation();
            onClick(event, day);
          }
        },
      }
    : {};

  return (
    <div
      className={joinClasses(
        // MAIR-1380 (artifact `.ev`): 3 × 7 px padding, 6 px radius, 12 px text on a 1.35 line, the title in 600.
        'calendar-event min-w-0 overflow-hidden rounded-[6px] px-[7px] py-[3px] text-xs leading-[1.35]',
        onClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]/35',
        event.colorClassName || 'bg-[var(--mairie-accent-surface)] text-[var(--mairie-accent)]',
        event.className,
        className,
        // MAIR-935: an event outside the top-bar search fades to 30 % and stays clickable.
        event.searchDimmed && 'opacity-30'
      )}
      data-tone={getEventTone(event.category)}
      data-participation={participation}
      data-visibility={privateEvent ? 'private' : undefined}
      data-dimmed={event.searchDimmed ? 'true' : undefined}
      title={typeof event.title === 'string' ? event.title : undefined}
      ref={geometry}
      {...clickableProps}
    >
      <div className={joinClasses('min-w-0 text-left', pending ? 'font-bold' : 'font-semibold', compact && !short ? 'calendar-event-title line-clamp-2 break-words' : 'truncate')}>
        {startLabel && <span className="calendar-event-time mr-1 font-semibold tabular-nums">{startLabel}</span>}
        {privateEvent && <Icon icon={Lock} size="xs" className="calendar-event-private mr-1 inline-block align-[-1px]" />}
        {startLabel
          ? <span className={joinClasses('calendar-event-title', declined && 'font-medium line-through')}>{event.title}</span>
          : declined ? <span className="font-medium line-through">{event.title}</span> : event.title}
        {privateEvent && <span className="sr-only"> (privé)</span>}
        {stateLabel}
      </div>
      {timeLabel && !inline && (
        // Full colour of the pill: a faded time fails the contrast ratio (RGAA 3.2).
        <div className="calendar-event-time truncate font-normal tabular-nums">{timeLabel}</div>
      )}
    </div>
  );
};
