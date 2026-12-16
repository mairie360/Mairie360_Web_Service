import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const group = { id: 3, name: 'Voirie', description: 'Entretien', owner_id: 7 } as never;

import { GroupCard } from './GroupCard';

const cardOf = (name: string) => screen.getByRole('heading', { level: 3, name }).closest('article') as HTMLElement;

describe('GroupCard', () => {
  it('MAIR-1383 names the group and opens it from « Gérer les membres » and « Modifier »', async () => {
    const onOpen = vi.fn();
    render(<GroupCard group={group} selected={false} onOpen={onOpen} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Voirie' })).toBeTruthy();
    expect(screen.getByText('Entretien')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Gérer les membres de Voirie' }));
    await userEvent.click(screen.getByRole('button', { name: 'Modifier le groupe Voirie' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledWith(3);
  });

  it('MAIR-1383 counts the members and shows their avatars once they are read', () => {
    const members = [{ id: 1, first_name: 'Alice', last_name: 'Martin' }, { id: 2, first_name: 'Bob', last_name: 'Durand' }] as never;
    render(<GroupCard group={group} members={members} selected={false} onOpen={vi.fn()} />);
    expect(screen.getByText('2 membres')).toBeTruthy();
    expect(screen.getByLabelText(/Membres de Voirie/)).toBeTruthy();
  });

  it('MAIR-1383 says when the group has no member, and shows neither count nor avatars when the read failed', () => {
    const { rerender } = render(<GroupCard group={group} members={[]} selected={false} onOpen={vi.fn()} />);
    expect(screen.getByText('Aucun membre')).toBeTruthy();
    rerender(<GroupCard group={group} members={null} selected={false} onOpen={vi.fn()} />);
    expect(screen.queryByText('Aucun membre')).toBeNull();
    expect(screen.queryByText(/^\d+ membres?$/)).toBeNull();
  });
});

describe('GroupCard colour and projects (MAIR-923)', () => {
  it('marks the card with the colour of the group and counts its projects', () => {
    render(<GroupCard group={{ id: 4, name: 'Culture', description: null, owner_id: 7, color: 'teal', project_count: 2 } as never} selected={false} onOpen={vi.fn()} />);
    const card = cardOf('Culture');
    expect(card.getAttribute('data-group-color')).toBe('teal');
    expect(card.querySelector('[aria-hidden="true"]')?.className).toContain('bg-[var(--mairie-module-projects)]');
    expect(card.querySelector('[style]')).toBeNull();
    expect(within(card).getByText('2 projets rattachés')).toBeTruthy();
  });

  it('keeps the neutral mark and says when the group has no project', () => {
    render(<GroupCard group={{ id: 5, name: 'Sport', description: null, owner_id: 7, color: null } as never} selected={true} onOpen={vi.fn()} />);
    const card = cardOf('Sport');
    expect(card.getAttribute('data-group-color')).toBe('default');
    expect(card.getAttribute('data-selected')).toBe('true');
    expect(within(card).getByText('0 projet rattaché')).toBeTruthy();
    expect(within(card).getByText('Aucune description')).toBeTruthy();
  });
});
