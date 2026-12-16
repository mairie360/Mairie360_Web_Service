/**
 * Receiver of the Content-Security-Policy violation reports. Browsers post them without credentials, in two
 * shapes: `application/csp-report` (`report-uri`, one `{"csp-report": {...}}` object) and
 * `application/reports+json` (Reporting API, an array of `{type: "csp-violation", body: {...}}`). The route
 * is public, so the body is capped and nothing of it is echoed: each violation becomes one log line with the
 * directive, the origin (or keyword) of what was blocked and the path of the page, without query string,
 * fragment or any other field.
 */

/** Largest body read, in bytes: a report is well under 2 kB; larger bodies are refused unread. */
export const CSP_REPORT_MAX_BYTES = 16 * 1024;
/**
 * Most bytes of an oversized body drained, unread, before the 413: cancelling the stream at once would close the
 * connection under the answer, so the rest of a reasonable upload is read and dropped. Past this, the upload is
 * cancelled and the client may see the connection closed instead.
 */
export const CSP_REPORT_DRAIN_BYTES = 1024 * 1024;
/** Most violations logged per request (the Reporting API batches them). */
export const CSP_REPORT_MAX_ENTRIES = 10;
const ACCEPTED_TYPES = ['application/csp-report', 'application/reports+json', 'application/json'];

export interface CspViolationSummary {
  directive: string;
  blocked: string;
  documentPath: string;
}

class BodyTooLarge extends Error {}

/** Reads at most `limit` bytes of the body, from the stream (a Content-Length header can lie or be absent). */
async function readCapped(request: Request, limit: number): Promise<string> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLarge();
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const next = async (): Promise<void> => {
    const { done, value } = await reader.read();
    if (done) return;
    size += value.byteLength;
    if (size > limit) return drain();
    chunks.push(value);
    return next();
  };
  // Over the cap: nothing more is kept; the rest is read and dropped so that the 413 reaches the client.
  const drain = async (): Promise<never> => {
    chunks.length = 0;
    if (size > CSP_REPORT_DRAIN_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge();
    }
    const { done, value } = await reader.read();
    if (done) throw new BodyTooLarge();
    size += value.byteLength;
    return drain();
  };
  await next();
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(body);
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** A directive name (`style-src-attr`), or `unknown`. */
function directiveOf(value: string): string {
  const directive = value.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return /^[a-z][a-z-]{0,39}$/.test(directive) ? directive : 'unknown';
}

/** The origin of a blocked URL, or the CSP keyword the browser reports (`inline`, `eval`…), never a path. */
function blockedOf(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return 'none';
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'ws:' || url.protocol === 'wss:') return url.origin;
    return /^[a-z][a-z0-9+.-]{0,19}:$/.test(url.protocol) ? url.protocol.slice(0, -1) : 'other';
  } catch {
    const keyword = trimmed.toLowerCase();
    return /^[a-z][a-z-]{0,31}$/.test(keyword) ? keyword : 'other';
  }
}

/** The path of the page, without query string nor fragment, printable characters only. */
function pathOf(value: string): string {
  try {
    const path = new URL(value.trim()).pathname;
    return path.replace(/[^\x21-\x7e]/g, '').slice(0, 200) || '/';
  } catch {
    return 'unknown';
  }
}

/** The violations of a parsed report body, in both report formats. */
export function summarizeCspReports(payload: unknown): CspViolationSummary[] {
  const entries = Array.isArray(payload) ? payload : [payload];
  return entries.slice(0, CSP_REPORT_MAX_ENTRIES).flatMap((entry): CspViolationSummary[] => {
    if (!entry || typeof entry !== 'object') return [];
    const legacy = (entry as Record<string, unknown>)['csp-report'];
    if (legacy && typeof legacy === 'object') {
      const report = legacy as Record<string, unknown>;
      return [{
        directive: directiveOf(text(report['effective-directive']) || text(report['violated-directive'])),
        blocked: blockedOf(text(report['blocked-uri'])),
        documentPath: pathOf(text(report['document-uri'])),
      }];
    }
    const { type, body } = entry as { type?: unknown; body?: unknown };
    if (type !== 'csp-violation' || !body || typeof body !== 'object') return [];
    const report = body as Record<string, unknown>;
    return [{
      directive: directiveOf(text(report.effectiveDirective)),
      blocked: blockedOf(text(report.blockedURL)),
      documentPath: pathOf(text(report.documentURL)),
    }];
  });
}

const noContent = (status = 204) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

/** `POST /api/csp-report`: 204 once logged, 413 / 415 / 400 for a body it does not read. No authentication. */
export async function receiveCspReport(request: Request): Promise<Response> {
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) return noContent(415);
  let payload: unknown;
  try {
    payload = JSON.parse(await readCapped(request, CSP_REPORT_MAX_BYTES));
  } catch (error) {
    return noContent(error instanceof BodyTooLarge ? 413 : 400);
  }
  for (const { directive, blocked, documentPath } of summarizeCspReports(payload)) {
    console.warn(`[csp-report] directive=${directive} blocked=${blocked} document=${documentPath}`);
  }
  return noContent();
}
