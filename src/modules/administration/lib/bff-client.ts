import { sessionFetch } from '@mairie360/lib-components/browser';
import axios, { type AxiosAdapter } from 'axios';
import { getBffMairie360 } from '@mairie360/bff-mairie360-openapi/endpoints/bffMairie360';
import { navigateToLogin } from './logout';

export type BffErrorDetail = { path?: string; message: string };

export class BffRequestError extends Error {
  readonly status: number;
  /** `error.details[]` of the shared ErrorResponse envelope, for field-level messages (MAIR-514). */
  readonly details: readonly BffErrorDetail[];
  /** `error.message` of the envelope: never shown, only read for the field a 400 names (MAIR-1421). */
  readonly serviceMessage: string | undefined;

  constructor(status: number, body?: unknown) {
    super(`Erreur BFF (${status})`);
    this.name = "BffRequestError";
    this.status = status;
    const message = (body as { error?: { message?: unknown } } | null | undefined)?.error?.message;
    this.serviceMessage = typeof message === "string" ? message : undefined;
    const details = (body as { error?: { details?: unknown } } | null | undefined)?.error?.details;
    this.details = Array.isArray(details)
      ? details.flatMap((detail: unknown) => {
        const item = detail as { path?: unknown; message?: unknown } | null;
        return typeof item?.message === "string"
          ? [{ path: typeof item.path === "string" ? item.path : undefined, message: item.message }]
          : [];
      })
      : [];
  }
}

export class BffNavigationRequiredError extends Error {
  constructor() {
    super("Une redirection nécessite de rouvrir la page d’administration.");
    this.name = "BffNavigationRequiredError";
  }
}

function createRequestHeaders(init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.delete('Authorization');

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return headers;
}

/** The ErrorResponse envelope of a refusal, when the body is JSON; never throws. */
async function readErrorBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export async function requestBff<T>(path: string, init: RequestInit = {}) {
  const response = await sessionFetch(path, {
    ...init,
    headers: createRequestHeaders(init),
    redirect: "manual",
    cache: 'no-store',
    credentials: 'same-origin',
  });

  init.signal?.throwIfAborted();

  // An opaque response exposes no safe destination or body. Return directly to
  // validated Login without revocation, repeated navigation or replaying a write.
  if (response.type === "opaqueredirect") {
    navigateToLogin();
    throw new BffNavigationRequiredError();
  }

  if (!response.ok) {
    if (response.status === 401) navigateToLogin();
    throw new BffRequestError(response.status, await readErrorBody(response));
  }

  if (response.status === 204) return undefined as T;

  const body = await response.text();
  if (!body) return undefined as T;

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return body as T;

  return JSON.parse(body) as T;
}

/**
 * MAIR-910 F13 « Se reconnecter »: renews the session through the front's refresh route (the refresh token
 * cookie stays HttpOnly). Resolves to whether a session is back.
 */
export async function reconnectSession(): Promise<boolean> {
  try {
    const response = await sessionFetch('/api/auth/refresh', { method: 'POST', redirect: 'manual', cache: 'no-store', credentials: 'same-origin' });
    return response.ok;
  } catch {
    return false;
  }
}

// The generated operations of the published BFF User contract own every path: axios only carries the
// request through requestBff, which keeps the same-origin cookie, redirect and 401 handling.
export function createUserClient(request: typeof requestBff = requestBff) {
  const contractAdapter: AxiosAdapter = async (config) => {
    const data = await request<unknown>(axios.getUri(config), {
      method: (config.method ?? 'get').toUpperCase(),
      headers: config.headers.toJSON() as Record<string, string>,
      body: typeof config.data === 'string' ? config.data : undefined,
      signal: (config.signal as AbortSignal | undefined) ?? undefined,
    });
    return {
      data,
      status: data === undefined ? 204 : 200,
      statusText: data === undefined ? 'No Content' : 'OK',
      headers: {},
      config,
    };
  };
  return getBffMairie360(axios.create({ adapter: contractAdapter, headers: { Accept: 'application/json' } }));
}

export const bffUser = createUserClient();
