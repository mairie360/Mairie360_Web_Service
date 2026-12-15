import type { CalendarViewMode, ViewSwitcherOption } from './calendar-types';

export const defaultViewOptions: ViewSwitcherOption<CalendarViewMode>[] = [
  { value: 'month', label: 'Mois' },
  { value: 'week', label: 'Semaine' },
  { value: 'day', label: 'Jour' },
];

export const defaultDayLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export const weekDayOptions = [
  { label: 'Dim', value: 0 },
  { label: 'Lun', value: 1 },
  { label: 'Mar', value: 2 },
  { label: 'Mer', value: 3 },
  { label: 'Jeu', value: 4 },
  { label: 'Ven', value: 5 },
  { label: 'Sam', value: 6 },
];

/** Hours of the week and day grids (artifact `timeView`, MAIR-1380): 07:00 to 21:00. */
export const defaultHours = Array.from({ length: 14 }, (_, index) => `${String(7 + index).padStart(2, '0')}:00`);

export const defaultEventCategories = [
  { label: 'Réunion', value: 'meeting' },
  { label: 'Animation', value: 'activity' },
  { label: 'Cérémonie', value: 'ceremony' },
  { label: 'Autre', value: 'other' },
];
