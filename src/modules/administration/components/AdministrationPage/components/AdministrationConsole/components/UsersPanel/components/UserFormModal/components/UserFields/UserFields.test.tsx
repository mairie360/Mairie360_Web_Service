import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UserFields } from './UserFields';

const form = { first_name: 'Alice', last_name: 'Dupont', email: 'alice@mairie.test', phone_number: '', serviceId: '', roleId: '' };
const roles = [{ id: 9, name: 'Agent', description: '', can_be_deleted: true }];

describe('UserFields', () => {
  it('renders the identity fields with prefixed ids and reports edits; the phone only on request', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<UserFields prefix="edit" form={form} services={[]} roles={roles} withPhone onChange={onChange} />);
    expect(document.getElementById('edit-first-name')).toBeTruthy(); expect(document.getElementById('edit-phone')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Prénom'), 'x'); expect(onChange).toHaveBeenCalledWith('first_name', 'Alicex');
    rerender(<UserFields prefix="create" form={form} services={[]} roles={roles} onChange={onChange} />);
    expect(document.getElementById('create-phone')).toBeNull();
  });

  it('MAIR-1383: the artifact layout: names side by side, e-mail placeholder and help, service and role side by side', () => {
    render(<UserFields prefix="create" form={form} services={[]} roles={roles} roleRequired onChange={vi.fn()} />);
    const first = screen.getByLabelText('Prénom') as HTMLInputElement;
    const last = screen.getByLabelText('Nom') as HTMLInputElement;
    expect(first.closest('.grid')).toBe(last.closest('.grid'));
    expect(first.required && last.required).toBe(true);
    const email = screen.getByLabelText('Adresse e-mail') as HTMLInputElement;
    expect(email.placeholder).toBe('prenom.nom@mairie.fr');
    expect(screen.getByText('Utilisée pour la connexion et les notifications.')).toBeTruthy();
    const service = screen.getByLabelText('Service'); const role = screen.getByLabelText('Rôle') as HTMLSelectElement;
    expect(service.closest('.grid')).toBe(role.closest('.grid'));
    expect(role.required).toBe(true);
    expect([...role.options].map((option) => option.text)).toEqual(['Choisir un rôle', 'Agent']);
    expect(screen.queryByText(/onglet « Services »/)).toBeNull();
  });

  it('MAIR-923: offers the services of the mairie, « Aucun service » first', async () => {
    const onChange = vi.fn();
    render(<UserFields prefix="create" form={form} services={[{ id: 3, name: 'Voirie', created_at: '2026-11-20T08:00:00Z', agents: 0 }]} roles={[]} onChange={onChange} />);
    const select = screen.getByLabelText(/^Service/) as HTMLSelectElement;
    expect([...select.options].map((option) => option.text)).toEqual(['Aucun service', 'Voirie']);
    await userEvent.selectOptions(select, '3');
    expect(onChange).toHaveBeenCalledWith('serviceId', '3');
  });

  it('MAIR-1421: the service field names no « Services » tab, which the console no longer has', () => {
    const { container } = render(<UserFields prefix="create" form={form} services={[]} roles={[]} onChange={vi.fn()} />);
    expect(container.textContent).not.toMatch(/onglet/);
    expect(container.textContent).not.toMatch(/« Services »/);
  });

  it('MAIR-1421 F2: the phone field says which numbers are accepted', () => {
    render(<UserFields prefix="create" form={form} services={[]} roles={[]} withPhone onChange={vi.fn()} />);
    expect(screen.getByText(/06 12 34 56 78/)).toBeTruthy();
  });
});
