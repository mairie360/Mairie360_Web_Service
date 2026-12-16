import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { GeneralPreferences } from './GeneralPreferences';

const values = { language: 'fr', timezone: 'Europe/Paris', date_format: null, home_page: '/dashboard', auto_open_notifications: null };

describe('GeneralPreferences', () => {
  it('counts the changed fields, « Annuler » restores them and « Enregistrer » sends only them', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<GeneralPreferences values={values} disabled={false} save={save} />);
    expect(await screen.findByText('Aucune modification à enregistrer.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Fuseau horaire'), 'Indian/Reunion');
    await user.selectOptions(screen.getByLabelText('Format de date'), 'YYYY-MM-DD');
    expect(await screen.findByText('2 champs modifiés.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByLabelText('Fuseau horaire').value).toBe('Europe/Paris');
    await user.selectOptions(screen.getByLabelText('Langue'), 'en');
    expect(await screen.findByText('1 champ modifié.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(save).toHaveBeenCalledWith({ language: 'en' }, 'Langue et région enregistrées');
  });

  it('MAIR-921 / MAIR-1384: saves the home page at once, as the path Core stores, and reads an earlier bare value as the default', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(<GeneralPreferences values={values} disabled={false} save={save} />);
    expect(screen.getByText('Page affichée après la connexion.')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Page d’accueil'), '/calendar');
    expect(save).toHaveBeenCalledWith({ home_page: '/calendar' }, 'Page d’accueil enregistrée');
    unmount();
    render(<GeneralPreferences values={{ ...values, home_page: 'projects' }} disabled={false} save={vi.fn()} />);
    expect(screen.getByLabelText('Page d’accueil').value).toBe('/dashboard');
  });

  it('keeps the draft when the save is refused, brings back a refused home page and saves the switches at once', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockRejectedValueOnce(new Error('refused')).mockRejectedValueOnce(new Error('refused')).mockResolvedValue(undefined);
    render(<GeneralPreferences values={values} disabled={false} save={save} />);
    await user.selectOptions(screen.getByLabelText('Langue'), 'es');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByLabelText('Langue').value).toBe('es');
    await user.selectOptions(screen.getByLabelText('Page d’accueil'), '/projects');
    await waitFor(() => expect(screen.getByLabelText('Page d’accueil').value).toBe('/dashboard'));
    await user.click(screen.getByRole('switch', { name: 'Ouvrir automatiquement les notifications' }));
    expect(save).toHaveBeenLastCalledWith({ auto_open_notifications: true }, 'Option activée — Ouverture automatique des notifications');
    await user.click(screen.getByRole('switch', { name: 'Sauvegarde automatique' }));
    expect(save).toHaveBeenLastCalledWith({ autosave: false }, 'Option désactivée — Sauvegarde automatique');
  });

  it('MAIR-1384: shows the artifact cards, language and time zone side by side, each zone with its offset', () => {
    render(<GeneralPreferences values={values} disabled={false} save={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Langue et région' })).toBeTruthy();
    expect(screen.getByText('Langue de l’interface, heure et format des dates.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Préférences' })).toBeTruthy();
    expect(screen.getByText('Ce qui s’ouvre et s’enregistre pour vous.')).toBeTruthy();
    expect(screen.getByText('Enregistrer les brouillons toutes les 30 secondes.')).toBeTruthy();
    const pair = screen.getByLabelText('Langue').closest('.settings-field-grid');
    expect(pair).not.toBeNull();
    expect(pair.contains(screen.getByLabelText('Fuseau horaire'))).toBe(true);
    expect(pair.contains(screen.getByLabelText('Format de date'))).toBe(false);
    expect([...screen.getByLabelText('Fuseau horaire').options].map(option => option.textContent))
      .toEqual(expect.arrayContaining([expect.stringMatching(/^Europe\/Paris \(UTC\+0[12]:00\)$/), 'Indian/Reunion (UTC+04:00)', 'America/Cayenne (UTC−03:00)', 'Pacific/Noumea (UTC+11:00)']));
  });
});
