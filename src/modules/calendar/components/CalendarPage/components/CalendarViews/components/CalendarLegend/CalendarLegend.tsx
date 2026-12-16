import React from 'react';

import { getEventColor } from '@/modules/calendar/page/constants';
import type { CalendarParticipation } from '@/modules/calendar/components/CalendarPage/calendar-types';
import { joinClasses } from '@/modules/calendar/components/CalendarPage/calendar-style';

interface CalendarLegendProps {
  className?: string;
}

/** MAIR-1122: the looks of a meeting by the current user's answer. */
const participationStates: { label: string; value: CalendarParticipation }[] = [
  { label: 'Je participe', value: 'accepted' },
  { label: 'En attente de ma réponse', value: 'pending' },
  { label: 'Déclinée', value: 'declined' },
];

/**
 * Legend under the calendar (mockup `Écran/Mois`): « Réunions : » then the looks of a meeting by the current user's
 * answer, painted with the very classes of the event pills (`getEventColor`), so it always shows the
 * looks of the grid. The categories are named by the statistics and the badges of « À venir ».
 */
export const CalendarLegend = ({ className }: CalendarLegendProps) => (
  // MAIR-1380 (artifact `.legend`): 14 px muted text, 28 × 14 px swatches with the radius of the pills.
  <div className={joinClasses('calendar-legend flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[var(--mairie-muted)]', className)}>
    <span id="calendar-legend-title">Réunions :</span>
    <ul aria-labelledby="calendar-legend-title" className="flex flex-wrap gap-x-4 gap-y-2">
      {participationStates.map(({ label, value }) => (
        <li key={value} className="flex items-center gap-1.5" data-participation={value}>
          <span
            aria-hidden="true"
            className={joinClasses('calendar-legend-swatch inline-block h-3.5 w-7 rounded-[6px]', getEventColor('meeting', value))}
          />
          {label}
        </li>
      ))}
    </ul>
  </div>
);
