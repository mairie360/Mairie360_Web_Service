import { civilDateInZone, getInstanceTimeZone } from '@mairie360/lib-components/shared';
import type { MessagingConversation, MessagingMessage } from "./messaging-state";

const frenchTimestamp = () => new Intl.DateTimeFormat("fr-FR", {
  timeZone: getInstanceTimeZone(),
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const isoTimestamp = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const legacyTime = /^([01]?\d|2[0-3])\s*h\s*([0-5]\d)$/;

/** The instant of a valid ISO timestamp, or `null` for an absent, unknown or impossible one. */
export function parseMessageInstant(value: string | undefined): Date | null {
  const iso = value ? isoTimestamp.exec(value) : null;
  if (!iso) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = iso;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  // Date.parse normalizes dates such as February 30; keep invalid input unchanged.
  if (!daysInMonth || day < 1 || day > daysInMonth || Number(hourText) > 23 ||
      Number(minuteText) > 59 || Number(secondText ?? 0) > 59) return null;

  const date = new Date(value!);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Display-only conversion: never infer a date from an absent or unknown label. */
export function formatMessageTimestamp(value: string | undefined): string | undefined {
  if (!value) return value;

  const time = legacyTime.exec(value);
  if (time) return `${time[1]}:${time[2]}`;

  const date = parseMessageInstant(value);
  return date ? frenchTimestamp().format(date) : value;
}

const zoned = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: getInstanceTimeZone(), ...options });

/**
 * « Now » for the labels relative to today: an instant, or the instance day (`YYYY-MM-DD`) of `useInstanceToday`.
 * `null` while the day is not known (server render and hydration, MAIR-1471): the labels are then absolute, the same
 * whatever the day.
 */
export type MessageNow = Date | string | null;

/** Calendar day of an instant in the instance time zone (`2026-11-27`), to compare days. */
const dayKey = (date: Date) => civilDateInZone(date, getInstanceTimeZone());

/** Days since the epoch of a `dayKey`, to count calendar days whatever their length. */
const dayOrdinal = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;

/** Time of a message (`14:05`) in the instance time zone; an unknown label goes through `formatMessageTimestamp`. */
export function formatMessageTime(value: string | undefined): string | undefined {
  const date = parseMessageInstant(value);
  return date ? zoned({ hour: "2-digit", minute: "2-digit" }).format(date) : formatMessageTimestamp(value);
}

/** « Lun. »: the short weekday of the instance time zone, capitalised as the artifact writes it. */
const weekday = (date: Date) => {
  const label = zoned({ weekday: "short" }).format(date);
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
};

/**
 * Day of a message as the thread separators and the conversation list name it: « Aujourd’hui », « Hier », the
 * weekday within the last week (« Lun. », MAIR-1381), then « 28 oct. » (with the year when it is not the current
 * one). « 28 oct. 2026 » while today is not known. `undefined` for an unknown timestamp.
 */
export function formatMessageDay(value: string | undefined, now: MessageNow = new Date()): string | undefined {
  const date = parseMessageInstant(value);
  if (!date) return undefined;
  const day = dayKey(date);
  const today = now instanceof Date ? dayKey(now) : now;
  if (today === null) return zoned({ day: "numeric", month: "short", year: "numeric" }).format(date);
  if (day === today) return "Aujourd’hui";
  // Calendar days, not 24 hours: a day can last 23 or 25 hours when the offset changes.
  const daysAgo = dayOrdinal(today) - dayOrdinal(day);
  if (daysAgo === 1) return "Hier";
  // Within the week the weekday is unambiguous; a later date (or a date in the future) gets its day and month.
  if (daysAgo > 1 && daysAgo < 7) return weekday(date);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return zoned({ day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

/** Time of the last message in the list: the hour today, the day otherwise (« Hier », « Lun. », « 28 oct. »). */
export function formatConversationTimestamp(value: string | undefined, now: MessageNow = new Date()): string | undefined {
  const day = formatMessageDay(value, now);
  if (!day) return formatMessageTimestamp(value);
  return day === "Aujourd’hui" ? formatMessageTime(value) : day;
}

export function presentConversationTimestamps(conversations: MessagingConversation[], now: MessageNow = new Date()) {
  return conversations.map((conversation) => ({
    ...conversation,
    lastMessageAt: formatConversationTimestamp(conversation.lastMessageAt, now),
  }));
}

/** Longest silence after which the same author's next message shows its author and time again. */
export const MESSAGE_GROUP_WINDOW_MS = 10 * 60_000;

/** Whether `message` continues the block of `previous`: same author, same day, written within the window. */
function continuesGroup(previous: MessagingMessage | undefined, message: MessagingMessage, now: MessageNow): boolean {
  if (!previous || previous.kind === "system" || message.kind === "system") return false;
  if (previous.direction !== message.direction || previous.authorId !== message.authorId ||
      previous.authorName !== message.authorName) return false;
  const before = parseMessageInstant(previous.sentAt);
  const after = parseMessageInstant(message.sentAt);
  return !!before && !!after && after.getTime() - before.getTime() <= MESSAGE_GROUP_WINDOW_MS &&
    formatMessageDay(previous.sentAt, now) === formatMessageDay(message.sentAt, now);
}

/** The time next to the author, and the day the thread separators group the messages by. */
export function presentMessageTimestamps(messages: MessagingMessage[], now: MessageNow = new Date()) {
  return messages.map((message, index) => {
    const dayLabel = formatMessageDay(message.sentAt, now);
    return {
      ...message,
      sentAt: formatMessageTime(message.sentAt),
      ...(dayLabel ? { dayLabel } : {}),
      ...(continuesGroup(messages[index - 1], message, now) ? { grouped: true } : {}),
    };
  });
}
