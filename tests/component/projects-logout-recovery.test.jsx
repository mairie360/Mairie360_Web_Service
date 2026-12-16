import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import ProjectsClient from '@/app/projets/projects-client';
import { AppFrame } from '@/components/AppFrame';
import { getProjectsPage } from '@/modules/projects/lib/bffProjectClient';
import { logoutAndReload } from '@/modules/projects/lib/auth-session';
import { returnToLogin } from '@/modules/projects/lib/auth-token';
import fixtures from '../support/bff-fixtures.cjs';

vi.mock('@/modules/projects/lib/bffProjectClient', async original => ({ ...(await original()), getProjectsPage: vi.fn(), getProjectGroups: vi.fn(async () => [{ id: 'group-1', name: 'Services techniques' }]), getProjectActivity: vi.fn(async () => ({ items: [], pagination: { page: 1, limit: 5, total: 0, hasNextPage: false } })) }));
vi.mock('@/modules/projects/lib/auth-session', async original => ({ ...(await original()), logoutAndReload: vi.fn() }));
vi.mock('@/modules/projects/lib/auth-token', async original => ({ ...(await original()), returnToLogin: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/');
  vi.mocked(getProjectsPage).mockResolvedValue(fixtures.projectsPage([]));
});

it('retains the workspace after refused logout and returns only on the explicit recovery choice', async () => {
  const user = userEvent.setup();
  vi.mocked(logoutAndReload).mockRejectedValue(new Error('La déconnexion n’a pas été confirmée.'));
  // The account menu belongs to the shared shell, which signs out through the section.
  render(<AppFrame><ProjectsClient /></AppFrame>);
  await screen.findByRole('heading', { name: 'Projets', exact: true });
  await user.click((await screen.findAllByRole('button', { name: /Administrateur|Responsable|Agent|Maire/ }))[0]);
  await user.click(screen.getByText('Se déconnecter', { exact: true }));
  // MAIR-828: lib-components 2 asks for a confirmation before logging out.
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Se déconnecter' }));
  const recovery = await screen.findByRole('button', { name: 'Retour à la connexion', exact: true });
  expect(screen.getByRole('heading', { name: 'Projets', exact: true })).toBeTruthy();
  expect(screen.getByText('La déconnexion n’a pas été confirmée.')).toBeTruthy();
  expect(logoutAndReload).toHaveBeenCalledOnce();
  expect(returnToLogin).not.toHaveBeenCalled();
  await user.click(recovery);
  expect(returnToLogin).toHaveBeenCalledOnce();
});
