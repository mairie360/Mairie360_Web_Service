import { it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';

import { RoleMemberRow } from './RoleMemberRow';

const user = (overrides = {}) => ({
  id: 7, first_name: 'Camille', last_name: 'Durand', email: 'camille.durand@mairie.fr', phone: null, roles: [{ id: 6, name: 'Urbanisme' }],
  account_status: 'active', last_login_at: null, active_sessions: 0, ...overrides,
}) as never;

it('MAIR-1262 shows the initials, the name, the e-mail, the service and the state of a holder', async () => {
  const { container } = render(<ul><RoleMemberRow user={user({ service: { id: 4, name: 'Urbanisme' }, account_status: 'suspended' })} /></ul>);
  const row = screen.getByRole('listitem');
  expect(row).toHaveTextContent('Camille Durand');
  expect(row).toHaveTextContent('camille.durand@mairie.fr');
  expect(row).toHaveTextContent('CD');
  expect(row.querySelector('.role-member-service')).toHaveTextContent('Urbanisme');
  expect(row.querySelector('[data-status="suspended"]')).toHaveTextContent('Suspendu');
  expect((await axe(container)).violations).toEqual([]);
});

it('MAIR-1262 names the absence of a service', () => {
  render(<ul><RoleMemberRow user={user()} /></ul>);
  expect(screen.getByText('Aucun service')).toBeInTheDocument();
  expect(screen.getByText('Actif')).toBeInTheDocument();
});
