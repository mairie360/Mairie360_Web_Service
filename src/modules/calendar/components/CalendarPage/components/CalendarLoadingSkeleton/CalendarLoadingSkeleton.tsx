'use client';

import React from 'react';

import { Skeleton } from '@mairie360/lib-components/primitives';

const paddings = { none: 'p-0', m: 'p-[var(--mairie-space-m)]', l: 'p-[var(--mairie-space-l)]' } as const;

/** Cells of the month skeleton (artifact `calendarPanel` while loading): three weeks, an event bar in some days. */
const MONTH_CELLS = Array.from({ length: 21 }, (_, index) => index);

/**
 * Decorative loading placeholder of a calendar panel: hidden from assistive technologies, the load is
 * announced once by the page's permanent status region (CalendarLoadingStatus). `variant="month"` draws the month
 * grid in skeleton (MAIR-1380, artifact frame `calendrier/mois/chargement`).
 */
export const CalendarLoadingSkeleton = ({ className = '', padding = 'm', variant = 'text' }: { className?: string; padding?: keyof typeof paddings; variant?: 'text' | 'month' }) => (
  <div aria-busy="true" data-calendar-skeleton={variant} className={`${paddings[padding]} ${className}`.trim()}>
    {variant === 'month' ? (
      <div aria-hidden="true" className="calendar-skeleton-month grid grid-cols-7 gap-1.5">
        {MONTH_CELLS.map((cell) => (
          <div key={cell} className="flex min-h-[104px] min-w-0 flex-col gap-1 rounded-[8px] border border-[var(--mairie-border)] bg-[var(--mairie-surface)] p-1.5">
            <Skeleton className="!h-3.5 !w-6" />
            {cell % 4 === 1 && <Skeleton className="!h-[30px] !w-full" />}
          </div>
        ))}
      </div>
    ) : <Skeleton.TextBlock />}
  </div>
);
