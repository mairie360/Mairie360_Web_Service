// MAIR-1388: the smallest answer the contract accepts for an operation, so that the simulated BFF answers every
// read of a page even when the shared dataset does not name it. Required properties only, empty lists, the first
// value of an enum, `null` where the schema allows it. No dependency: it runs on the plain node of the CI.

const CLOCK = '2026-12-07T10:00:00.000Z';
const PATTERN_CANDIDATES = [CLOCK.slice(0, 10), '10:00', CLOCK, '#2d786c', 'fr', 'FR', 'x', '1'];

export function createSampler(document) {
  const schemas = document.components?.schemas ?? {};
  const resolve = schema => {
    let current = schema;
    for (let depth = 0; current && typeof current.$ref === 'string'; depth += 1) {
      if (depth > 50) throw new Error(`Circular $ref ${schema.$ref}`);
      current = schemas[current.$ref.replace('#/components/schemas/', '')];
    }
    return current ?? {};
  };

  const sample = (input, seen = []) => {
    const schema = resolve(input);
    if (seen.length > 30) return null;
    if (Array.isArray(schema.allOf)) {
      return schema.allOf.reduce((merged, part) => {
        const value = sample(part, [...seen, schema]);
        return value && typeof value === 'object' && !Array.isArray(value) ? { ...merged, ...value } : merged;
      }, {});
    }
    const alternatives = schema.anyOf ?? schema.oneOf;
    if (Array.isArray(alternatives)) {
      const chosen = alternatives.find(alternative => resolve(alternative).type !== 'null') ?? alternatives[0];
      return sample(chosen, [...seen, schema]);
    }
    if (Array.isArray(schema.enum)) return schema.enum.find(value => value !== null) ?? schema.enum[0];
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (types.includes('null')) return null;
    const type = types.find(Boolean) ?? (schema.properties ? 'object' : undefined);
    switch (type) {
      case 'object': {
        const result = {};
        for (const name of schema.required ?? []) result[name] = sample(schema.properties?.[name] ?? {}, [...seen, schema]);
        return result;
      }
      case 'array': return [];
      case 'integer':
      case 'number': {
        if (typeof schema.minimum === 'number') return schema.minimum;
        if (typeof schema.exclusiveMinimum === 'number') return schema.exclusiveMinimum + 1;
        return 0;
      }
      case 'boolean': return false;
      case 'string': return sampleString(schema);
      default: return null;
    }
  };

  return {
    /** Smallest valid body of the success answer of `method template`, or `undefined` when it has no JSON body. */
    answer(method, template) {
      const operation = document.paths?.[template]?.[method.toLowerCase()];
      if (!operation) return undefined;
      const responses = operation.responses ?? {};
      const key = Object.keys(responses).find(status => /^2/.test(status));
      const schema = key ? responses[key]?.content?.['application/json']?.schema : undefined;
      return schema ? sample(schema) : undefined;
    },
    sample,
  };
}

function sampleString(schema) {
  switch (schema.format) {
    case 'date-time': return CLOCK;
    case 'date': return CLOCK.slice(0, 10);
    case 'email': return 'agent@mairie.invalid';
    case 'uri':
    case 'url': return 'https://mairie.invalid/';
    case 'uuid': return '00000000-0000-4000-8000-000000000000';
    default: break;
  }
  const minimum = typeof schema.minLength === 'number' ? schema.minLength : 0;
  const plain = 'x'.repeat(Math.max(minimum, 1));
  if (typeof schema.pattern !== 'string') return plain;
  // A constrained text (a date, an hour, a colour): the first usual value the pattern accepts.
  const pattern = new RegExp(schema.pattern, 'u');
  const prefixed = /^\^(?:\(\?:)?([a-z]+)/.exec(schema.pattern);
  // An identifier of the `<kind>-<number>` shape (`user-1`, `attachment-1`): the kind the pattern starts with.
  const candidates = prefixed ? [...PATTERN_CANDIDATES, `${prefixed[1]}-1`] : PATTERN_CANDIDATES;
  return candidates.find(candidate => pattern.test(candidate)) ?? plain;
}

/** The contract template a concrete path belongs to (literal paths first), with its parameters. */
export function matchTemplate(document, method, pathname) {
  const templates = Object.keys(document.paths ?? {})
    .sort((a, b) => (a.match(/\{/g)?.length ?? 0) - (b.match(/\{/g)?.length ?? 0));
  for (const template of templates) {
    if (!document.paths[template][method.toLowerCase()]) continue;
    const pattern = template.split(/(\{[^}]+\})/)
      .map(part => (part.startsWith('{') ? '([^/]+)' : part.replace(/[.*+?^$()|[\]\\]/g, '\\$&'))).join('');
    if (new RegExp(`^${pattern}/?$`).test(pathname)) return template;
  }
  return undefined;
}
