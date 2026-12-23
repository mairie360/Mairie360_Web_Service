import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';

// Only Core API signs session tokens (MAIR-680): EdDSA JWTs under the `kid` of its Ed25519 key.
// The run's key pair comes from stack_secrets.sh (e2e_test.sh): Core gets it, the other services
// only the public key, and the journeys sign the session of a seeded user with the private one,
// exactly like Core would. The front only checks the `exp` claim before relaying the cookie as a
// Bearer token, and the BFF reads the user's role from the token's `role` claim, as Login issues it.
// The stacks run the production image, whose session cookies are host-only and Secure: `__Host-accessToken` on `/`,
// `__Secure-refreshToken` on `/api`. Chromium keeps Secure cookies on http://localhost, the origin the runner opens.
export const ACCESS_TOKEN_COOKIE = '__Host-accessToken';
export const REFRESH_TOKEN_COOKIE = '__Secure-refreshToken';

/** A session cookie of this front, with the attributes its prefix requires (Secure, host-only). */
export function sessionCookie(baseURL: string, name: string, value: string, path = '/') {
  return { name, value, domain: new URL(baseURL).hostname, path, secure: true, httpOnly: true, sameSite: 'Strict' as const };
}

export interface SeededUser {
  /** `users.id` in init-test.sql (claim `sub`). */
  id: string;
  /** Role Login would put in the token (claim `role`). */
  role: 'Admin' | 'Maire' | 'Responsable' | 'User' | 'Guest';
}

/** Private key of the run (PEM, `\n`-escaped line breaks accepted) and the `kid` Core gives its tokens. */
function signingKey() {
  const pem = process.env.E2E_JWT_PRIVATE_KEY ?? process.env.JWT_PRIVATE_KEY;
  if (!pem) {
    throw new Error('E2E_JWT_PRIVATE_KEY is not set: run ./e2e_test.sh, or source ./stack_secrets.sh first.');
  }
  const key = createPrivateKey(pem.replace(/\\n/g, '\n'));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('E2E_JWT_PRIVATE_KEY is not an Ed25519 key.');
  // RFC 7638 thumbprint of the public key, computed like mairie360_api_lib does.
  const { x } = createPublicKey(key).export({ format: 'jwk' });
  const kid = createHash('sha256').update(`{"crv":"Ed25519","kty":"OKP","x":"${x}"}`).digest('base64url');
  return { key, kid };
}

/** Seeded users of init-test.sql, by what they may do in this front. */
export const users: Record<'manager' | 'member' | 'sender' | 'recipient' | 'outsider' | 'learner' | 'trainer' | 'notified' | 'watched' | 'mover', SeededUser> = {
  /** Admin: owns the project the journeys create, and its task. */
  manager: { id: process.env.E2E_MANAGER_USER_ID ?? '2', role: 'Admin' },
  /** User: is not a member of that project and is not assigned its task. */
  member: { id: process.env.E2E_MEMBER_USER_ID ?? '3', role: 'User' },
  /** Messaging, "Perf Tester" (the manager): writes the direct message. */
  sender: { id: process.env.E2E_MANAGER_USER_ID ?? '2', role: 'Admin' },
  /** Messaging, "Membre Lecteur" (the member): receives it. */
  recipient: { id: process.env.E2E_MEMBER_USER_ID ?? '3', role: 'User' },
  /** Messaging, "Agent Externe": takes part in no conversation. */
  outsider: { id: process.env.E2E_OUTSIDER_USER_ID ?? '4', role: 'User' },
  /** E-learning, "Agent Externe": a plain agent enrolled in the seeded course. */
  learner: { id: process.env.E2E_OUTSIDER_USER_ID ?? '4', role: 'User' },
  /** E-learning, "Admin Formation": administrator, enrols agents in courses. */
  trainer: { id: process.env.E2E_TRAINER_USER_ID ?? '5', role: 'Admin' },
  /** Bell journeys (MAIR-1400), "Nora Cloche" of e2e/seed/notifications.sql: receives every kind of notification. */
  notified: { id: '60', role: 'User' },
  /** Bell journeys, "Léo Veille": one of its sessions was used from another device (sign-in alert). */
  watched: { id: '61', role: 'User' },
  /** Settings journey (MAIR-1512), "Camille Départ" of e2e/seed/settings.sql: changes its e-mail address. */
  mover: { id: '62', role: 'User' },
};

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url');
}

/** EdDSA JWT signed like Core API signs it (claims sub + role + exp + iss + aud). */
export function mintAccessToken(user: SeededUser, ttlSeconds = 3600) {
  const { key, kid } = signingKey();
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64url(
    JSON.stringify({ sub: user.id, role: user.role, exp: now + ttlSeconds, iss: 'mairie360-core', aud: 'mairie360' }),
  );
  const signature = sign(null, Buffer.from(`${header}.${payload}`), key).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

/** Cookie header of a signed-in user, for direct requests to the front (refusal checks). */
export function cookieHeader(user: SeededUser) {
  return `${ACCESS_TOKEN_COOKIE}=${mintAccessToken(user)}`;
}

/** Signs the browser context in as a seeded user, as Login would after a successful sign-in. */
export async function signInAs(context: BrowserContext, baseURL: string, user: SeededUser) {
  await context.addCookies([sessionCookie(baseURL, ACCESS_TOKEN_COOKIE, mintAccessToken(user))]);
}

const AUTH_API_URL = process.env.E2E_AUTH_API_URL ?? 'http://localhost:3007';

export interface RealSession {
  /** The JWT the authentication API signed, from its `Authorization` response header. */
  accessToken: string;
  /** The opaque refresh token of the session, from the body. */
  refreshToken: string;
}

/**
 * Signs a seeded account in on the real authentication API (password sign-in, `first_connect` cleared in
 * init-test.sql), like Login does: the session exists in Postgres and Redis, so it can be renewed and revoked.
 */
export async function signInOnAuthApi(
  request: import('@playwright/test').APIRequestContext,
  email: string,
  password = 'password_template',
): Promise<RealSession> {
  const response = await request.post(`${AUTH_API_URL}/api/v1/auth/login`, {
    data: { email, password, device_info: 'e2e session' },
  });
  if (response.status() !== 200) throw new Error(`Sign-in on the authentication API answered ${response.status()}.`);
  const accessToken = (response.headers()['authorization'] ?? '').replace(/^Bearer\s+/i, '');
  const { refresh_token: refreshToken } = await response.json();
  if (!accessToken || typeof refreshToken !== 'string') throw new Error('The authentication API opened no session.');
  return { accessToken, refreshToken };
}

/** Uses the token of an e-mail change link on the authentication API, as the `/confirm-email` page of Login does. */
export async function confirmEmailOnAuthApi(request: import('@playwright/test').APIRequestContext, token: string) {
  const response = await request.post(`${AUTH_API_URL}/api/v1/auth/confirm_email`, { data: { token } });
  if (response.status() !== 200) throw new Error(`The e-mail confirmation on the authentication API answered ${response.status()}.`);
}

/** Ends a session on the authentication API (revokes its refresh token and publishes the revocation). */
export async function revokeOnAuthApi(request: import('@playwright/test').APIRequestContext, session: RealSession) {
  const response = await request.post(`${AUTH_API_URL}/api/v1/auth/logout`, { data: { refresh_token: session.refreshToken } });
  if (response.status() >= 300) throw new Error(`Revocation on the authentication API answered ${response.status()}.`);
}
