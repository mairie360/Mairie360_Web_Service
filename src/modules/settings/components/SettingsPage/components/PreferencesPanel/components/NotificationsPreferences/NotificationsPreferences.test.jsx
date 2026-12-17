import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { NotificationsPreferences } from './NotificationsPreferences';

const values = { email: null, push: false, desktop: null, messages: true, projects: true, calendar: true };

describe('NotificationsPreferences', () => {
  it('shows the channels and the types, `null` as on, and saves the switched field with its receipt', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NotificationsPreferences values={values} disabled={false} save={save} />);
    expect(screen.getByRole('heading', { name: 'Canaux' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Types de notifications' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Notifications par e-mail' }).getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByRole('switch', { name: 'Nouveaux messages' }));
    expect(save).toHaveBeenCalledWith({ messages: false }, 'Option désactivée — Nouveaux messages');
  });

  it('MAIR-1127: each setting is a card with its icon, the notification types in the colour of their module', () => {
    const { container } = render(<NotificationsPreferences values={values} disabled={false} save={vi.fn()} />);
    expect(container.querySelectorAll('[data-m360-component~="SettingToggle"] [data-m360-component~="IconChip"]').length).toBe(7);
  });

  it('MAIR-1384: shows the artifact texts and separates the rows of each card', () => {
    render(<NotificationsPreferences values={values} disabled={false} save={vi.fn()} />);
    expect(screen.getByText('Comment vous êtes prévenu. Les changements s’appliquent immédiatement.')).toBeTruthy();
    expect(screen.getByText('De quoi vous êtes prévenu, module par module.')).toBeTruthy();
    for (const text of ['Recevoir vos notifications par e-mail, une à une ou en récapitulatif.', 'Alertes en temps réel dans le navigateur.', 'Messagerie interne et e-mails.',
      'Projets et échéances.', 'Rappels de réunions.', 'Rappels des formations à suivre.', 'Maintenance et nouveautés.']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Mises à jour système' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Canaux de notification' }).querySelectorAll('[data-m360-component~="SettingToggle"]')).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Types de notifications' }).querySelectorAll('[data-m360-component~="SettingToggle"]')).toHaveLength(5);
  });

  it('locks every switch and the e-mail frequency while the section is unavailable', () => {
    render(<NotificationsPreferences values={values} disabled save={vi.fn()} />);
    for (const element of screen.getAllByRole('switch')) expect(element.hasAttribute('disabled')).toBe(true);
    for (const element of screen.getAllByRole('radio')) expect(element.matches(':disabled')).toBe(true);
  });

  it('MAIR-1399: turns the mandatory training reminders off and on', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NotificationsPreferences values={{ ...values, training: null }} disabled={false} save={save} />);
    const training = screen.getByRole('switch', { name: 'Formations obligatoires' });
    expect(training.getAttribute('aria-checked')).toBe('true');
    await user.click(training);
    expect(save).toHaveBeenCalledWith({ training: false }, 'Option désactivée — Formations obligatoires');
  });

  it('MAIR-1399: chooses one e-mail per notification by default, or an hourly or daily digest', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<NotificationsPreferences values={{ ...values, email_frequency: null }} disabled={false} save={save} />);
    const group = screen.getByRole('group', { name: 'Fréquence des e-mails' });
    expect(group).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'À chaque notification' }).checked).toBe(true);
    await user.click(screen.getByRole('radio', { name: 'Récapitulatif quotidien' }));
    expect(save).toHaveBeenCalledWith({ email_frequency: 'daily' }, 'Fréquence des e-mails — Récapitulatif quotidien');
  });

  it('MAIR-1399: shows the saved digest and locks the frequency while e-mails are off', () => {
    const { rerender } = render(<NotificationsPreferences values={{ ...values, email_frequency: 'hourly' }} disabled={false} save={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Récapitulatif toutes les heures' }).checked).toBe(true);
    rerender(<NotificationsPreferences values={{ ...values, email: false, email_frequency: 'hourly' }} disabled={false} save={vi.fn()} />);
    for (const element of screen.getAllByRole('radio')) expect(element.matches(':disabled')).toBe(true);
  });
});
