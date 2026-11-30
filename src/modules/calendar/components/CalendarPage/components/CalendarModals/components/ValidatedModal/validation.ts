import type { CreateCalendarEventValues } from '@/modules/calendar/page/types';

export type EventChronology = Pick<
  CreateCalendarEventValues,
  'date' | 'endDate' | 'startTime' | 'endTime' | 'recurrence'
>;

function dayNumber(value: string): number | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const french = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(value);
  if (!iso && !french) return null;

  const year = Number(iso?.[1] ?? french?.[3]);
  const month = Number(iso?.[2] ?? french?.[2]);
  const day = Number(iso?.[3] ?? french?.[1]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;

  return date.getTime();
}

function timeNumber(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function validateEventChronology(values: EventChronology): string | null {
  const start = dayNumber(values.date);
  if (start === null) return 'La date de début est invalide.';

  const recurring = values.recurrence.frequency !== 'none';
  const end = recurring ? start : dayNumber(values.endDate || values.date);
  if (end === null) return 'La date de fin est invalide.';
  if (end < start) return 'La date de fin doit suivre la date de début.';

  if (recurring && values.recurrence.endsOn) {
    const recurrenceEnd = dayNumber(String(values.recurrence.endsOn));
    if (recurrenceEnd === null) return 'La fin de récurrence est invalide.';
    if (recurrenceEnd < start) return 'La fin de récurrence doit être après la date de début.';
  }

  if (end === start && values.startTime && values.endTime) {
    const startTime = timeNumber(values.startTime);
    const endTime = timeNumber(values.endTime);
    if (startTime === null || endTime === null || endTime <= startTime) {
      return 'L’heure de fin doit suivre l’heure de début.';
    }
  }

  return null;
}

// Free texts of an event: the published BFF_Calendar contract refuses `<` and `>` in every one of them
// (`^[^<>]*$`, MAIR-514). The fields live in the shared lib-components modal, so the rule is applied here,
// on the captured submit, before the request.
export type EventTexts = Partial<Pick<CreateCalendarEventValues, 'title' | 'description' | 'location' | 'service'>>;

const TEXT_LABELS: ReadonlyArray<[keyof EventTexts, string]> = [
  ['title', 'Le titre'],
  ['description', 'La description'],
  ['location', 'Le lieu'],
  ['service', 'Le service'],
];

export function validateEventTexts(values: EventTexts): string | null {
  for (const [field, label] of TEXT_LABELS) {
    const value = values[field];
    if (typeof value === 'string' && /[<>]/.test(value)) return `${label} ne doit pas contenir les caractères < ou >.`;
  }
  return null;
}

/** MAIR-926: one error under one field, keyed by the field's input id. */
export interface EventFieldError {
  field: string;
  message: string;
}

export type EventFormInput = EventTexts & EventChronology;

const TEXT_FIELDS: Record<keyof EventTexts, string> = {
  title: 'event-title',
  description: 'event-description',
  location: 'event-location',
  service: 'event-service',
};

function chronologyField(message: string) {
  if (/date de début/.test(message) && !/suivre/.test(message) && !/récurrence/.test(message)) return 'event-date';
  if (/récurrence/.test(message)) return 'event-recurrence-end';
  if (/heure/.test(message)) return 'event-end-time';
  return 'event-end-date';
}

/**
 * MAIR-926 C3: every error of the form, in the order of the fields — « Donnez un titre à l’événement. »,
 * the forbidden `<` / `>` of the free texts, then the chronology (« La date de fin doit suivre la date de
 * début. », « L’heure de fin doit suivre l’heure de début. »…).
 */
export function validateEventForm(values: EventFormInput): EventFieldError[] {
  const errors: EventFieldError[] = [];
  if (!String(values.title ?? '').trim()) errors.push({ field: TEXT_FIELDS.title, message: 'Donnez un titre à l’événement.' });
  for (const [field, label] of TEXT_LABELS) {
    const value = values[field];
    if (typeof value === 'string' && /[<>]/.test(value)) {
      errors.push({ field: TEXT_FIELDS[field], message: `${label} ne doit pas contenir les caractères < ou >.` });
    }
  }
  const chronology = validateEventChronology(values);
  if (chronology) errors.push({ field: chronologyField(chronology), message: chronology });
  const order = ['event-title', 'event-description', 'event-date', 'event-end-date', 'event-start-time', 'event-end-time', 'event-recurrence-end', 'event-location', 'event-service'];
  return errors.sort((first, second) => order.indexOf(first.field) - order.indexOf(second.field));
}
