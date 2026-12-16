import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { useInstanceRole, useInstanceTimeZone } from '@mairie360/lib-components/react';

// MAIR-1293: the shell's role comes from verified claims only; the helper sets JWT_PUBLIC_KEY to its own key.
const { forgedSessionJwt, sessionPublicKey, signedSessionJwt } = createRequire(import.meta.url)('../support/session-key.cjs');

const request = vi.hoisted(() => ({ cookies: {} }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: name => request.cookies[name] === undefined ? undefined : { value: request.cookies[name] } }) }));
vi.mock('next/font/google', () => ({ Geist: options => ({ variable: options.variable }), Geist_Mono: options => ({ variable: options.variable }) }));
vi.mock('@/app/globals.css', () => ({}));
vi.mock('@mairie360/lib-components/styles.css', () => ({}));
import RootLayout from '@/app/layout';
import DashboardPanel from '@/modules/dashboard/components/DashboardPage/components/DashboardGrid/components/DashboardPanel';
import { frontUrl, setBrowserFrontUrls } from '@/lib/front-urls';

function InstanceContent() {
  return <p>{useInstanceRole()} {useInstanceTimeZone()} <a href={frontUrl('FILES_FRONT_URL')}>Projects</a></p>;
}
beforeEach(() => { request.cookies = {}; vi.stubEnv('JWT_PUBLIC_KEY', sessionPublicKey); vi.stubEnv('FILES_FRONT_URL', 'https://files.mairie.test/work/'); vi.stubEnv('INSTANCE_TIMEZONE', 'Indian/Reunion'); });
afterEach(() => { vi.unstubAllEnvs(); setBrowserFrontUrls({}); });
it('the server layout derives the initial display role and runtime URLs without a network request', async () => {
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('display role must not use a network request'); }));
  let html = renderToStaticMarkup(await RootLayout({ children: <InstanceContent /> }));
  expect(html).toContain('Guest Indian/Reunion');
  expect(html).toContain('href="https://files.mairie.test/work/"');
  expect(html).toContain('data-theme="system"');
  request.cookies.accessToken = forgedSessionJwt({ role: 'Admin' });
  expect(renderToStaticMarkup(await RootLayout({ children: <InstanceContent /> }))).toContain('Guest Indian/Reunion');
  request.cookies.accessToken = signedSessionJwt({ role: 'Admin' });
  request.cookies.mairie360_appearance = encodeURIComponent(JSON.stringify({ v: 1, theme: 'dark', density: 'compact', font_family: 'Arial' }));
  html = renderToStaticMarkup(await RootLayout({ children: <InstanceContent /> }));
  expect(html).toContain('Admin Indian/Reunion');
  // lib-components 2.x is light only (MAIR-933): a saved dark theme is ignored.
  expect(html).not.toContain('data-theme="dark"');
  expect(html).toContain('data-density="compact"');
  expect(html).not.toContain(request.cookies.accessToken);
  expect(fetch).not.toHaveBeenCalled();
});
it.each([
  ['projects', 'Aucun projet récent.', 'Les projets sont temporairement indisponibles.', 'Projets indisponibles.'],
  ['tasks', 'Aucune tâche en attente.', 'Les tâches sont temporairement indisponibles.', 'Tâches indisponibles.'],
  ['events', 'Aucun événement à venir.', 'Les événements sont temporairement indisponibles.', 'Événements indisponibles.'],
])('a %s panel distinguishes confirmed empty data, unavailable data and retained records', (kind, emptyMessage, unavailableMessage, unavailableTitle) => {
  const { rerender } = render(<DashboardPanel title="Source" action="Ouvrir" kind={kind} empty unavailable={false}>Retained record</DashboardPanel>);
  expect(screen.getByText(emptyMessage)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ouvrir' }).disabled).toBe(true);
  expect(screen.queryByText('Retained record')).toBeNull();
  rerender(<DashboardPanel title="Source" action="Ouvrir" kind={kind} empty unavailable>Retained record</DashboardPanel>);
  expect(screen.getByText(unavailableTitle)).toBeTruthy();
  rerender(<DashboardPanel title="Source" action="Ouvrir" href="/confirmed" kind={kind} empty={false} unavailable>Retained record</DashboardPanel>);
  expect(screen.getByText(unavailableMessage)).toBeTruthy();
  expect(screen.getByText('Retained record')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ouvrir' }).getAttribute('href')).toBe('/confirmed');
});
