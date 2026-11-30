import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { GroupEditForm } from './GroupEditForm';

const draft = { name: 'Voirie', description: '', color: null };

describe('GroupEditForm', () => {
  it('shows the owner and saves the group', () => {
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(<GroupEditForm form={draft} ownerLabel="Alice Dupont" saving={false} onChange={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.getByDisplayValue('Voirie')).toBeTruthy(); expect(screen.getByText(/Alice Dupont/)).toBeTruthy();
    fireEvent.submit(screen.getByRole('button', { name: 'Enregistrer le groupe' }).closest('form')!); expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('hands every edited field back with the rest of the draft', () => {
    const onChange = vi.fn();
    render(<GroupEditForm form={draft} ownerLabel="Alice Dupont" saving={false} onChange={onChange} onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nom du groupe/), { target: { value: 'Voirie et réseaux' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, name: 'Voirie et réseaux' });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: 'Routes' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, description: 'Routes' });
    const color = screen.getByLabelText(/Couleur/) as HTMLSelectElement;
    fireEvent.change(color, { target: { value: color.options[1].value } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, color: color.options[1].value });
    fireEvent.change(color, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, color: null });
  });
});
