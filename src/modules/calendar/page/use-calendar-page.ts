import { calendarToday } from './date-utils';
import { subscribePageReturn } from "@mairie360/lib-components/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePageUrlState } from '@/lib/use-page-url-state';
import { calendarUrlSchema } from './page-query';
import { type InitialCalendarPage, CALENDAR_INITIAL_UNAVAILABLE } from '@/modules/calendar/lib/calendar-bootstrap-receipt';
import { createCalendarDataCache } from './data-cache';
import {
  calendarDataFromReceipt,
  createCalendarEvent,
  deleteCalendarEvent,
  formatCalendarApiError,
  loadCalendarEvent,
  updateCalendarEvent,
  updateCalendarEventApproval,
  updateCalendarEventParticipation,
} from "./api";
import {
  buildCreateInitialValues,
  formatDateForQuery,
  getCalendarPeriodRange,
  getNextPeriod,
  getPeriodTitle,
  getPreviousPeriod,
  parseDateInput,
} from "./date-utils";
import { buildStats, countOccurrencesBetween, getUpcomingOccurrences } from "./stats";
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


export function useCalendarPage(initial?: InitialCalendarPage) {
  const [initialReceipt] = useState(() => {
    if (initial?.status !== 'confirmed') return null;
    try { return { query: initial.query, data: calendarDataFromReceipt(initial.data) }; } catch { return null; }
  });
  const seedRange = initialReceipt ? getCalendarPeriodRange(initialReceipt.query.view, initialReceipt.query.date) : null;
  const initialRangeRef = useRef(seedRange ? `${formatDateForQuery(seedRange.from)}:${formatDateForQuery(seedRange.to)}` : null);
  const [view, setViewState] = useState<CalendarViewMode>(initialReceipt?.query.view ?? "month");
  const pageUrl = usePageUrlState(calendarUrlSchema);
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
  const setSelectedEvent = useCallback((event: CalendarEventItem | null) => {
    eventSelectionRevision.current += 1;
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
  const error = mutationError ?? readError;
  const navigationDateRef = useRef(currentDate);
  const peopleRef = useRef(people);
  useEffect(() => { peopleRef.current = people; }, [people]);
  // MAIR-557: the period lists no longer carry the rights, so an opened event is shown at once
  // and completed by its detail read. Only the still-selected event receives that answer.
  const openEvent = useCallback((event: CalendarEventItem) => {
    // Actions come from the detail read only: rights an older list still carries are not shown before it,
    // nor kept when it is refused.
    setSelectedEvent({ ...event, canEdit: undefined, canDelete: undefined, canValidate: undefined });
    const controller = new AbortController();
    eventDetailRef.current = controller;
    const selection = eventSelectionRevision.current;
    const stillSelected = () => !controller.signal.aborted && eventSelectionRevision.current === selection;
    loadCalendarEvent(event.id, peopleRef.current, controller.signal).then((detail) => {
      if (!stillSelected()) return;
      setSelectedEventState((current) =>
        String(current?.id) === String(detail.id) ? { ...current, ...detail } : current,
      );
    }, (detailError: unknown) => {
      if (stillSelected()) setMutationError(formatCalendarApiError(detailError));
    });
  }, [setSelectedEvent]);
  useEffect(() => () => eventDetailRef.current?.abort(), []);
  const [link, setLink] = useState<{ ready: boolean; eventId: string | null }>({
    ready: Boolean(initialReceipt),
    eventId: initialReceipt?.query.eventId ?? null,
  });

  // MAIR-918: statistics of the displayed month, the next three occurrences from now.
  // MAIR-1421 F42: the month statistics read the whole displayed month whatever the view. The week and day views
  // only load their own period, so the month is read apart (`monthEvents`, through the same cache); until it is
  // confirmed, the statistics fall back to the events of the period.
  const statsRange = useMemo(() => getCalendarPeriodRange("month", currentDate), [currentDate]);
  const statsFrom = formatDateForQuery(statsRange.from);
  const statsTo = formatDateForQuery(statsRange.to);
  const [monthEvents, setMonthEvents] = useState<{ range: string; revision: number; events: CalendarEventItem[] } | null>(null);
  const [dataRevision, setDataRevision] = useState(0);
  const statsEvents = view !== "month" && monthEvents?.range === `${statsFrom}:${statsTo}` ? monthEvents.events : events;
  const stats = useMemo(() => buildStats(statsEvents, currentDate, categories), [statsEvents, currentDate, categories]);
  // A confirmed write changes the events of the period and the month alike.
  const updateEvents = useCallback((change: (current: CalendarEventItem[]) => CalendarEventItem[]) => {
    setEvents(change);
    setMonthEvents((current) => (current ? { ...current, events: change(current.events) } : current));
  }, []);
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
  // « À venir » follows the filters, the statistics do not.
  const upcoming = useMemo(() => {
    const now = new Date();
    return getUpcomingOccurrences(filteredEvents, now, calendarToday(now));
  }, [filteredEvents]);
  const periodTitle = useMemo(() => getPeriodTitle(view, currentDate), [currentDate, view]);
  const periodRange = useMemo(
    () => getCalendarPeriodRange(view, currentDate),
    [currentDate, view],
  );
  const rangeFrom = useMemo(() => formatDateForQuery(periodRange.from), [periodRange.from]);
  const rangeTo = useMemo(() => formatDateForQuery(periodRange.to), [periodRange.to]);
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
    selectionFollowsToday.current = !linkedDate;
    navigationDateRef.current = openingDate;
    setCurrentDate(current => formatDateForQuery(current) === formatDateForQuery(openingDate) ? current : openingDate);
    setViewState(pageUrl.state.view as CalendarViewMode);
    if (!linkInitialized.current) {
      setLink({ ready: true, eventId: linkedDate ? params.get("event") || null : null });
      linkInitialized.current = true;
    }
  }, [pageUrl.ready, pageUrl.state.date, pageUrl.state.view]);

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

      try {
        const calendarData = await dataCache.read({
          from: rangeFrom,
          to: rangeTo,
          signal,
        }, refreshContext);

        if (!isCurrent()) return;

        setEvents(calendarData.events);
        setPeople(calendarData.people);
        setCategories(calendarData.categories);
        setServices(calendarData.services);
        setCurrentUser(calendarData.currentUser);
        setReadError(null);
        setConfirmedOnce(true);
        setDataRevision((current) => current + 1);
        cancelPrefetch();
        if (dataCache.canPrefetch() && !mutationInFlight.current && typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
          const browser = window;
          idlePrefetchRef.current = { browser, id: browser.requestIdleCallback(() => {
            idlePrefetchRef.current = null;
            if (!isCurrent() || document.hidden || mutationInFlight.current) return;
            const prefetch = new AbortController();
            prefetchRef.current = prefetch;
            const adjacent = getCalendarPeriodRange(view, getNextPeriod(parseDateInput(rangeFrom), view));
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
    [dataCache, rangeFrom, rangeTo, view, cancelPrefetch],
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

  // MAIR-1421 F42: the week and day views read the displayed month once their period is confirmed (the period read
  // set up the context, so this is a period read, often answered by the cache of the month view). A read in flight is
  // kept while the page reloads its period; a failed period read reads nothing more (the statistics are unavailable).
  const monthReadRef = useRef<{ key: string; controller: AbortController } | null>(null);
  useEffect(() => () => monthReadRef.current?.controller.abort(), []);
  useEffect(() => {
    if (view === "month" || !link.ready || loading || !confirmedOnce || readError) return;
    const range = `${statsFrom}:${statsTo}`;
    const key = `${range}#${dataRevision}`;
    if ((monthEvents?.range === range && monthEvents.revision === dataRevision) || monthReadRef.current?.key === key) return;
    monthReadRef.current?.controller.abort();
    const controller = new AbortController();
    const read = { key, controller };
    monthReadRef.current = read;
    dataCache.read({ from: statsFrom, to: statsTo, signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setMonthEvents({ range, revision: dataRevision, events: data.events });
    }, () => undefined).finally(() => {
      if (monthReadRef.current === read) monthReadRef.current = null;
    });
  }, [view, link.ready, loading, confirmedOnce, readError, statsFrom, statsTo, dataRevision, monthEvents, dataCache]);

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
    if (loading || readError || !link.eventId) return;

    const linkedEvent = events.find((event) => String(event.id) === link.eventId);
    if (linkedEvent) openEvent(linkedEvent);
    setLink({ ready: true, eventId: null });
  }, [readError, events, link.eventId, loading, openEvent]);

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
    selectionFollowsToday.current = false;
    const date = getPreviousPeriod(navigationDateRef.current, view);
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const handleNext = () => {
    selectionFollowsToday.current = false;
    const date = getNextPeriod(navigationDateRef.current, view);
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  // MAIR-893: « Aujourd'hui » brings the current view back to the period holding today.
  const handleToday = () => {
    const date = calendarToday();
    selectionFollowsToday.current = true;
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const handleSelectDate = (date: Date) => {
    selectionFollowsToday.current = false;
    navigationDateRef.current = date;
    setCurrentDate(date);
    pageUrl.update({ date: formatDateForQuery(date) });
  };

  const setView = (next: CalendarViewMode) => {
    setViewState(next);
    pageUrl.update({ view: next, date: formatDateForQuery(navigationDateRef.current) });
  };

  // A date range outside the displayed period moves the view to it, which reads that period from the BFF.
  const setFilters = (patch: Partial<CalendarEventFilters>) => {
    const next = { ...filters, ...patch };
    if (next.from && next.to && next.from > next.to) [next.from, next.to] = [next.to, next.from];
    const urlPatch = calendarFiltersToUrl(next);
    const outside = 'from' in patch || 'to' in patch ? filterRangeOutsidePeriod(next, rangeFrom, rangeTo) : null;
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
      updateEvents((currentEvents) => [...currentEvents, createdEvent]);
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

  const handleEventClick = (event: unknown) => {
    setFeedback(null);
    setMutationError(null);
    openEvent(event as CalendarEventItem);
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
      updateEvents((currentEvents) =>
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
      updateEvents((currentEvents) =>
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
      updateEvents((currentEvents) =>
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
      updateEvents((currentEvents) =>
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
    setCreateModalOpen,
    setSelectedEvent,
    setView,
    searchQuery,
    services,
    saving,
    setSearchQuery,
    feedback,
    dismissFeedback,
    stats,
    upcoming,
    view,
  };
}
