// Liveness / readiness probe of the pod: a static answer, outside the middleware (its matcher skips `/api`), with
// no page render and no call to any other service, so a probe costs nothing and only fails when the server is down.
export const dynamic = 'force-static';

export function GET() {
  return new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
