import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from '@mairie360/lib-components/primitives';

import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';

/**
 * One fact of an event, « Non renseigné » when missing. MAIR-1380 (artifact `.fact`): a 36 px icon chip on the accent
 * surface, the label in 12 px muted text above the value in 14 px.
 */
export const EventDetailRow = ({ icon, label, value, className = '' }: { icon: LucideIcon; label: React.ReactNode; value?: React.ReactNode; className?: string }) => (
  // A `dl` group holds only its `dt` and `dd` (RGAA 9.3): the chip sits in the term, placed beside both.
  <div className={joinClasses('calendar-fact relative flex min-h-9 flex-col justify-center pl-12', className)}>
    <dt className="text-xs leading-4 text-[var(--mairie-muted)]">
      <span aria-hidden="true" className="calendar-fact-icon absolute left-0 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-[10px] bg-[var(--mairie-accent-surface)] text-[var(--mairie-accent)]">
        <Icon icon={icon} size="s" />
      </span>
      {label}
    </dt>
    <dd className="m-0 min-w-0 whitespace-normal break-words text-sm leading-5 text-[var(--mairie-text)]">{value || 'Non renseigné'}</dd>
  </div>
);
