import process from 'node:process';
import console from 'node:console';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { isAcceptedContractVersion } from './contract-version.mjs';
import { contractPathsFile } from './contract-paths.mjs';

// Contrat unique du front : le paquet publié du BFF associé, épinglé en version exacte dans package.json
// (release X.Y.Z, ou paquet dev/staging d'un commit du main du BFF, voir contract-version.mjs).
// Le paquet ne contient que la sortie orval (endpoints/*.ts + model/*.ts) : le code importe ses types depuis
// `@mairie360/bff-mairie360-openapi/model`, et contracts/openapi.json (liste blanche du proxy, mock des tests)
// en est reconstruit par tests/support/orval-contract.ts, partagé avec les BFFs. Jamais copié d'un checkout.
// contracts/contract-paths.json is generated from it: the paths, methods and request media types, all that the
// proxy, the guard and the WebSocket relay read at run time (the full document stays for the tests).
//   --sync   (alias --generate) : reconstruit contracts/openapi.json depuis le paquet installé
//   --check  : échoue si la version n'est pas une version exacte acceptée, si le paquet installé diffère de package.json
//              ou si contracts/openapi.json n'est plus la reconstruction du paquet

const CONTRACT_PACKAGE = '@mairie360/bff-mairie360-openapi';
const mode = process.argv[2] ?? '--check';
const spec = resolve('contracts/openapi.json');
const pathsSpec = resolve('contracts/contract-paths.json');
const require = createRequire(import.meta.url);

function pinnedVersion() {
  const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
  const pinned = dependencies[CONTRACT_PACKAGE];
  if (!isAcceptedContractVersion(pinned)) {
    throw new Error(`${CONTRACT_PACKAGE} must be a dependency pinned to an exact published version (X.Y.Z, 0.0.0-dev.<sha40>, 0.0.0-staging.<sha40>, 0.0.0-dev-<sha7> or 0.0.0-staging-<sha7>), found: ${pinned ?? 'missing'}.`);
  }
  const openapiPackages = Object.keys({ ...dependencies, ...devDependencies }).filter((name) => /openapi/i.test(name));
  if (openapiPackages.length !== 1) throw new Error(`Un seul contrat de BFF est autorisé (trouvé : ${openapiPackages.join(', ')}).`);
  return pinned;
}

function publishedContract(pinned) {
  require('../tests/support/load-ts.cjs');
  const { loadOrvalContract, resolveOrvalPackage } = require('../tests/support/orval-contract.ts');
  const { version } = resolveOrvalPackage(CONTRACT_PACKAGE);
  if (version !== pinned) throw new Error(`${CONTRACT_PACKAGE}@${version} est installé mais package.json épingle ${pinned} : lancer npm ci.`);
  const { document } = loadOrvalContract(CONTRACT_PACKAGE);
  const contract = { openapi: '3.1.0', info: { title: document.info.title, version }, paths: document.paths, components: document.components };
  return contract;
}

const version = pinnedVersion();
const contract = publishedContract(version);
const expected = `${JSON.stringify(contract, null, 2)}\n`;
const expectedPaths = contractPathsFile(contract);

if (mode === '--sync' || mode === '--generate') {
  mkdirSync(resolve('contracts'), { recursive: true });
  writeFileSync(spec, expected);
  writeFileSync(pathsSpec, expectedPaths);
  console.log(`contracts/openapi.json and contracts/contract-paths.json regenerated from ${CONTRACT_PACKAGE}@${version}.`);
} else if (mode === '--check') {
  if (!existsSync(spec) || readFileSync(spec, 'utf8') !== expected) {
    throw new Error(`contracts/openapi.json ne correspond pas à ${CONTRACT_PACKAGE}@${version}. Lancer npm run contracts:sync.`);
  }
  if (!existsSync(pathsSpec) || readFileSync(pathsSpec, 'utf8') !== expectedPaths) {
    throw new Error(`contracts/contract-paths.json is not the reduction of ${CONTRACT_PACKAGE}@${version}. Run npm run contracts:sync.`);
  }
  console.log(`contracts/openapi.json correspond à ${CONTRACT_PACKAGE}@${version}.`);
} else {
  throw new Error(`Mode inconnu : ${mode} (--sync, --generate ou --check).`);
}
