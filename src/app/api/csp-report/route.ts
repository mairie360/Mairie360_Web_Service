/**
 * Content-Security-Policy violation reports (`report-to csp-endpoint` and `report-uri /api/csp-report` of the
 * policy set by the middleware): received here, logged as one sanitized line each, never forwarded to the BFF.
 */
export { receiveCspReport as POST } from '@/lib/csp-report';
