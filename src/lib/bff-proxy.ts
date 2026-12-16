import { NextRequest } from 'next/server';
import { proxyPublishedBffRequest } from '@mairie360/lib-components/next';
import contractPathsFile from '../../contracts/contract-paths.json';
import { browserPaths, bySpecificity } from './contract-paths';
import { sessionOwner } from './session-owner';

// A literal path wins over a parameterised one, whatever the order of the contract (see contract-paths.ts). The
// session renewal and end stay out: the browser renews through `/api/auth/refresh` of this front only.
const contractPaths = bySpecificity(browserPaths(contractPathsFile));

type RouteContext = { params: Promise<{ path: string[] }> };

export function configuredBffUrl() {
  const value = (process.env.MAIRIE360_BFF_URL ?? process.env.BFF_MAIRIE360_BASE_URL)?.trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return '';
    return value.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export async function forwardToBff(request: NextRequest, baseUrl: string, path: string | string[]) {
  // Browser authorization never substitutes for the server's HttpOnly cookie.
  request.headers.delete('authorization');
  return proxyPublishedBffRequest(request, typeof path === 'string' ? path.slice(1).split('/') : path, {
    baseUrl: () => baseUrl,
    paths: contractPaths,
    frontUrl: () => process.env.MAIRIE360_FRONT_URL?.trim() ?? '',
    // A 401 is renewed here, through the single BFF: this front never asks Login to renew its session.
    session: sessionOwner,
  });
}

export async function proxyBffRequest(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  return forwardToBff(request, configuredBffUrl(), path);
}
