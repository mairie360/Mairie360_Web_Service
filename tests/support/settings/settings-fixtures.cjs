// Réponses BFF conformes aux contrats (validées dans network-contract.test.cjs) et session des tests.

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
// Signed like the authentication service with the key of `JWT_PUBLIC_KEY` (`../session-key.cjs`): the guard checks it.
const ACCESS_TOKEN = require('../session-key.cjs').signedSessionJwt({ sub: '1' });

/** SettingsProfile (BFF_Settings). */
function profile(overrides = {}) {
  return { first_name: 'Anne Marie', last_name: 'Le Gall', email: 'anne.le-gall@mairie.test', phone: '+33123456789', ...overrides };
}

/** Élément de SettingsBootstrap.sessions (BFF_Settings). */
function session(id, overrides = {}) {
  return {
    id,
    device_info: 'Firefox sur Linux',
    ip_address: '192.0.2.10',
    created_at: '2026-09-15T08:00:00Z',
    expires_at: '2026-09-22T08:00:00Z',
    revoked_at: null,
    ...overrides,
  };
}

/** SettingsAppearance (BFF_Settings). */
function appearance(overrides = {}) {
  return { theme: 'system', density: 'normal', font_family: 'Marianne', font_size: 16, ...overrides };
}

/** SettingsGeneral (BFF_Settings). */
function general(overrides = {}) {
  return { language: 'fr', timezone: 'Europe/Paris', date_format: 'DD/MM/YYYY', home_page: '/dashboard', auto_open_notifications: false, autosave: true, ...overrides };
}

/** SettingsNotifications (BFF_Settings). */
function notifications(overrides = {}) {
  return { email: true, push: false, desktop: true, messages: true, projects: true, calendar: false, system_updates: true, login_alerts: false, training: true, email_frequency: 'daily', ...overrides };
}

/** SettingsBootstrap (BFF_Settings). `sources` is merged key by key so a test can override one source only. */
function bootstrap(overrides = {}) {
  const { sources, ...rest } = overrides;
  return {
    profile: profile(),
    sessions: [session('s-1')],
    // MAIR-892: the session of the page and the ended ones.
    current_session_id: 's-1',
    session_history: [session('s-0', { device_info: 'Chrome sur Windows', revoked_at: '2026-09-10T08:00:00Z' })],
    appearance: appearance(),
    general: general(),
    notifications: notifications(),
    sources: sources && typeof sources === 'object' && !Array.isArray(sources)
      ? { sessions: 'available', session_history: 'available', preferences: 'available', notifications: 'available', ...sources }
      : sources === undefined ? { sessions: 'available', session_history: 'available', preferences: 'available', notifications: 'available' } : sources,
    ...rest,
  };
}

const ERROR_CODES = { 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'TOO_MANY_REQUESTS', 500: 'INTERNAL_ERROR', 502: 'BAD_GATEWAY', 503: 'SERVICE_UNAVAILABLE', 504: 'GATEWAY_TIMEOUT' };

/** ErrorResponse (BFF_Settings) : enveloppe d'erreur commune aux BFFs, { error: { code, message, details } }. */
function error(message, status = 500) {
  return { error: { code: ERROR_CODES[status] ?? 'INTERNAL_ERROR', message, details: [] } };
}

/** Answer of `GET /search`: one group per module that answered, and the modules that could not. */
function searchResult() {
  return {
    groups: [
      { module: 'projects', items: [{ kind: 'task', id: 9, title: 'Agenda du conseil', excerpt: 'Préparer l’ordre du jour', parent_id: 7, updated_at: '2026-11-20T09:00:00Z' }] },
      { module: 'calendar', items: [{ kind: 'event', id: 4, title: 'Agenda partagé', excerpt: null, parent_id: null, updated_at: '2026-12-03T10:00:00Z' }] },
      { module: 'elearning', items: [{ kind: 'course', id: 3, title: 'Agents et RGPD', excerpt: 'Module d’initiation', parent_id: null, updated_at: '2026-10-01T08:00:00Z' }] },
    ],
    unavailable: ['messages'],
  };
}

/**
 * Réponse de succès conforme pour chaque opération du contrat BFF_Settings, et corps envoyé par le navigateur.
 * Une opération ajoutée au contrat sans entrée ici fait échouer les tests : il faut la mocker explicitement.
 */
const SETTINGS_OPERATIONS = {
  'GET /settings/bootstrap': { reply: { body: bootstrap() } },
  'PATCH /settings/profile': { send: { first_name: 'Anne' }, reply: { body: profile({ first_name: 'Anne' }) } },
  'PATCH /settings/notifications': { send: { email: false }, reply: { body: notifications({ email: false }) } },
  'PATCH /settings/appearance': { send: { theme: 'dark' }, reply: { body: appearance({ theme: 'dark' }) } },
  'PATCH /settings/general': { send: { language: 'fr' }, reply: { body: general() } },
  // MAIR-807: second factor.
  // MAIR-1231: the photo travels as raw bytes (a WebP), answered as image/webp.
  'PUT /settings/profile/photo': { sendRaw: Buffer.from('RIFF\0\0\0\0WEBPVP8 photo'), reply: { status: 204 } },
  'GET /settings/profile/photo': { reply: { raw: Buffer.from('RIFF\0\0\0\0WEBPVP8 photo'), contentType: 'image/webp' } },
  'DELETE /settings/profile/photo': { reply: { status: 204 } },
  // The global search of the shared header: results of the other modules, one module that could not answer.
  'GET /search': { path: '/search?q=ag', reply: { body: searchResult() } },
  'GET /settings/2fa': { reply: { body: { enabled: true, backup_codes_remaining: 8 } } },
  'POST /settings/2fa/setup': { reply: { body: { secret: 'JBSWY3DPEHPK3PXP', otpauth_uri: 'otpauth://totp/Mairie360:agent?secret=JBSWY3DPEHPK3PXP&issuer=Mairie360' } } },
  'POST /settings/2fa/confirm': { send: { code: '123456' }, reply: { body: { backup_codes: Array.from({ length: 10 }, (_, index) => `ab${index}c-d${index}ef`) } } },
  'POST /settings/2fa/disable': { send: { password: 'secret', code: '123456' }, reply: { status: 204 } },
  'POST /settings/2fa/backup-codes': { send: { code: '123456' }, reply: { body: { backup_codes: Array.from({ length: 10 }, (_, index) => `cd${index}e-f${index}gh`) } } },
  // MAIR-811: passkeys.
  'GET /settings/passkeys': { reply: { body: [{ id: 12, label: 'Ordinateur de la mairie', provider: 'Google Password Manager', created_at: '2026-11-17T09:30:00+00:00', last_used_at: null }] } },
  // MAIR-1286: the BFF asks for the current password (or a second-factor code) before it hands out a challenge.
  'POST /settings/passkeys/options': { send: { current_password: 'secret' }, reply: { body: { options: { publicKey: { challenge: 'Y2hhbGxlbmdl', user: { id: 'dXNlcg', name: 'agent', displayName: 'Agent' } } } } } },
  'POST /settings/passkeys': { send: { label: 'Téléphone', credential: { id: 'cred' } }, reply: { status: 201, body: { id: 13, label: 'Téléphone', provider: null, created_at: '2026-11-17T09:30:00+00:00', last_used_at: null } } },
  'DELETE /settings/passkeys/{id}': { path: '/settings/passkeys/12', reply: { status: 204 } },
  // MAIR-892 / MAIR-876: sessions and password (Settings V2).
  'DELETE /settings/sessions/{id}': { path: '/settings/sessions/s-2', reply: { body: { sessions: [session('s-1')], session_history: [session('s-2', { revoked_at: '2026-09-16T08:00:00Z' })] } } },
  'POST /settings/sessions/revoke-others': { reply: { body: { sessions: [session('s-1')], session_history: [session('s-2', { revoked_at: '2026-09-16T08:00:00Z' })], revoked: 1 } } },
  'POST /settings/password': { send: { current_password: 'ancien-ancien', new_password: 'nouveau-nouveau' }, reply: { status: 204 } },
};

module.exports = { ACCESS_TOKEN, searchResult, profile, session, appearance, general, notifications, bootstrap, error, SETTINGS_OPERATIONS };
