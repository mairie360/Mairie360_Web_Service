'use strict';

// One Ed25519 key pair per test process: `JWT_PUBLIC_KEY` holds its public half, so the auth guard and the role the
// shell shows accept the session JWTs `signedSessionJwt` signs like the authentication service (EdDSA, issuer
// `mairie360-core`, audience `mairie360`). A token signed with another key, or not signed at all, is no session.
const { generateKeyPairSync, sign } = require('node:crypto');

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }), privateKey };
}

const session = keyPair();
process.env.JWT_PUBLIC_KEY = session.publicKeyPem;

/** A session JWT of user `sub` valid for an hour, signed with the key of this process unless `privateKey` is given. */
function signedSessionJwt(claims = {}, { privateKey = session.privateKey } = {}) {
  const payload = { sub: '2', iss: 'mairie360-core', aud: 'mairie360', exp: Math.floor(Date.now() / 1000) + 3600, ...claims };
  const input = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode(payload)}`;
  return `${input}.${sign(null, Buffer.from(input), privateKey).toString('base64url')}`;
}

/** A JWT that carries the claims of a session but a signature of another key: a forged cookie. */
function forgedSessionJwt(claims = {}) {
  return signedSessionJwt(claims, { privateKey: keyPair().privateKey });
}

module.exports = { forgedSessionJwt, keyPair, sessionPublicKey: session.publicKeyPem, signedSessionJwt };
