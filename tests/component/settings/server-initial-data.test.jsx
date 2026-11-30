import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import Home from '@/modules/settings/components/SettingsPage';
import { loadSettings, saveProfile } from '@/modules/settings/lib/settings-api';
import fixtures from '@tests/support/settings/settings-fixtures.cjs';

vi.mock('@/modules/settings/lib/settings-api', () => ({ searchEverywhere: vi.fn(), loadTwoFactor: vi.fn(async () => ({ enabled: false, backup_codes_remaining: 0 })), loadSettings: vi.fn(), saveProfile: vi.fn() }));
beforeEach(() => { vi.mocked(loadSettings).mockReset().mockResolvedValue(fixtures.bootstrap()); });

it('renders the confirmed server profile immediately without a duplicate StrictMode bootstrap', async () => {
  render(<StrictMode><Home initialData={fixtures.bootstrap()} /></StrictMode>);
  expect(screen.getByRole('textbox', { name: 'Prénom' }).value).toBe('Anne Marie');
  expect(loadSettings).not.toHaveBeenCalled();
  expect(screen.queryByText('Chargement des paramètres…')).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Prénom' }), { target: { value: 'Pending draft' } });
  vi.mocked(loadSettings).mockResolvedValueOnce(fixtures.bootstrap({ profile: fixtures.profile({ last_name: 'Confirmed surname' }) }));
  await act(async () => fireEvent.focus(window));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Nom' }).value).toBe('Confirmed surname'));
  expect(screen.getByRole('textbox', { name: 'Prénom' }).value).toBe('Pending draft');
  expect(loadSettings).toHaveBeenCalledOnce();
  expect(saveProfile).not.toHaveBeenCalled();
});

it('keeps the same-origin recovery path when there is no confirmed server seed', async () => {
  render(<Home initialData={null} />);
  await screen.findByRole('textbox', { name: 'Prénom' });
  expect(loadSettings).toHaveBeenCalledOnce();
});


it('keeps personal data and preferences out of native GET submissions in every settings section', () => {
  render(<Home initialData={fixtures.bootstrap()} />);
  expect(document.querySelector('input[name="email"]').form.method).toBe('post');
  for (const name of ['Apparence', 'Général', 'Notifications']) {
    fireEvent.click(screen.getByRole('tab', { name, exact: true }));
    // The header search form (role="search") submits nothing natively: its handler prevents the default.
    const forms = [...document.querySelectorAll('form:not([role="search"])')];
    // MAIR-902 / MAIR-912: switches, lists and the slider save at once, so only « Langue et région » is a form.
    if (name === 'Général') expect(forms.length).toBeGreaterThan(0);
    expect(forms.every(form => form.method === 'post')).toBe(true);
  }
});

it('enables hydrated fields and keeps profile saving on the existing SDK handler', async () => {
  vi.mocked(saveProfile).mockReset().mockResolvedValue(fixtures.profile({ first_name: 'Confirmed edit' }));
  render(<StrictMode><Home initialData={fixtures.bootstrap()} /></StrictMode>);
  const firstName = screen.getByRole('textbox', { name: 'Prénom' });
  expect(firstName.matches(':disabled')).toBe(false);
  fireEvent.change(firstName, { target: { value: 'Confirmed edit' } });
  fireEvent.submit(firstName.form);
  await waitFor(() => expect(saveProfile).toHaveBeenCalledOnce());
  expect(saveProfile.mock.calls[0][0]).toEqual({ first_name: 'Confirmed edit' });
  await screen.findByText('Votre profil a été enregistré.');
  expect(firstName.value).toBe('Confirmed edit');
});
