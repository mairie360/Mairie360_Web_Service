import { CalendarDays, Clock, Globe, Lock, MapPin, Users } from 'lucide-react';
import { AvatarStack } from '@mairie360/lib-components/primitives';

import { addDays, formatFullDate, getDayDiff, getEventDateLabel, getEventTimeLabel, getRecurrenceLabel, isSameDay, parseDateInput } from '@/modules/calendar/components/CalendarPage/calendar-date';
import type { CalendarAssignee, CalendarEvent } from '@/modules/calendar/components/CalendarPage/calendar-types';
import { EventDetailRow } from './components/EventDetailRow';

export const approvalStatusLabels = { pending: 'En attente', approved: 'Validé', rejected: 'Refusé' } as const;

/** « Public · visible par tous les agents » / « Privé · visible seulement par vous et les invités »; an event without it is public. */
export const visibilityLabels = {
  public: 'Public · visible par tous les agents',
  private: 'Privé · visible seulement par vous et les invités',
} as const;
export const isPrivateEvent = (event: CalendarEvent) => event.visibility === 'private';

/** « Jeudi 12 novembre 2026 · tous les mois »: the day (or the span) and the recurrence in lower case. */
export function eventDateWithRecurrence(event: CalendarEvent, occurrenceDate?: Date | null) {
  const repeats = event.recurrence && event.recurrence.frequency !== 'none';
  // A series keeps its start in `event.date` (the edit form needs it): the dialog shows the opened occurrence instead.
  if (repeats && occurrenceDate) {
    const span = event.endDate ? getDayDiff(event.endDate, event.date) : 0;
    event = { ...event, date: occurrenceDate, endDate: event.endDate ? addDays(occurrenceDate, span) : undefined };
  }
  const date = parseDateInput(event.date);
  const single = !event.endDate || isSameDay(event.date, event.endDate);
  const day = single
    ? `${new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(date)} ${formatFullDate(date).toLocaleLowerCase('fr-FR')}`
    : getEventDateLabel(event);
  const label = day.charAt(0).toLocaleUpperCase('fr-FR') + day.slice(1);
  if (!repeats) return label;
  const recurrence = getRecurrenceLabel(event.recurrence);
  return `${label} · ${recurrence.charAt(0).toLocaleLowerCase('fr-FR')}${recurrence.slice(1)}`;
}

/** MAIR-1380 (artifact): the avatars of the participants, then their names. */
const participants = (assignees: CalendarAssignee[]) => assignees.length ? (
  <span className="flex min-w-0 flex-wrap items-center gap-2">
    <AvatarStack size="s" max={3} label="Participants" people={assignees.map((person) => ({ name: String(person.name) }))} />
    <span>{assignees.map((person) => person.name).join(', ')}</span>
  </span>
) : 'Aucun participant';

/** Date (with the recurrence), Horaire, Lieu, Participants and Visibilité, each with its icon chip and its label. */
export const EventFacts = ({ event, assignees = event.assignees ?? [], occurrenceDate }: { event: CalendarEvent; assignees?: CalendarAssignee[]; occurrenceDate?: Date | null }) => (
  <dl className="calendar-facts m-0 flex flex-col gap-2.5">
    <EventDetailRow icon={CalendarDays} label="Date" value={eventDateWithRecurrence(event, occurrenceDate)} />
    <EventDetailRow icon={Clock} label="Horaire" value={getEventTimeLabel(event)} />
    <EventDetailRow icon={MapPin} label="Lieu" value={event.location} />
    <EventDetailRow icon={Users} label="Participants" value={participants(assignees)} />
    <EventDetailRow icon={isPrivateEvent(event) ? Lock : Globe} label="Visibilité" value={visibilityLabels[isPrivateEvent(event) ? 'private' : 'public']} />
  </dl>
);
