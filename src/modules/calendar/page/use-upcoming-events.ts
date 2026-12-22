import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, calendarToday, formatDateForQuery, parseDateInput } from './date-utils';
import { applyEventFilters, type CalendarEventFilters } from './filters';
import { getUpcomingOccurrences, type CalendarOccurrence } from './stats';
import type { CalendarEventItem } from './types';

/**
 * MAIR-1506: « À venir » looks at most 365 days ahead, today included. It is the longest period the BFF reads in one
 * Calendar API call.
 */
export const UPCOMING_HORIZON_DAYS = 365;
const UPCOMING_LIMIT = 3;

/** Events read from the BFF for the days `from`..`to` (ISO, inclusive). */
export type CalendarEventsRead = { from: string; to: string; events: CalendarEventItem[] };
/** `fresh` is false once a refresh made the events outdated: they are still shown while they are read again. */
type KnownEvents = CalendarEventsRead & { fresh: boolean };
export type UpcomingState = 'default' | 'loading' | 'unavailable';

type UpcomingEventsOptions = {
  /** Reads the events of a period. */
  read: (params: { from: string; to: string; signal: AbortSignal }) => Promise<{ events: CalendarEventItem[] }>;
  filters: CalendarEventFilters;
  /** The page has confirmed its own read: an extra read may start. */
  enabled: boolean;
  initial: CalendarEventsRead | null;
};

const covers = (read: CalendarEventsRead, day: string) => read.from <= day && day <= read.to;
const expire = (known: KnownEvents | null) => known && { ...known, fresh: false };

/** The next occurrences within the days that were read: past them, events that were not loaded could come first. */
function occurrencesOf(known: KnownEvents, filters: CalendarEventFilters, now: Date): CalendarOccurrence[] {
  const today = calendarToday(now);
  const days = Math.round((parseDateInput(known.to).getTime() - today.getTime()) / 864e5) + 1;
  return getUpcomingOccurrences(applyEventFilters(known.events, filters), now, today, UPCOMING_LIMIT, days);
}

/**
 * MAIR-1506: the next three occurrences from today, whatever period the page displays.
 * The last displayed month holding today is enough when it has three of them, so most pages read nothing more. When it
 * has fewer, or when no displayed month held today, the whole horizon is read once and kept: navigating and filtering
 * then read nothing. A confirmed write is applied to the kept events, and drops the answer of an earlier read.
 */
export function useUpcomingEvents({ read, filters, enabled, initial }: UpcomingEventsOptions) {
  const now = new Date();
  // An event ended since the last render leaves the list: the result follows the minute.
  const minute = Math.floor(now.getTime() / 60_000);
  const today = formatDateForQuery(calendarToday(now));
  const horizonEnd = formatDateForQuery(addDays(today, UPCOMING_HORIZON_DAYS - 1));

  const [month, setMonth] = useState<KnownEvents | null>(() => initial && covers(initial, today) ? { ...initial, fresh: true } : null);
  const [horizon, setHorizon] = useState<KnownEvents | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const pendingRead = useRef<AbortController | null>(null);

  const { items, missing } = useMemo(() => {
    const instant = new Date(minute * 60_000);
    const inMonth = month && covers(month, today) ? occurrencesOf(month, filters, instant) : [];
    if (month?.fresh && inMonth.length === UPCOMING_LIMIT) return { items: inMonth, missing: false };
    const inHorizon = horizon && covers(horizon, today) ? occurrencesOf(horizon, filters, instant) : [];
    const complete = Boolean(horizon?.fresh) && (inHorizon.length === UPCOMING_LIMIT || horizon!.to >= horizonEnd);
    // Until the horizon is read, what is known is shown: the first occurrences of the final list.
    return { items: complete || inHorizon.length > inMonth.length ? inHorizon : inMonth, missing: !complete };
  }, [month, horizon, filters, minute, today, horizonEnd]);

  // Not aborted by a navigation: the read does not depend on the displayed period.
  useEffect(() => {
    if (!enabled || !missing || failed || pendingRead.current) return;
    const controller = new AbortController();
    pendingRead.current = controller;
    const settle = (apply: () => void) => {
      // A write or a refresh confirmed since then made this answer outdated.
      if (pendingRead.current !== controller) return;
      pendingRead.current = null;
      apply();
    };
    read({ from: today, to: horizonEnd, signal: controller.signal }).then(
      ({ events }) => settle(() => {
        setHorizon({ from: today, to: horizonEnd, events, fresh: true });
        // The horizon is the newer read of the two.
        setMonth(null);
      }),
      () => settle(() => setFailed(true)),
    );
  }, [enabled, missing, failed, read, today, horizonEnd, revision]);

  const cancelRead = useCallback(() => {
    pendingRead.current?.abort();
    pendingRead.current = null;
  }, []);
  useEffect(() => cancelRead, [cancelRead]);

  const restart = useCallback(() => {
    cancelRead();
    setFailed(false);
    setRevision((current) => current + 1);
  }, [cancelRead]);

  /** The page confirmed the events of a displayed period. */
  const confirmPeriod = useCallback((period: CalendarEventsRead) => {
    if (covers(period, formatDateForQuery(calendarToday()))) setMonth({ ...period, fresh: true });
  }, []);

  /** The page reads everything again (« Actualiser », return to the tab). */
  const invalidate = useCallback(() => {
    restart();
    setMonth(expire);
    setHorizon(expire);
  }, [restart]);

  const applyWrite = useCallback((change: (events: CalendarEventItem[]) => CalendarEventItem[]) => {
    restart();
    const apply = (known: KnownEvents | null) => known && { ...known, events: change(known.events) };
    setMonth(apply);
    setHorizon(apply);
  }, [restart]);

  /** A created or changed event: added when it was not known, it may have just entered the period. */
  const eventSaved = useCallback((saved: CalendarEventItem) => applyWrite((events) =>
    events.some((event) => String(event.id) === String(saved.id))
      ? events.map((event) => String(event.id) === String(saved.id) ? { ...event, ...saved } : event)
      : [...events, saved]), [applyWrite]);

  const eventDeleted = useCallback((id: CalendarEventItem['id']) => applyWrite((events) =>
    events.filter((event) => String(event.id) !== String(id))), [applyWrite]);

  const state: UpcomingState = !missing ? 'default' : failed ? 'unavailable' : items.length === 0 ? 'loading' : 'default';
  return { items, state, confirmPeriod, invalidate, eventSaved, eventDeleted };
}
