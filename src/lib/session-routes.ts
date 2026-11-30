import type { NextRequest } from 'next/server';
import { configuredBffUrl, forwardToBff } from './bff-proxy';

/**
 * Session reads kept under their former `/api/...` addresses for the sections that call them: both are
 * operations of the single BFF's contract (`GET /me`, `GET /session/me`), forwarded like any other data path.
 */
export const sessionIdentity = (request: NextRequest) => forwardToBff(request, configuredBffUrl(), '/me');
export const sessionContext = (request: NextRequest) => forwardToBff(request, configuredBffUrl(), '/session/me');
