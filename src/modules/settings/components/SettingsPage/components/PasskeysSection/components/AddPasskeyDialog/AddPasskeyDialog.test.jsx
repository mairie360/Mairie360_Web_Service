import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AddPasskeyDialog } from './AddPasskeyDialog';
import * as api from '@/modules/settings/lib/settings-api';
import * as webauthn from '@/modules/settings/lib/webauthn';
import { BffRequestError } from '@/modules/settings/lib/bff-client';

vi.mock('@/modules/settings/lib/settings-api', () => ({ passkeyOptions: vi.fn(), registerPasskey: vi.fn() }));
vi.mock('@/modules/settings/lib/webauthn', async (original) => ({ ...(await original()), createPasskeyCredential: vi.fn() }));

const create = () => screen.getByRole('button', { name: 'Créer la passkey' });

describe('AddPasskeyDialog', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('refuses < and >, stays silent when the browser window is closed, and explains a credential already registered', async () => {
    const user = userEvent.setup();
    api.passkeyOptions.mockResolvedValue({ options: {} });
    webauthn.createPasskeyCredential.mockRejectedValueOnce(new DOMException('closed', 'NotAllowedError')).mockResolvedValue({ id: 'cred' });
    api.registerPasskey.mockRejectedValue(new BffRequestError('dup', 409, null));
    render(<AddPasskeyDialog open onClose={vi.fn()} onAdded={vi.fn()} onRefused={vi.fn()} />);
    await user.type(screen.getByLabelText(/Mot de passe actuel/), 'secret');
    const name = screen.getByRole('textbox', { name: /Nom de la passkey/ });
    await user.type(name, '<b>');
    await user.click(create());
    expect(screen.getByText('Le nom ne doit pas contenir < ni >.')).toBeTruthy();
    await user.clear(name); await user.type(name, 'Clé USB');
    await user.click(create());
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(create());
    expect(await screen.findByText('Cette passkey est déjà enregistrée sur votre compte.')).toBeTruthy();
  });

  it('MAIR-1286 never asks the BFF for a passkey without a proof, and sends the current password', async () => {
    const user = userEvent.setup();
    const onAdded = vi.fn();
    api.passkeyOptions.mockResolvedValue({ options: {} });
    webauthn.createPasskeyCredential.mockResolvedValue({ id: 'cred' });
    api.registerPasskey.mockResolvedValue({ id: 3, label: 'Clé USB' });
    render(<AddPasskeyDialog open onClose={vi.fn()} onAdded={onAdded} onRefused={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /code de double authentification/ })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: /Nom de la passkey/ }), 'Clé USB');
    await user.click(create());
    expect(screen.getByText('Saisissez votre mot de passe actuel.')).toBeTruthy();
    expect(api.passkeyOptions).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Mot de passe actuel/), 'secret');
    await user.click(create());
    expect(api.passkeyOptions).toHaveBeenCalledWith({ current_password: 'secret' });
    expect(onAdded).toHaveBeenCalledWith({ id: 3, label: 'Clé USB' });
  });

  it('MAIR-1286 a wrong proof (422) asks for it again and a refusal of the mairie (403) closes the dialog', async () => {
    const user = userEvent.setup();
    const onRefused = vi.fn();
    api.passkeyOptions.mockRejectedValueOnce(new BffRequestError('wrong', 422, null)).mockRejectedValueOnce(new BffRequestError('policy', 403, null));
    render(<AddPasskeyDialog open twoFactorEnabled onClose={vi.fn()} onAdded={vi.fn()} onRefused={onRefused} />);
    await user.click(screen.getByRole('button', { name: 'Utiliser plutôt un code de double authentification' }));
    await user.type(screen.getByRole('textbox', { name: /Code de l’application ou code de secours/ }), ' 123456 ');
    await user.type(screen.getByRole('textbox', { name: /Nom de la passkey/ }), 'Téléphone');
    await user.click(create());
    expect(api.passkeyOptions).toHaveBeenCalledWith({ code: '123456' });
    expect(await screen.findByText('Code incorrect.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Code de l’application ou code de secours/ }).value).toBe('');
    expect(webauthn.createPasskeyCredential).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: /Code de l’application ou code de secours/ }), '654321');
    await user.click(create());
    expect(onRefused).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Utiliser plutôt mon mot de passe' }));
    expect(screen.getByLabelText(/Mot de passe actuel/)).toBeTruthy();
  });
});
