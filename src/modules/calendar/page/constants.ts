import type { CalendarAssignee, CalendarAssigneeId, CalendarParticipation } from "./types";

/**
 * Tone of an event per category, as the Figma `Calendrier/EventPill` variants (MAIR-905). MAIR-1121: no grey nor
 * neutral event any more, meetings are navy and « Autre » purple; the names are the lib `StatusPill` tones.
 */
export type CalendarEventTone = "secondary-strong" | "success" | "warning" | "purple";

const eventTones: Record<string, CalendarEventTone> = {
  meeting: "secondary-strong",
  activity: "success",
  ceremony: "warning",
  other: "purple",
};

/** The pills keep a transparent 1 px border so every look has the same size (artifact `.ev`). */
const toneClasses: Record<CalendarEventTone, string> = {
  "secondary-strong": "border border-transparent bg-[var(--mairie-secondary)] text-[var(--mairie-on-secondary)]",
  success: "border border-transparent bg-[var(--mairie-success-surface)] text-[var(--mairie-success-text)]",
  warning: "border border-transparent bg-[var(--mairie-warning-surface)] text-[var(--mairie-warning-text)]",
  purple: "border border-transparent bg-[var(--mairie-purple-surface)] text-[var(--mairie-purple-text)]",
};

export function getEventTone(category = "other"): CalendarEventTone {
  return eventTones[category] || "purple";
}

/**
 * MAIR-1122: a meeting shows the current user's answer. Accepted (or no answer to give) keeps the solid navy;
 * MAIR-1380 (artifact `.ev.rsvp-*`): pending is the info surface with a dashed navy border, declined has no
 * background, the muted text and the border colour (the pill also strikes its title). Other categories do not change.
 */
const meetingParticipationClasses: Record<Exclude<CalendarParticipation, "accepted">, string> = {
  pending: "border-[1.5px] border-dashed border-[var(--mairie-secondary)] bg-[var(--mairie-info-surface)] text-[var(--mairie-info-text)]",
  declined: "border border-[var(--mairie-border)] bg-transparent text-[var(--mairie-muted)]",
};

/** The participation a pill shows: only meetings the current user answers to. */
export function getShownParticipation(category?: string, participation?: CalendarParticipation) {
  return category === "meeting" && participation ? participation : undefined;
}

export function getEventColor(category = "other", participation?: CalendarParticipation) {
  const shown = getShownParticipation(category, participation);
  return shown && shown !== "accepted" ? meetingParticipationClasses[shown] : toneClasses[getEventTone(category)];
}

/** Words read by assistive technologies after a meeting's title (the state is otherwise only visual). */
export const participationLabels: Record<CalendarParticipation, string> = {
  accepted: "je participe",
  pending: "en attente de ma réponse",
  declined: "déclinée",
};

export function resolveAssignees(
  assigneeIds: CalendarAssigneeId[],
  sourcePeople: CalendarAssignee[],
) {
  return sourcePeople.filter((person) =>
    assigneeIds.some((assigneeId) => String(assigneeId) === String(person.id)),
  );
}
