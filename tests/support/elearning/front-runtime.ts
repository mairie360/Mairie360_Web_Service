import { AsyncLocalStorage } from 'node:async_hooks';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { config as middlewareConfig, middleware } from '../../../src/middleware';

// Simule le navigateur et le runtime Next.js autour du vrai code du front, sans build ni DOM :
// - `fetch` côté navigateur (hors route handler) n'a le droit d'appeler que l'origine du front ;
// - chaque requête same-origin passe par le vrai middleware (matcher compris) puis par le route handler
//   de src/app/**/route.ts choisi comme le ferait l'App Router (segments fixes > [param] > [...catchAll]) ;
// - `fetch` côté serveur (dans un route handler) n'a le droit d'appeler que les services simulés déclarés.
// Tout autre appel réseau est refusé (TypeError, comme un fetch en échec) et consigné dans `violations`.

export const FRONT_ORIGIN = 'http://localhost:5006';
const APP_DIR = path.join(__dirname, '..', '..', '..', 'src', 'app');
const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

type RouteContext = { params: Promise<Record<string, string | string[]>> };
type RouteHandler = (request: NextRequest, context: RouteContext) => Response | Promise<Response>;
type Route = { file: string; segments: string[]; rank: number };

export type FrontCall = { method: string; pathname: string; search: string; route?: string; status?: number; redirectedTo?: string };
export type UpstreamCall = { method: string; url: URL; route: string };

const serverScope = new AsyncLocalStorage<{ route: string }>();

function discoverRoutes(dir = APP_DIR, segments: string[] = []): Route[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return discoverRoutes(path.join(dir, entry.name), [...segments, entry.name]);
    if (entry.name !== 'route.ts') return [];
    // Rang : un segment catch-all coûte plus qu'un paramètre, qui coûte plus qu'un segment fixe.
    const rank = segments.reduce((total, segment) => total + (segment.startsWith('[...') ? 100 : segment.startsWith('[') ? 1 : 0), 0);
    return [{ file: path.join(dir, entry.name), segments, rank }];
  }).sort((a, b) => a.rank - b.rank || b.segments.length - a.segments.length);
}

function matchRoute(route: Route, parts: string[]): Record<string, string | string[]> | undefined {
  const params: Record<string, string | string[]> = {};
  for (let index = 0; index < route.segments.length; index += 1) {
    const segment = route.segments[index];
    if (segment.startsWith('[...')) {
      if (index !== route.segments.length - 1 || parts.length <= index) return undefined;
      params[segment.slice(4, -1)] = parts.slice(index);
      return params;
    }
    if (parts[index] === undefined) return undefined;
    if (segment.startsWith('[')) params[segment.slice(1, -1)] = parts[index];
    else if (segment !== parts[index]) return undefined;
  }
  return parts.length === route.segments.length ? params : undefined;
}

function middlewareApplies(pathname: string): boolean {
  return middlewareConfig.matcher.some((matcher) => new RegExp(`^${matcher}$`).test(pathname));
}

export class FrontRuntime {
  readonly frontCalls: FrontCall[] = [];
  readonly upstreamCalls: UpstreamCall[] = [];
  readonly violations: string[] = [];
  /** Cookie `accessToken` détenu par le navigateur (posé par Login en production). */
  accessToken?: string;
  refreshToken?: string;
  owner?: { origin: string; calls: Array<{method: string; path: string}>; handle: (request: NextRequest) => Promise<Response> | Response };
  private readonly routes = discoverRoutes();
  private originalFetch?: typeof fetch;
  private previousFrontUrl?: string;

  /** @param upstreams origines des services simulés joignables depuis les route handlers. */
  constructor(private readonly upstreams: () => string[]) {}

  get routeFiles(): string[] {
    return this.routes.map((route) => path.relative(path.join(APP_DIR, '..', '..'), route.file));
  }

  install(): void {
    this.originalFetch = globalThis.fetch;
    this.previousFrontUrl = process.env.MAIRIE360_FRONT_URL;
    process.env.MAIRIE360_FRONT_URL = FRONT_ORIGIN;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const pending = this.fetch(input, init);
      this.inFlight.add(pending);
      const settled = () => { this.inFlight.delete(pending); };
      pending.then(settled, settled);
      return pending;
    }) as typeof fetch;
  }

  restore(): void {
    if (this.originalFetch) globalThis.fetch = this.originalFetch;
    if (this.previousFrontUrl === undefined) delete process.env.MAIRIE360_FRONT_URL;
    else process.env.MAIRIE360_FRONT_URL = this.previousFrontUrl;
  }

  /** Requests a test left running, tracked so the next test never receives their answer. */
  private readonly inFlight = new Set<Promise<Response>>();

  /**
   * Waits for the requests a finished test left running (a read the page started just before it unmounted). The
   * middleware verifies the session signature asynchronously, so such a request can otherwise be answered after the
   * next test has reset the cookies and the window, and act on that test's page.
   */
  async settle(): Promise<void> {
    while (this.inFlight.size) await Promise.allSettled([...this.inFlight]);
  }

  reset(): void {
    this.frontCalls.length = 0;
    this.upstreamCalls.length = 0;
    this.violations.length = 0;
    this.accessToken = undefined;
    this.refreshToken = undefined;
  }

  /** Navigation de page (window.location.assign) : seul le middleware s'applique, les pages ne sont pas rendues. */
  async navigate(pathname: string): Promise<{ status: number; location: string | null; setCookie: string | null }> {
    const url = new URL(pathname, FRONT_ORIGIN);
    if (!middlewareApplies(url.pathname)) throw new Error(`${pathname} n'est pas une page protégée par le middleware`);
    const headers = new Headers(this.accessToken ? { cookie: `accessToken=${this.accessToken}` } : {});
    const response = await middleware(new NextRequest(url, { headers }));
    return { status: response.status, location: response.headers.get('location'), setCookie: response.headers.get('set-cookie') };
  }

  private async fetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : String(input), FRONT_ORIGIN);
    const method = (init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const scope = serverScope.getStore();

    if (!scope) {
      if (init.signal?.aborted) throw init.signal.reason ?? new DOMException('This operation was aborted', 'AbortError');
      if (url.origin !== FRONT_ORIGIN) return this.refuse(`navigateur : ${method} ${url.href} ne vise pas l'origine du front`);
      return this.dispatch(method, url, init);
    }
    if (this.owner && url.origin === this.owner.origin) {
      this.owner.calls.push({ method, path: url.pathname });
      return this.owner.handle(new NextRequest(url, { ...init, signal: init.signal ?? undefined }));
    }
    if (!this.upstreams().includes(url.origin)) return this.refuse(`serveur (${scope.route}) : ${method} ${url.href} ne vise aucun service simulé`);
    this.upstreamCalls.push({ method, url, route: scope.route });
    return this.originalFetch!(input, init);
  }

  private refuse(message: string): never {
    this.violations.push(message);
    throw new TypeError('fetch failed');
  }

  private async dispatch(method: string, url: URL, init: RequestInit): Promise<Response> {
    const call: FrontCall = { method, pathname: url.pathname, search: url.search };
    this.frontCalls.push(call);
    const headers = new Headers(init.headers);
    if (!headers.has('origin')) headers.set('origin', FRONT_ORIGIN);
    if (!headers.has('sec-fetch-site')) headers.set('sec-fetch-site', 'same-origin');
    const cookies = [this.accessToken ? `accessToken=${this.accessToken}` : '', this.refreshToken && (url.pathname === '/api' || url.pathname.startsWith('/api/')) ? `refreshToken=${this.refreshToken}` : ''].filter(Boolean);
    if (cookies.length) headers.set('cookie', cookies.join('; '));
    let request = new NextRequest(url, { ...init, method, headers } as ConstructorParameters<typeof NextRequest>[1]);

    if (middlewareApplies(url.pathname)) {
      const response = await middleware(request);
      if (response.headers.get('x-middleware-next') !== '1') {
        // Manual fetch redirects expose only an opaque response in a real browser.
        // Follow-mode retains the previous cross-origin/CORS failure reproduction.
        call.status = response.status;
        call.redirectedTo = response.headers.get('location') ?? undefined;
        if (init.redirect === 'manual' && call.redirectedTo) {
          return new Proxy(new Response(null), {
            get(target, property) {
              if (property === 'type') return 'opaqueredirect';
              if (property === 'status') return 0;
              if (property === 'ok') return false;
              if (property === 'headers') return new Headers();
              const value = Reflect.get(target, property, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          });
        }
        return response;
      }
      const overridden = new Headers();
      for (const name of (response.headers.get('x-middleware-override-headers') ?? '').split(',').filter(Boolean)) {
        const value = response.headers.get(`x-middleware-request-${name}`);
        if (value !== null) overridden.set(name, value);
      }
      request = new NextRequest(url, { ...init, method, headers: overridden } as ConstructorParameters<typeof NextRequest>[1]);
    }

    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    for (const route of this.routes) {
      const params = matchRoute(route, parts);
      if (!params) continue;
      const relative = path.relative(path.join(APP_DIR, '..', '..'), route.file);
      call.route = relative;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const handlers = require(route.file) as Partial<Record<string, RouteHandler>>;
      const handler = handlers[method];
      if (!handler) {
        call.status = 405;
        const allow = HTTP_METHODS.filter((candidate) => handlers[candidate]).join(', ');
        return new Response(null, { status: 405, headers: { Allow: allow } });
      }
      const response = await serverScope.run({ route: relative }, () => handler(request, { params: Promise.resolve(params) }));
      call.status = response.status;
      for (const cookie of response.headers.getSetCookie()) {
        const [name,value] = cookie.split(';')[0].split('=');
        if (name === 'accessToken') this.accessToken = /Max-Age=0/i.test(cookie) ? undefined : decodeURIComponent(value);
        if (name === 'refreshToken') this.refreshToken = /Max-Age=0/i.test(cookie) ? undefined : decodeURIComponent(value);
      }
      return response;
    }
    call.status = 404;
    return new Response(null, { status: 404 });
  }
}
