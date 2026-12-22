import { civilDateInZone } from '@mairie360/lib-components/shared';
import type { CalendarDateInput, CalendarViewMode } from "./types";

export function parseDateInput(date: CalendarDateInput = calendarToday()) {
  if (date instanceof Date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  const normalizedDate = date.trim();
  const serverDateMatch = normalizedDate.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (serverDateMatch) {
    const [, day, month, year] = serverDateMatch;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  const isoDateMatch = normalizedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    const [, year, month, day] = isoDateMatch;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  const parsedDate = new Date(normalizedDate);
  if (Number.isNaN(parsedDate.valueOf())) return parsedDate;
  const [year, month, day] = civilDateInZone(parsedDate).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date: CalendarDateInput, amount: number) {
  const nextDate = parseDateInput(date);
  nextDate.setDate(nextDate.getDate() + amount);
  return nextDate;
}

export function addMonths(date: CalendarDateInput, amount: number) {
  const parsedDate = parseDateInput(date);
  return new Date(parsedDate.getFullYear(), parsedDate.getMonth() + amount, 1);
}

export function formatDateForServer(date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);
  const day = `${parsedDate.getDate()}`.padStart(2, "0");
  const month = `${parsedDate.getMonth() + 1}`.padStart(2, "0");
  const year = parsedDate.getFullYear();
  return `${day}-${month}-${year}`;
}

export function formatDateForQuery(date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);
  const day = `${parsedDate.getDate()}`.padStart(2, "0");
  const month = `${parsedDate.getMonth() + 1}`.padStart(2, "0");
  const year = parsedDate.getFullYear();
  return `${year}-${month}-${day}`;
}

export function formatMonthYear(date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(parsedDate);
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${parsedDate.getFullYear()}`;
}

export function formatFullDate(date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsedDate);
}

export function startOfWeek(date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);
  const day = parsedDate.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(parsedDate, diff);
}

export function endOfWeek(date: CalendarDateInput) {
  return addDays(startOfWeek(date), 6);
}

export function getCalendarPeriodRange(view: CalendarViewMode, date: CalendarDateInput) {
  const parsedDate = parseDateInput(date);

  if (view === "week") {
    return {
      from: startOfWeek(parsedDate),
      to: endOfWeek(parsedDate),
    };
  }

  if (view === "day") {
    return {
      from: parsedDate,
      to: parsedDate,
    };
  }

  const monthStart = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), 1);
  const monthEnd = new Date(parsedDate.getFullYear(), parsedDate.getMonth() + 1, 0);

  return {
    from: startOfWeek(monthStart),
    to: endOfWeek(monthEnd),
  };
}

/**
 * MAIR-1380: the days the page reads for a date, whatever the view — the month grid holding it. The week and the day
 * of a date lie in it, so the statistics of the month do not change with the view, and changing view within a month
 * reads nothing. « À venir » has its own period (MAIR-1506, `use-upcoming-events.ts`).
 */
export function getCalendarReadRange(date: CalendarDateInput) {
  return getCalendarPeriodRange("month", date);
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("fr-FR") + text.slice(1);
const dayMonth = (date: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(date);

/**
 * MAIR-893: title of the calendar panel, as in the mockup — « Novembre 2026 », « 9 – 15 novembre 2026 »
 * (« 30 novembre – 6 décembre 2026 », « 28 décembre 2026 – 3 janvier 2027 » across months and years),
 * « Jeudi 12 novembre 2026 ».
 */
export function getPeriodTitle(view: CalendarViewMode, date: CalendarDateInput) {
  if (view === "week") {
    const start = startOfWeek(date);
    const end = endOfWeek(date);
    if (start.getFullYear() !== end.getFullYear()) return `${formatFullDate(start)} – ${formatFullDate(end)}`;
    if (start.getMonth() !== end.getMonth()) return `${dayMonth(start)} – ${formatFullDate(end)}`;
    return `${start.getDate()} – ${formatFullDate(end)}`;
  }

  if (view === "day") {
    const parsed = parseDateInput(date);
    return capitalize(`${new Intl.DateTimeFormat("fr-FR", { weekday: "long" }).format(parsed)} ${formatFullDate(parsed)}`);
  }

  return formatMonthYear(date);
}

export function getPreviousPeriod(date: CalendarDateInput, view: CalendarViewMode) {
  if (view === "month") return addMonths(date, -1);
  if (view === "week") return addDays(date, -7);
  return addDays(date, -1);
}

export function getNextPeriod(date: CalendarDateInput, view: CalendarViewMode) {
  if (view === "month") return addMonths(date, 1);
  if (view === "week") return addDays(date, 7);
  return addDays(date, 1);
}

function addOneHour(time: string) {
  const [hours = "0", minutes = "0"] = time.split(":");
  const date = new Date(2026, 0, 1, Number(hours), Number(minutes));
  date.setHours(date.getHours() + 1);
  return `${date.getHours()}`.padStart(2, "0") + ":" + `${date.getMinutes()}`.padStart(2, "0");
}

export function buildCreateInitialValues(date: CalendarDateInput, startTime = "09:00") {
  return {
    date: formatDateForServer(date),
    endDate: "",
    startTime,
    endTime: addOneHour(startTime),
  };
}

/** A civil calendar day, independent of the browser/container timezone. */
export function calendarToday(instant = new Date()) {
  return parseDateInput(civilDateInZone(instant));
}
