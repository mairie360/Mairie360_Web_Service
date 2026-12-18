// MAIR-1388: `server.start` of the comparison plan (design-match.json). Starts the simulated BFF on 4010 and the
// production build of the front (`NODE_ENV=production node server.cjs`, after `npm run build`) on 5000, pointed at
// it. The engine waits for http://127.0.0.1:4010/__design-match/ready, which answers once the front answers.
//
//   npm run build && node design-match/start.mjs

import { spawn } from 'node:child_process';
import { get } from 'node:http';
import { fileURLToPath } from 'node:url';

import { sessionPublicKey, startMockBff } from './mock-bff.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const FRONT = 'http://127.0.0.1:5000';

// A loopback probe of the local build (node:http: the front only listens on 127.0.0.1, no TLS involved).
const frontReady = () =>
  new Promise(resolve => {
    const request = get(`${FRONT}/`, { timeout: 2000 }, response => {
      response.resume();
      resolve(response.statusCode < 500);
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(false));
  });

const bff = await startMockBff({ frontReady, log: line => console.log(`[mock-bff] ${line}`) });
console.log(`[mock-bff] ${bff.url}`);

const front = spawn(process.execPath, ['server.cjs'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOSTNAME: '127.0.0.1',
    PORT: '5000',
    MAIRIE360_BFF_URL: bff.url,
    MAIRIE360_FRONT_URL: `${FRONT}/`,
    // Reserved destination: a page without session would open it, the comparison always has one.
    LOGIN_FRONT_URL: 'http://login.invalid/',
    COMMUNE_NAME: 'Saint-André',
    // MAIR-1463: the comparison shows every feature, like the other local and test stacks.
    FEATURE_FLAGS: '*',
    // The guard verifies the session cookie against it (lib-components 3): the key of the simulated BFF's session.
    JWT_PUBLIC_KEY: sessionPublicKey,
    TZ: process.env.TZ ?? 'Europe/Paris',
  },
});

const stop = async code => { front.kill('SIGTERM'); await bff.close(); process.exit(code); };
front.on('exit', code => { console.error(`[design-match] the front stopped (${code})`); bff.close().then(() => process.exit(code ?? 1)); });
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
