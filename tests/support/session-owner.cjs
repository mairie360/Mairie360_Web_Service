// Answers of the single BFF to the session this front owns. The BFF relays the authentication API unchanged:
// `POST /auth/refresh` answers the new access token in `Authorization: Bearer` and the rotated refresh token in the
// body, `POST /auth/logout` answers 204. Errors are not typed by the rebuilt contract (`outOfContract`).

/** A successful renewal: the pair the front turns into its two cookies. */
const renewed = (access = 'renewed-access', refresh = 'renewed-refresh') => ({
  body: { refresh_token: refresh },
  headers: { Authorization: `Bearer ${access}` },
});

/** The session is ended at the authentication API. */
const ended = () => ({ status: 204 });

/** A refusal or an outage of the authentication API, relayed by the BFF in its error envelope. */
const refused = (status, message = 'Session expirée') => ({
  status,
  body: { error: { code: status === 401 ? 'UNAUTHORIZED' : status === 409 ? 'CONFLICT' : 'SERVICE_UNAVAILABLE', message, details: [] } },
  outOfContract: true,
});

/** The same answers as `Response`s, for the harness overrides that stand in for the BFF. */
const responses = {
  renewed: (access = 'renewed-access', refresh = 'renewed-refresh') => Response.json({ refresh_token: refresh }, { headers: { Authorization: `Bearer ${access}` } }),
  ended: () => new Response(null, { status: 204 }),
  refused: (status, message = 'Session expirée') => Response.json(refused(status, message).body, { status }),
};

module.exports = { renewed, ended, refused, responses };
