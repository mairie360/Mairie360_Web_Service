import { calendarToday } from './date-utils';
import { getEventOccurrenceStartDate } from '@/modules/calendar/components/CalendarPage/calendar-date';
import { subscribePageReturn } from "@mairie360/lib-components/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePageUrlState } from '@/lib/use-page-url-state';
import { calendarUrlSchema, dropLinkedEventFromUrl } from './page-query';
import { type InitialCalendarPage, CALENDAR_INITIAL_UNAVAILABLE } from '@/modules/calendar/lib/calendar-bootstrap-receipt';
import { createCalendarDataCache } from './data-cache';
import {
  calendarDataFromReceipt,
  createCalendarEvent,
  deleteCalendarEvent,
  formatCalendarApiError,
  isCalendarEventGone,
  loadCalendarEvent,
  updateCalendarEvent,
  updateCalendarEventApproval,
  updateCalendarEventParticipation,
} from "./api";
import {
  buildCreateInitialValues,
  addMonths,
  formatDateForQuery,
  getCalendarPeriodRange,
  getCalendarReadRange,
  getNextPeriod,
  getPeriodTitle,
  getPreviousPeriod,
  parseDateInput,
} from "./date-utils";
import { buildStats, countOccurrencesBetween } from "./stats";
import { useUpcomingEvents } from "./use-upcoming-events";
import { applyEventSearch } from "./search";
import { readPageUrlState } from "@/lib/page-url-state";
import {
  applyEventFilters,
  calendarFilterUrlSchema,
  calendarFiltersToUrl,
  countActiveFilters,
  emptyCalendarFilters,
  filterRangeOutsidePeriod,
  readCalendarFilters,
  type CalendarEventFilters,
} from "./filters";
import type { CalendarReferenceOption } from "./api";
import type {
  CalendarAssignee,
  CalendarEventItem,
  CalendarViewMode,
  CreateCalendarEventValues,
} from "./types";

function calendarDateFromLink(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = parseDateInput(value);
  return formatDateForQuery(date) === value ? date : null;
}

/** MAIR-1513: a link (notification, search, message) to an event that was deleted, or that this agent may no longer read. */
export const LINKED_EVENT_GONE = "Cet événement n’existe plus ou ne vous est plus accessible.";

export function useCalendarPage(initial?: InitialCalendarPage) {
  const [initialReceipt] = useState(() => {
    if (initial?.status !== 'confirmed') return null;
    try { return { query: initial.query, data: calendarDataFromReceipt(initial.data) }; } catch { return null; }
  });
  const seedRange = initialReceipt ? getCalendarReadRange(initialReceipt.query.date) : null;
  const initialRangeRef = useRef(seedRange ? `${formatDateForQuery(seedRange.from)}:${formatDateForQuery(seedRange.to)}` : null);
  const [view, setViewState] = useState<CalendarViewMode>(initialReceipt?.query.view ?? "month");
  const pageUrl = usePageUrlState(calendarUrlSchema);
  const { update: updatePageUrl } = pageUrl;
  const [dataCache] = useState(() => createCalendarDataCache({ initial: initialReceipt && seedRange ? { params: { from: formatDateForQuery(seedRange.from), to: formatDateForQuery(seedRange.to) }, value: initialReceipt.data } : undefined }));
  const prefetchRef = useRef<AbortController | null>(null);
  const linkInitialized = useRef(Boolean(initialReceipt));
  const [currentDate, setCurrentDate] = useState<Date>(() => initialReceipt ? parseDateInput(initialReceipt.query.date) : calendarToday());
  // The period title, schedule, statistics and creation default share one date.
  const selectedDate = currentDate;
  const selectionFollowsToday = useRef(!initialReceipt?.query.linkedDate);
  const [events, setEvents] = useState<CalendarEventItem[]>(initialReceipt?.data.events ?? []);
  const [people, setPeople] = useState<CalendarAssignee[]>(initialReceipt?.data.people ?? []);
  const [categories, setCategories] = useState<CalendarReferenceOption[]>(initialReceipt?.data.categories ?? []);
  const [services, setServices] = useState<CalendarReferenceOption[]>(initialReceipt?.data.services ?? []);
  const [currentUser, setCurrentUser] = useState(initialReceipt?.data.currentUser);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createInitialValues, setCreateInitialValues] = useState(() =>
    buildCreateInitialValues(currentDate),
  );
  const [selectedEvent, setSelectedEventState] = useState<CalendarEventItem | null>(null);
  const eventSelectionRevision = useRef(0);
  const eventDetailRef = useRef<AbortController | null>(null);
  // The day the opened event was clicked on (start of its occurrence): the series keeps its own start in `date`.
  const [selectedOccurrence, setSelectedOccurrence] = useState<Date | null>(null);
  const setSelectedEvent = useCallback((event: CalendarEventItem | null) => {
    eventSelectionRevision.current += 1;
    setSelectedOccurrence(null);
    // Closing or switching events cancels the previous detail read (MAIR-557).
    eventDetailRef.current?.abort();
    setSelectedEventState(event);
  }, []);
  const [loading, setLoading] = useState(!initialReceipt);
  // MAIR-911: the panels show skeletons until a first read is confirmed and while an explicit
  // refresh (« Actualiser », « Réessayer ») runs; a period change keeps the grid in place.
  const [confirmedOnce, setConfirmedOnce] = useState(Boolean(initialReceipt));
  const [refreshing, setRefreshing] = useState(false);
  const calendarReadRevision = useRef(0);
  const preserveConfirmedMutation = () => {
    // A read started before this confirmation can only describe older data.
    initialRangeRef.current = null;
    calendarReadRevision.current += 1;
    dataCache.invalidate();
    prefetchRef.current?.abort();
    eventDetailRef.current?.abort();
    setLoading(false);
  };
  const [saving, setSaving] = useState(false);
  const mutationInFlight = useRef(false);
  // Reads and writes have independent outcomes: a successful bootstrap cannot
  // acknowledge a refused save, and opening a form cannot repair a failed read.
  const [readError, setReadError] = useState<string | null>(initial?.status === 'unavailable' ? initial.message : initial && !initialReceipt ? CALENDAR_INITIAL_UNAVAILABLE : null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const dismissFeedback = useCallback(() => setFeedback(null), []);
  // Something the agent must know that is neither a success nor a failure of the page.
  const [notice, setNotice] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const error = mutationError ?? readError;
  const navigationDateRef = useRef(currentDate);
  const peopleRef = useRef(people);
  useEffect(() => { peopleRef.current = people; }, [people]);
  // MAIR-557: the period lists no longer carry the rights, so an opened event is shown at once
  // and completed by its detail read. Only the still-selected event receives that answer.
  const openEvent = useCallback((event: CalendarEventItem, day?: Date) => {
    // Actions come from the detail read only: rights an older list still carries are not shown before it,
    // nor kept when it is refused.
    setSelectedEvent({ ...event, canEdit: undefined, canDelete: undefined, canValidate: undefined });
    setSelectedOccurrence(day ? getEventOccurrenceStartDate(event, day) : null);
    const controller = new AbortController();
    eventDetailRef.current = controller;
    const selection = eventSelectionRevision.current;
    const stillSelected = () => !controller.signal.aborted && eventSelectionRevision.current === selection;
    loadCalendarEvent(event.id, peopleRef.current, controller.signal).then((detail) => {
      if (!stillSelected()) return;
      setSelectedEventState((current) =>
        String(current?.id) === String(detail.id) ? { ...current, ...detail } : current,
      );
      // The detail may move the series dates or its recurrence: resolve the clicked day again against it.
      if (day) setSelectedOccurrence(getEventOccurrenceStartDate({ ...event, ...detail }, day));
    }, (detailError: unknown) => {
      if (stillSelected()) setMutationError(formatCalendarApiError(detailError));
    });
  }, [setSelectedEvent]);
  useEffect(() => () => eventDetailRef.current?.abort(), []);
  const [link, setLink] = useState<{ ready: boolean; eventId: string | null }>({
    ready: Boolean(initialReceipt),
    eventId: initialReceipt?.query.eventId ?? null,
  });
  // MAIR-1513: the read by id of a linked event that the loaded period does not hold.
  const linkedReadRef = useRef<AbortController | null>(null);
  const cancelLinkedRead = useCallback(() => {
    linkedReadRef.current?.abort();
    linkedReadRef.current = null;
  }, []);
  useEffect(() => cancelLinkedRead, [cancelLinkedRead]);
  /** The link is used once: answered, or given up because the agent went elsewhere (a late answer is then ignored). */
  const endLink = useCallback(() => {
    cancelLinkedRead();
    setLink((current) => current.eventId === null ? current : { ...current, eventId: null });
    // Left in the address, the event would open again on a reload after the agent browsed to another period.
    dropLinkedEventFromUrl();
  }, [cancelLinkedRead]);

  // MAIR-918: statistics of the displayed month.
  const stats = useMemo(() => buildStats(events, currentDate, categories), [events, currentDate, categories]);
  // MAIR-935: the top-bar search dims, in the three views, the events whose title and location do not match.
  const [searchQuery, setSearchQuery] = useState('');
  // The filters (date range, types, service) live in the URL and hide what does not match; the search then dims.
  const filters = useMemo(
    () => readCalendarFilters(pageUrl.state, categories, services),
    [pageUrl.state, categories, services],
  );
  const activeFilterCount = countActiveFilters(filters);
  const filteredEvents = useMemo(() => applyEventFilters(events, filters), [events, filters]);
  const displayedEvents = useMemo(() => applyEventSearch(filteredEvents, searchQuery), [filteredEvents, searchQuery]);
  // « À venir » follows the filters, the statistics do not. MAIR-1506: it does not follow the displayed period.
  const upcoming = useUpcomingEvents({
    read: dataCache.read,
    filters,
    enabled: link.ready && confirmedOnce && !loading && !readError,
    initial: initialReceipt && seedRange
      ? { from: formatDateForQuery(seedRange.from), to: formatDateForQuery(seedRange.to), events: initialReceipt.data.events }
      : null,
  });
  const { confirmPeriod: confirmUpcomingPeriod, invalidate: invalidateUpcoming } = upcoming;
  const periodTitle = useMemo(() => getPeriodTitle(view, currentDate), [currentDate, view]);
  const periodRange = useMemo(
    () => getCalendarPeriodRange(view, currentDate),
    [currentDate, view],
  );
  // MAIR-1380: the read covers the month grid of the date in every view (see getCalendarReadRange).
  const readRange = useMemo(() => getCalendarReadRange(currentDate), [currentDate]);
  const rangeFrom = useMemo(() => formatDateForQuery(readRange.from), [readRange.from]);
  const rangeTo = useMemo(() => formatDateForQuery(readRange.to), [readRange.to]);
  const readMonth = formatDateForQuery(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1));
  const filterCounts = useMemo(() => ({
    shown: countOccurrencesBetween(filteredEvents, periodRange.from, periodRange.to),
    total: countOccurrencesBetween(events, periodRange.from, periodRange.to),
  }), [events, filteredEvents, periodRange.from, periodRange.to]);
  // Nothing of the displayed period passes the filters: the views show the empty state instead of the grid.
  const noMatchingEvents = activeFilterCount > 0 && filterCounts.shown === 0;

  useEffect(() => {
    if (!pageUrl.ready) return;
    const params = new URLSearchParams(
      typeof window === "undefined" ? "" : window.location.search,
    );
    let linkedDate = calendarDateFromLink(pageUrl.state.date || null);
    if (!linkInitialized.current) {
      // A link whose filter range does not overlap its period opens on the range.
      const opening = linkedDate ?? calendarToday();
      const period = getCalendarPeriodRange(pageUrl.state.view as CalendarViewMode, opening);
      const outside = filterRangeOutsidePeriod(readCalendarFilters(readPageUrlState(params.toString(), calendarFilterUrlSchema)), formatDateForQuery(period.from), formatDateForQuery(period.to));
      if (outside) linkedDate = parseDateInput(outside);
    }
    // Date-dependent UI stays hidden until this browser-local initialization.
    // A server process/module date must not leak into the hydration markup.
    const openingDate = linkedDate ?? calendarToday();
    // Back or forward to another day: the page's own navigation has already updated the reference.
    if (linkInitialized.current && formatDateForQuery(openingDate) !== formatDateForQuery(navigationDateRef.current)) endLink();
    selectionFollowsToday.current = !linkedDate;
    navigationDateRef.current = openingDate;
    setCurrentDate(current => formatDateForQuery(current) === formatDateForQuery(openingDate) ? current : openingDate);
    setViewState(pageUrl.state.view as CalendarViewMode);
    if (!linkInitialized.current) {
      setLink({ ready: true, eventId: linkedDate ? params.get("event") || null : null });
      linkInitialized.current = true;
    }
  }, [pageUrl.ready, pageUrl.state.date, pageUrl.state.view, endLink]);

  const idlePrefetchRef = useRef<{ browser: Window; id: number } | null>(null);
  const cancelPrefetch = useCallback(() => {
    prefetchRef.current?.abort();
    if (idlePrefetchRef.current) { idlePrefetchRef.current.browser.cancelIdleCallback(idlePrefetchRef.current.id); idlePrefetchRef.current = null; }
  }, []);


  const loadData = useCallback(
    async (signal?: AbortSignal, refreshContext = false) => {
      initialRangeRef.current = null;
      const revision = ++calendarReadRevision.current;
      const isCurrent = () => !signal?.aborted && calendarReadRevision.current === revision;
      setLoading(true);
      if (refreshContext) invalidateUpcoming();

      try {
        const calendarData = await dataCache.read({
          from: rangeFrom,
          to: rangeTo,
          signal,
        }, refreshContext);

        if (!isCurrent()) return;

        setEvents(calendarData.events);
        confirmUpcomingPeriod({ from: rangeFrom, to: rangeTo, events: calendarData.events });
        setPeople(calendarData.people);
        setCategories(calendarData.categories);
        setServices(calendarData.services);
        setCurrentUser(calendarData.currentUser);
        setReadError(null);
        setConfirmedOnce(true);
        cancelPrefetch();
        if (dataCache.canPrefetch() && !mutationInFlight.current && typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
          const browser = window;
          idlePrefetchRef.current = { browser, id: browser.requestIdleCallback(() => {
            idlePrefetchRef.current = null;
            if (!isCurrent() || document.hidden || mutationInFlight.current) return;
            const prefetch = new AbortController();
            prefetchRef.current = prefetch;
            const adjacent = getCalendarReadRange(addMonths(parseDateInput(readMonth), 1));
            void dataCache.read({ from: formatDateForQuery(adjacent.from), to: formatDateForQuery(adjacent.to), signal: prefetch.signal }).catch(() => undefined);
          }, { timeout: 1_000 }) };
        }
      } catch (loadError) {
        if (
          !isCurrent() ||
          (loadError instanceof Error && loadError.name === "AbortError")
        ) {
          return;
        }

        setReadError(formatCalendarApiError(loadError));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [dataCache, rangeFrom, rangeTo, readMonth, cancelPrefetch, confirmUpcomingPeriod, invalidateUpcoming],
  );

  useEffect(() => {
    if (!link.ready) return;
    if (initialRangeRef.current !== null) {
      if (initialRangeRef.current === `${rangeFrom}:${rangeTo}`) return;
      initialRangeRef.current = null;
    }

    const controller = new AbortController();
    void loadData(controller.signal);

    return () => controller.abort();
  }, [link.ready, loadData, rangeFrom, rangeTo]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const page = document;
    const controller = new AbortController();
    const refresh = () => { if (link.ready && !page.hidden && !mutationInFlight.current) void loadData(controller.signal, true); };
    const unsubscribe = subscribePageReturn(refresh);
    return () => { controller.abort(); unsubscribe(); };
  }, [link.ready, loadData]);
  const cacheLifetimeRef = useRef(0);
  useEffect(() => {
    const lifetime = ++cacheLifetimeRef.current;
    return () => {
      cancelPrefetch();
      // StrictMode immediately starts the same lifetime again; only a disposed page clears its cache.
      queueMicrotask(() => { if (cacheLifetimeRef.current === lifetime) dataCache.clear(); });
    };
  }, [dataCache, cancelPrefetch]);

  useEffect(() => {
    // A refresh of the page while the linked event is being read must not read it twice.
    if (loading || readError || !link.eventId || linkedReadRef.current) return;

    // The event may have been moved since the link was made: the calendar then goes to its real date.
    const showDayOf = (event: CalendarEventItem) => {
      if (getEventOccurrenceStartDate(event, navigationDateRef.current)) return;
      const date = parseDateInput(event.date);
      if (Number.isNaN(date.getTime())) return;
      selectionFollowsToday.current = false;
      navigationDateRef.current = date;
      setCurrentDate(date);
      updatePageUrl({ date: formatDateForQuery(date) }, 'replace');
    };

    const linkedEvent = events.find((event) => String(event.id) === link.eventId);
    if (linkedEvent) {
      endLink();
      showDayOf(linkedEvent);
      openEvent(linkedEvent, navigationDateRef.current);
      return;
    }

    const controller = new AbortController();
    linkedReadRef.current = controller;
    loadCalendarEvent(link.eventId, peopleRef.current, controller.signal).then((detail) => {
      if (controller.signal.aborted) return;
      endLink();
      showDayOf(detail);
      // This is the detail read, rights included: `openEvent` would ask for it again.
      setSelectedEvent(detail);
      setSelectedOccurrence(getEventOccurrenceStartDate(detail, navigationDateRef.current));
    }, (linkError: unknown) => {
      if (controller.signal.aborted) return;
      endLink();
      if (isCalendarEventGone(linkError)) setNotice(LINKED_EVENT_GONE);
      else setMutationError(formatCalendarApiError(linkError));
    });
  }, [readError, events, link.eventId, loading, openEvent, endLink, setSelectedEvent, updatePageUrl]);

  // Each refresh takes a token: only the latest one clears `refreshing`, so an earlier refresh that ends while a
  // newer one still loads cannot hide its skeletons.
  const refreshRevision = useRef(0);
  const refreshData = useCallback(async () => {
    const token = ++refreshRevision.current;
    setRefreshing(true);
    try { await loadData(undefined, true); } finally {
      if (refreshRevision.current === token) setRefreshing(false);
    }
  }, [loadData]);

  const handlePrevious = () => {
    endLink();
    selectionFollowsToday.current = false;
    const date = getPreviousPeriod(navigationDateRef.current, view);
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const handleNext = () => {
    endLink();
    selectionFollowsToday.current = false;
    const date = getNextPeriod(navigationDateRef.current, view);
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  // MAIR-893: « Aujourd'hui » brings the current view back to the period holding today.
  const handleToday = () => {
    endLink();
    const date = calendarToday();
    selectionFollowsToday.current = true;
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const handleSelectDate = (date: Date) => {
    endLink();
    selectionFollowsToday.current = false;
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const setView = (next: CalendarViewMode) => {
    endLink();
    setViewState(next);
    pageUrl.update({ view: next, date: formatDateForQuery(navigationDateRef.current) });
  };

  // A date range outside the displayed period moves the view to it, which reads that period from the BFF.
  const setFilters = (patch: Partial<CalendarEventFilters>) => {
    endLink();
    const next = { ...filters, ...patch };
    if (next.from && next.to && next.from > next.to) [next.from, next.to] = [next.to, next.from];
    const urlPatch = calendarFiltersToUrl(next);
    const outside = 'from' in patch || 'to' in patch ? filterRangeOutsidePeriod(next, formatDateForQuery(periodRange.from), formatDateForQuery(periodRange.to)) : null;
    if (outside) {
      const date = parseDateInput(outside);
      selectionFollowsToday.current = false;
      navigationDateRef.current = date;
      setCurrentDate(date);
      urlPatch.date = outside;
    }
    pageUrl.update(urlPatch, 'replace');
  };
  const clearFilters = () => setFilters(emptyCalendarFilters);

  // MAIR-1123: « +N » of the week view opens the Day view on the day of the group.
  const handleShowDay = (date: Date) => {
    handleSelectDate(date);
    setView("day");
  };

  const openCreateModal = (date?: Date, startTime = "09:00") => {
    if (!link.ready) return;
    endLink();
    setFeedback(null);
    // Refresh an implicit "today" when a tab crosses midnight, but never
    // overwrite a deliberately selected date, deep link or time slot.
    const creationDate = date ?? (selectionFollowsToday.current ? calendarToday() : selectedDate);
    setMutationError(null);
    setCreateInitialValues(buildCreateInitialValues(creationDate, startTime));
    setCreateModalOpen(true);
  };

  const handleSelectSlot = (date: Date, time: string) => {
    handleSelectDate(date);
    openCreateModal(date, time);
  };

  const handleCreateEvent = async (values: CreateCalendarEventValues) => {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;

    setSaving(true);
    setMutationError(null);
    setFeedback(null);

    try {
      const createdEvent = await createCalendarEvent(values, people);

      preserveConfirmedMutation();
      setEvents((currentEvents) => [...currentEvents, createdEvent]);
      upcoming.eventSaved(createdEvent);
      if (createdEvent.id !== undefined && String(createdEvent.id).trim()) setFeedback("Événement créé");
      setCreateModalOpen(false);
      selectionFollowsToday.current = false;
      setCurrentDate(parseDateInput(createdEvent.date));
      pageUrl.update({ date: formatDateForQuery(parseDateInput(createdEvent.date)) });
    } catch (createError) {
      setMutationError(formatCalendarApiError(createError));
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  };

  const handleEventClick = (event: unknown, day?: Date) => {
    endLink();
    setFeedback(null);
    setMutationError(null);
    openEvent(event as CalendarEventItem, day);
  };

  const handleSaveEvent = async (updatedEventPayload: unknown) => {
    if (mutationInFlight.current) return false;
    mutationInFlight.current = true;

    const updatedEvent = updatedEventPayload as CalendarEventItem;
    const selection = eventSelectionRevision.current;

    setSaving(true);
    setMutationError(null);
    setFeedback(null);

    try {
      const savedEvent = await updateCalendarEvent(updatedEvent, people);

      preserveConfirmedMutation();
      upcoming.eventSaved(savedEvent);
      setEvents((currentEvents) =>
        currentEvents.map((event) =>
          String(event.id) === String(savedEvent.id)
            ? { ...event, ...savedEvent }
            : event,
        ),
      );
      if (String(savedEvent.id) === String(updatedEvent.id)) setFeedback("Événement modifié");
      const selectionUnchanged = eventSelectionRevision.current === selection;
      if (selectionUnchanged) {
        setSelectedEventState((current) =>
          String(current?.id) === String(updatedEvent.id) ? null : current,
        );
        // MAIR-926 C6: like a creation, the calendar moves to the date of the saved event.
        const savedDate = parseDateInput(savedEvent.date);
        if (!Number.isNaN(savedDate.getTime())) {
          selectionFollowsToday.current = false;
          setCurrentDate(savedDate);
          pageUrl.update({ date: formatDateForQuery(savedDate) });
        }
      }
      // A reopened or different form must not exit editing because an earlier
      // form's write completed; the official event list still receives the result.
      return selectionUnchanged;
    } catch (saveError) {
      setMutationError(formatCalendarApiError(saveError));
      return false;
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  };

  // MAIR-931: called once the deletion is confirmed; resolves whether the event is gone.
  const handleDeleteEvent = async (eventToDelete: CalendarEventItem) => {
    if (mutationInFlight.current) return false;
    mutationInFlight.current = true;

    setSaving(true);
    setMutationError(null);
    setFeedback(null);

    try {
      await deleteCalendarEvent(eventToDelete.id);
      preserveConfirmedMutation();
      upcoming.eventDeleted(eventToDelete.id);
      setEvents((currentEvents) =>
        currentEvents.filter((event) => String(event.id) !== String(eventToDelete.id)),
      );
      setFeedback("Événement supprimé");
      // A reopened copy of the deleted event is no longer official either.
      // Never close a different event selected in the meantime.
      setSelectedEventState((current) =>
        String(current?.id) === String(eventToDelete.id) ? null : current,
      );
      return true;
    } catch (deleteError) {
      setMutationError(`Suppression impossible — ${formatCalendarApiError(deleteError)}`);
      return false;
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  };

  const handleValidateEvent = async (
    eventToValidate: CalendarEventItem,
    approvalStatus: "approved" | "rejected",
  ) => {
    // Simple garde d'affichage : le BFF reste seul juge du droit de valider (403 sinon).
    if (mutationInFlight.current || !eventToValidate.canValidate) return;
    mutationInFlight.current = true;
    const selection = eventSelectionRevision.current;

    setSaving(true);
    setMutationError(null);
    setFeedback(null);

    try {
      const savedEvent = await updateCalendarEventApproval(
        eventToValidate.id,
        approvalStatus,
        people,
      );

      preserveConfirmedMutation();
      upcoming.eventSaved(savedEvent);
      setEvents((currentEvents) =>
        currentEvents.map((event) =>
          String(event.id) === String(savedEvent.id) ? savedEvent : event,
        ),
      );
      if (String(savedEvent.id) === String(eventToValidate.id) && savedEvent.approvalStatus === approvalStatus) {
        setFeedback(`Événement « ${savedEvent.title} » ${approvalStatus === 'approved' ? 'approuvé' : 'refusé'}.`);
      }
      if (eventSelectionRevision.current === selection) {
        setSelectedEventState((current) =>
          String(current?.id) === String(eventToValidate.id) ? savedEvent : current,
        );
      }
    } catch (validationError) {
      setMutationError(formatCalendarApiError(validationError));
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  };

  // MAIR-1122: the current user's answer to a meeting. The saved event replaces the shown one at once; a refused
  // answer is an error toast and leaves the previous state.
  const handleRespond = async (eventToAnswer: CalendarEventItem, status: "accepted" | "declined") => {
    // Display guard only: the BFF decides who may answer (403 otherwise).
    if (mutationInFlight.current || !eventToAnswer.canRespond) return;
    mutationInFlight.current = true;
    const selection = eventSelectionRevision.current;

    setSaving(true);
    setMutationError(null);
    setFeedback(null);

    try {
      const savedEvent = await updateCalendarEventParticipation(eventToAnswer.id, status, people);
      preserveConfirmedMutation();
      upcoming.eventSaved(savedEvent);
      setEvents((currentEvents) =>
        currentEvents.map((event) => (String(event.id) === String(savedEvent.id) ? savedEvent : event)),
      );
      setFeedback("Réponse envoyée");
      if (eventSelectionRevision.current === selection) {
        setSelectedEventState((current) =>
          String(current?.id) === String(eventToAnswer.id) ? savedEvent : current,
        );
      }
    } catch (answerError) {
      setMutationError(formatCalendarApiError(answerError));
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  };

  return {
    activeFilterCount,
    categories,
    clearFilters,
    filterCounts,
    filters,
    noMatchingEvents,
    setFilters,
    createInitialValues,
    createModalOpen,
    currentDate,
    currentUser,
    displayedEvents,
    error,
    events,
    handleDeleteEvent,
    handleCreateEvent,
    handleEventClick,
    handleNext,
    handlePrevious,
    handleSaveEvent,
    handleSelectDate,
    handleShowDay,
    handleRespond,
    handleSelectSlot,
    handleToday,
    handleValidateEvent,
    loading,
    mutationError,
    openCreateModal,
    people,
    periodTitle,
    refreshData,
    panelsLoading: loading && (refreshing || !confirmedOnce),
    ready: link.ready,
    readError,
    selectedDate,
    selectedEvent,
    selectedOccurrence,
    setCreateModalOpen,
    setSelectedEvent,
    setView,
    searchQuery,
    services,
    saving,
    setSearchQuery,
    feedback,
    dismissFeedback,
    notice,
    dismissNotice,
    stats,
    upcoming: upcoming.items,
    upcomingState: upcoming.state,
    view,
  };
}
