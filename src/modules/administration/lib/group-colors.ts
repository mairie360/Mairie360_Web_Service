import type { GroupColor } from "./administration-api";

/**
 * MAIR-923: the colours a group card can take, from the charter palette (the module colours of the lib),
 * with their French names. `null` (no colour chosen) is shown with the neutral border. The swatch and the
 * card border are classes (the CSP refuses style attributes); the left border wins over the card's own
 * border colours, as the inline style it replaces did.
 */
export const GROUP_COLOR_STYLES: Record<GroupColor, { label: string; swatch: string; border: string }> = {
  blue: { label: "Bleu", swatch: "bg-[var(--mairie-module-dashboard)]", border: "!border-l-[color:var(--mairie-module-dashboard)]" },
  teal: { label: "Turquoise", swatch: "bg-[var(--mairie-module-projects)]", border: "!border-l-[color:var(--mairie-module-projects)]" },
  green: { label: "Vert", swatch: "bg-[var(--mairie-module-training)]", border: "!border-l-[color:var(--mairie-module-training)]" },
  orange: { label: "Orange", swatch: "bg-[var(--mairie-module-calendar)]", border: "!border-l-[color:var(--mairie-module-calendar)]" },
  purple: { label: "Violet", swatch: "bg-[var(--mairie-module-messaging)]", border: "!border-l-[color:var(--mairie-module-messaging)]" },
  pink: { label: "Rose", swatch: "bg-[var(--mairie-module-workflows)]", border: "!border-l-[color:var(--mairie-module-workflows)]" },
  neutral: { label: "Neutre", swatch: "bg-[var(--mairie-muted)]", border: "!border-l-[color:var(--mairie-muted)]" },
};

/** The classes painting a group's colour: the swatch background and the card's left border. */
export const groupColorClasses = (color: GroupColor | null | undefined) => GROUP_COLOR_STYLES[color ?? "neutral"];

/** MAIR-1383 (artifact): « 0 projet rattaché », « 1 projet rattaché », « 3 projets rattachés ». */
export const projectCountLabel = (count: number | undefined) => {
  const value = count ?? 0;
  return `${value} projet${value > 1 ? "s" : ""} rattaché${value > 1 ? "s" : ""}`;
};

/** « 1 membre », « 4 membres ». */
export const memberCountLabel = (count: number) => `${count} membre${count > 1 ? "s" : ""}`;
