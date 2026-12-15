import type { GroupColor } from "./administration-api";

/**
 * MAIR-923: the colours a group card can take, from the charter palette (the module colours of the lib),
 * with their French names. `null` (no colour chosen) is shown with the neutral border.
 */
export const GROUP_COLOR_STYLES: Record<GroupColor, { label: string; token: string }> = {
  blue: { label: "Bleu", token: "var(--mairie-module-dashboard)" },
  teal: { label: "Turquoise", token: "var(--mairie-module-projects)" },
  green: { label: "Vert", token: "var(--mairie-module-training)" },
  orange: { label: "Orange", token: "var(--mairie-module-calendar)" },
  purple: { label: "Violet", token: "var(--mairie-module-messaging)" },
  pink: { label: "Rose", token: "var(--mairie-module-workflows)" },
  neutral: { label: "Neutre", token: "var(--mairie-muted)" },
};

/** The CSS colour of a group (its own, or the neutral one). */
export const groupColorToken = (color: GroupColor | null | undefined) => GROUP_COLOR_STYLES[color ?? "neutral"].token;

/** MAIR-1383 (artifact): « 0 projet rattaché », « 1 projet rattaché », « 3 projets rattachés ». */
export const projectCountLabel = (count: number | undefined) => {
  const value = count ?? 0;
  return `${value} projet${value > 1 ? "s" : ""} rattaché${value > 1 ? "s" : ""}`;
};

/** « 1 membre », « 4 membres ». */
export const memberCountLabel = (count: number) => `${count} membre${count > 1 ? "s" : ""}`;
