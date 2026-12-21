import React from 'react';
import { Clock, Lock } from 'lucide-react';

import { AvatarStack, Icon, Panel, StatusPill, UnavailableAlert } from '@mairie360/lib-components/primitives';
import { getEventTone } from '@/modules/calendar/page/constants';
import { addDays, getEventTimeLabel, isSameDay } from '@/modules/calendar/components/CalendarPage/calendar-date';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';
import { CalendarLoadingSkeleton } from '@/modules/calendar/components/CalendarPage/components/CalendarLoadingSkeleton';
import type { UpcomingEventsPanelProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

export type { CalendarUpcomingItem, UpcomingEventsPanelProps } from '@/modules/calendar/components/CalendarPage/calendar-types';

/** « Aujourd’hui », « Demain » or « Jeu. 20 nov. » (artifact `when`, capitalised). */
export function upcomingDayLabel(date: Date, today: Date) {
  if (isSameDay(date, today)) return 'Aujourd’hui';
  if (isSameDay(date, addDays(today, 1))) return 'Demain';
  const label = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
  return label.charAt(0).toLocaleUpperCase('fr-FR') + label.slice(1);
}

/** MAIR-1380: the day and the hours as one text, « Aujourd’hui · 14:00 – 15:30 ». */
export const upcomingWhen = (date: Date, today: Date, time?: string | null) => `${upcomingDayLabel(date, today)}${time ? ` · ${time}` : ''}`;

/**
 * MAIR-918 C2: « À venir » — the next three occurrences from now: title, category pill, day and hours,
 * participants. A row opens the event details (F5).
 * MAIR-911: skeleton while the calendar loads, an unavailable alert with « Réessayer » after a failed read.
 * MAIR-1380 (artifact): 10 × 12 px rows, the day and hours in 14 px muted text, « Service temporairement indisponible ».
 */
export const UpcomingEventsPanel = ({
  state = 'default',
  onRetry,
  items = [],
  categories = [],
  today = new Date(),
  filtered = false,
  emptyLabel = filtered ? 'Aucun événement à venir ne correspond aux filtres.' : 'Aucun événement prévu.',
  onEventClick,
  className = '',
  ...props
}: UpcomingEventsPanelProps) => (
  <Panel title="À venir" description={filtered ? 'Les 3 prochains événements filtrés' : 'Les 3 prochains événements'} className={className} divider
    {...props}>
    <div>
      {/* Decorative skeleton, the page's permanent status region announces the load. */}
      {state === 'loading' ? (
        <CalendarLoadingSkeleton padding="none" />
      ) : state === 'unavailable' ? (
        <UnavailableAlert size="s" title="Service temporairement indisponible" description="Les données affichées peuvent être incomplètes."
          onAction={onRetry} />
      ) : items.length > 0 ? (
        <ul className="space-y-2">
          {items.map(({ event, date }) => {
            const time = getEventTimeLabel(event);
            const category = categories.find((option) => option.value === event.category)?.label ?? event.category;
            const people = (event.assignees ?? []).map((person) => ({ name: String(person.name) }));
            return (
              <li key={`${event.id}-${date.getTime()}`}>
                <button type="button" onClick={() => onEventClick?.(event, date)} disabled={!onEventClick}
                  className={joinClasses('calendar-upcoming-item flex w-full flex-col gap-1.5 rounded-[10px] border border-transparent bg-[var(--mairie-surface-raised)] px-3 py-2.5 text-left transition-colors',
                    'hover:border-[var(--mairie-control-border)] hover:bg-[var(--mairie-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mairie-accent)]/30 disabled:cursor-default')}>
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-semibold leading-5 text-[var(--mairie-text)]">
                      {event.visibility === 'private' && <Icon icon={Lock} size="xs" className="calendar-upcoming-private mr-1 inline-block align-[-1px] text-[var(--mairie-muted)]" />}
                      {event.title}
                      {event.visibility === 'private' && <span className="sr-only"> (privé)</span>}
                    </span>
                    {category && <StatusPill size="s" dot tone={getEventTone(event.category)} label={String(category)} />}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm leading-5 tabular-nums text-[var(--mairie-muted)]">
                      <Icon icon={Clock} size="xs" />
                      {upcomingWhen(date, today, time)}
                    </span>
                    {people.length > 0 && <AvatarStack size="s" max={3} label="Participants" people={people} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm leading-6 text-[var(--mairie-muted)]">{emptyLabel}</p>
      )}
    </div>
  </Panel>
);
