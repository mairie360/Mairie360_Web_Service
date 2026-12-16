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
