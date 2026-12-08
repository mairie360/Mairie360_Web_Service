import { fireEvent, screen } from '@testing-library/react';

const monthYear = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const month = new Intl.DateTimeFormat('fr-FR', { month: 'long' });

/** Accessible name of a day of the lib DatePicker (« lundi 1er juin 2026 »). */
export const dayName = (iso: string) => {
  const date = new Date(`${iso}T12:00:00`);
  const day = date.getDate();
  return `${weekday.format(date)} ${day === 1 ? '1er' : day} ${month.format(date)} ${date.getFullYear()}`;
};

/**
 * MAIR-1256: picks `iso` (YYYY-MM-DD) in the lib DatePicker whose trigger has `id`, as a user does:
 * open it, move month by month to the right one, click the day.
 *
 * The direction comes from the month shown, and the month buttons are found by their `aria-label`: role
 * queries compute accessible names over the whole calendar, and a fixed date one or more years away from
 * today (a month of clicks, two role queries each) made a single test take 30 to 90 s in jsdom.
 */
export function pickDate(id: string, iso: string) {
  fireEvent.click(document.getElementById(id)!);
  const wantedMonth = iso.slice(0, 7);
  const wanted = `${monthYear.format(new Date(`${iso}T12:00:00`))} : choisir un autre mois`;
  const shown = () => Boolean(document.querySelector(`button[aria-label="${wanted}"]`));
  // Each day of the grid carries its ISO date; the days of the adjacent months are marked `data-outside`.
  const shownMonth = () =>
    document.querySelector('[data-calendar-cell="day"][data-iso]:not([data-outside])')?.getAttribute('data-iso')?.slice(0, 7) ?? '';
  for (let step = 0; step < 120 && !shown(); step += 1) {
    const label = shownMonth() < wantedMonth ? 'Mois suivant' : 'Mois précédent';
    const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!button || button.disabled) break;
    fireEvent.click(button);
  }
  fireEvent.click(screen.getByRole('button', { name: dayName(iso) }));
}
