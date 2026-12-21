import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
const event = { id: 5, title: 'Conseil municipal', date: '2026-11-12', startTime: '18:00', endTime: '20:00', location: 'Salle du conseil', category: 'meeting', assignees: [{ id: 1, name: 'Alice Martin' }, { id: 2, name: 'Paul Roux' }] };

import { EventFacts, eventDateWithRecurrence } from './EventFacts';

describe('EventFacts', () => {
  it('MAIR-929 / MAIR-1179: lists Date, Horaire, Lieu, Participants and Visibilité with their icons', () => {
    const { container } = render(<EventFacts event={event} />);
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual(['Date', 'Horaire', 'Lieu', 'Participants', 'Visibilité']);
    expect(screen.getByText('Jeudi 12 novembre 2026')).toBeVisible();
    expect(screen.getByText('18:00 – 20:00')).toBeVisible();
    expect(screen.getByText('Salle du conseil')).toBeVisible();
    expect(screen.getByText('Alice Martin, Paul Roux')).toBeVisible();
    expect(container.querySelectorAll('.calendar-fact-icon svg')).toHaveLength(5);
    // MAIR-1380: the participants' avatars precede their names.
    expect(screen.getByRole('list', { name: 'Participants' })).toHaveTextContent('AM');
    expect(screen.getByText('Public · visible par tous les agents')).toBeVisible();
  });
  it('MAIR-1179: a private event reads « Privé · visible seulement par vous et les invités » with a lock', () => {
    const { container } = render(<EventFacts event={{ ...event, visibility: 'private' }} />);
    expect(screen.getByText('Privé · visible seulement par vous et les invités')).toBeVisible();
    expect(container.querySelector('svg.lucide-lock')).not.toBeNull();
  });
  it('MAIR-929: the date carries the recurrence and missing facts read « Non renseigné » / « Aucun participant »', () => {
    expect(eventDateWithRecurrence({ ...event, recurrence: { frequency: 'monthly', interval: 1 } })).toBe('Jeudi 12 novembre 2026 · chaque mois');
    render(<EventFacts event={{ id: 6, title: 'Vide', date: '2026-11-12' }} assignees={[]} />);
    expect(screen.getAllByText('Non renseigné')).toHaveLength(2);
    expect(screen.getByText('Aucun participant')).toBeVisible();
  });
});

it('MAIR-1222 each fact is a dl group holding only its term and its description (RGAA 9.3)', async () => {
  const { axe } = await import('jest-axe');
  const { container } = render(<EventFacts event={event} />);
  const groups = Array.from(container.querySelectorAll('dl > div'));
  expect(groups).toHaveLength(5);
  for (const group of groups) expect(Array.from(group.children).map((child) => child.tagName)).toEqual(['DT', 'DD']);
  // MAIR-1380 (artifact `.fact`): the label is visible, the icon chip is decorative.
  expect(screen.getByText('Horaire')).toBeVisible();
  expect(container.querySelector('.calendar-fact-icon')).toHaveAttribute('aria-hidden', 'true');
  const ids = (await axe(container)).violations.map((violation) => violation.id);
  expect(ids).not.toContain('definition-list');
  expect(ids).not.toContain('dlitem');
});

describe('MAIR-1498: a recurring event shows the occurrence that was opened, not the first one', () => {
  const weekly = { id: 9, title: 'Réunion hebdo', date: '2027-02-03', endDate: '2027-02-03', recurrence: { frequency: 'weekly' as const, interval: 1, daysOfWeek: [], endsOn: '2027-02-17' } };
  it('shows the first occurrence on its own day and the last one on the 17th', () => {
    expect(eventDateWithRecurrence(weekly, new Date(2027, 1, 3))).toMatch(/^Mercredi 3 février 2027 · chaque semaine/);
    expect(eventDateWithRecurrence(weekly, new Date(2027, 1, 17))).toMatch(/^Mercredi 17 février 2027 · chaque semaine/);
  });
  it('shifts the whole span of a multi-day series to the opened occurrence', () => {
    const multiDay = { ...weekly, endDate: '2027-02-05', recurrence: { frequency: 'weekly' as const, interval: 1, daysOfWeek: [], endsOn: '' } };
    expect(eventDateWithRecurrence(multiDay, new Date(2027, 1, 10))).toMatch(/^10 Février 2027 - 12 Février 2027 · chaque semaine/);
    expect(eventDateWithRecurrence(multiDay)).toMatch(/^3 Février 2027 - 5 Février 2027 · chaque semaine/);
  });
  it('leaves a single event on its own date whatever day is passed', () => {
    expect(eventDateWithRecurrence(event, new Date(2027, 1, 17))).toBe('Jeudi 12 novembre 2026');
  });
  it('renders the opened occurrence in the facts', () => {
    render(<EventFacts event={weekly} occurrenceDate={new Date(2027, 1, 10)} />);
    expect(screen.getByText(/^Mercredi 10 février 2027/)).toBeVisible();
  });
});
