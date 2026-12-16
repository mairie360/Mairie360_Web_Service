import React from 'react';

import { Skeleton } from '@mairie360/lib-components/primitives';

/**
 * Decorative loading placeholder of a calendar panel: hidden from assistive technologies, the load is
 * announced once by the page's permanent status region (CalendarLoadingStatus).
 */
const paddings = { none: 'p-0', m: 'p-[var(--mairie-space-m)]', l: 'p-[var(--mairie-space-l)]' } as const;

export const CalendarLoadingSkeleton = ({ className = '', padding = 'm' }: { className?: string; padding?: keyof typeof paddings }) => (
  <div aria-busy="true" data-calendar-skeleton="" className={`${paddings[padding]} ${className}`.trim()}>
    <Skeleton.TextBlock />
  </div>
);
