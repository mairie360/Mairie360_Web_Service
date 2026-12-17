import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { Feature } from '@/components/Feature';

// MAIR-1463: the root layout reads FEATURE_FLAGS on the server and hands the flags to the client components.
const { sessionPublicKey } = createRequire(import.meta.url)('../support/session-key.cjs');

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/font/google', () => ({ Geist: options => ({ variable: options.variable }), Geist_Mono: options => ({ variable: options.variable }) }));
vi.mock('@/app/globals.css', () => ({}));
vi.mock('@mairie360/lib-components/styles.css', () => ({}));
import RootLayout from '@/app/layout';

const page = <Feature name="project-budget"><button type="button">Saisir le budget</button></Feature>;

beforeEach(() => { vi.stubEnv('JWT_PUBLIC_KEY', sessionPublicKey); vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 }))); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('without FEATURE_FLAGS, the layout hides every feature', async () => {
  vi.stubEnv('FEATURE_FLAGS', '');
  expect(renderToStaticMarkup(await RootLayout({ children: page }))).not.toContain('Saisir le budget');
});

it('with FEATURE_FLAGS listing it, or `*`, the layout shows the feature', async () => {
  vi.stubEnv('FEATURE_FLAGS', 'project-budget');
  expect(renderToStaticMarkup(await RootLayout({ children: page }))).toContain('Saisir le budget');
  vi.stubEnv('FEATURE_FLAGS', 'calendar-sync');
  expect(renderToStaticMarkup(await RootLayout({ children: page }))).not.toContain('Saisir le budget');
  vi.stubEnv('FEATURE_FLAGS', '*');
  expect(renderToStaticMarkup(await RootLayout({ children: page }))).toContain('Saisir le budget');
});
