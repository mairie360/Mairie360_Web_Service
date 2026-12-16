import React from 'react';
import { Check, X } from 'lucide-react';
import { Button, StatusPill } from '@mairie360/lib-components/primitives';

import type { CalendarEvent, CalendarParticipation } from '@/modules/calendar/components/CalendarPage/calendar-types';
import { useMountedAnnouncement } from './use-mounted-announcement';

/** MAIR-1380 (artifact `RSVP`): the pill of each answer. */
const statePills: Record<CalendarParticipation, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  accepted: { label: 'Je participe', tone: 'success' },
  pending: { label: 'En attente de ma réponse', tone: 'warning' },
  declined: { label: 'Déclinée', tone: 'danger' },
};

interface EventParticipationProps {
  event: CalendarEvent;
  /** A write is in flight: both answers wait for it. */
  busy?: boolean;
  onRespond: (event: CalendarEvent, status: 'accepted' | 'declined') => void;
}

/**
 * MAIR-1122: « Ma participation » block of a meeting's details, for an assigned user (`canRespond`): the current
 * answer, then the buttons to give or change it. MAIR-1380 (artifact `.rsvp-box`): the answer is a pill, and only the
 * buttons that change it are offered (« Je décline » unless declined, « Je participe » unless accepted).
 */
export const EventParticipation = ({ event, busy = false, onRespond }: EventParticipationProps) => {
  const headingId = React.useId();
  const state = event.myParticipation ?? 'pending';
  const pill = statePills[state];
  // The answer is a status: its region exists before its text (RGAA 7.5), so a new answer is announced.
  const announced = useMountedAnnouncement(state);
  // The button just used disappears with the answer it gave: the focus moves to the one left.
  const answered = React.useRef(false);
  const remaining = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!answered.current) return;
    answered.current = false;
    remaining.current?.focus();
  }, [state]);
  if (event.category !== 'meeting' || !event.canRespond) return null;

  const respond = (status: 'accepted' | 'declined') => { answered.current = true; onRespond(event, status); };
  return (
    <section aria-labelledby={headingId} data-participation={state}
      className="calendar-participation flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 rounded-[10px] border border-[var(--mairie-border)] bg-[var(--mairie-surface-raised)] px-3.5 py-3">
      <div className="flex min-w-0 flex-col items-start gap-1">
        <h3 id={headingId} className="text-xs font-normal leading-4 text-[var(--mairie-muted)]">Ma participation</h3>
        <p className="m-0" role="status">
          {announced && <StatusPill size="s" dot tone={pill.tone} label={pill.label} />}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {state !== 'declined' && (
          <Button ref={state === 'accepted' ? remaining : undefined} size="s" variant="outline" tone="neutral" icon={X} label="Je décline"
            disabled={busy} onClick={() => respond('declined')} />
        )}
        {state !== 'accepted' && (
          <Button ref={state === 'declined' ? remaining : undefined} size="s" icon={Check} label="Je participe"
            disabled={busy} onClick={() => respond('accepted')} />
        )}
      </div>
    </section>
  );
};
