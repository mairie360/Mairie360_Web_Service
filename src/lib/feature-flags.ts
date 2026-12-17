// Feature flags of the platform (MAIR-1463, epic MAIR-1457). The images are promoted from dev to prod without a
// rebuild, so a flag can never be a `NEXT_PUBLIC_*` variable inlined at build time: the server reads
// `FEATURE_FLAGS` from its environment at request time and hands the result to the client (root layout →
// `FeatureFlagsProvider`). Same contract as the APIs, the BFF and the Helm chart (Deploiment `features.yaml`):
// - a comma-separated list of flag names, or exactly `*` for every flag;
// - unset or empty, every flag is disabled;
// - a name is lowercase kebab-case, named after the feature (never a ticket number); an invalid entry is ignored.
// Server-safe: no React, no Next.js import.

/** The flags of the instance, serializable so the root layout can hand them to the client. */
export interface FeatureFlags {
  /** `FEATURE_FLAGS=*`: every flag is enabled (dev, staging and the local and test stacks). */
  readonly all: boolean;
  /** The enabled flags, when `all` is false. */
  readonly names: readonly string[];
}

/** Every flag disabled: what a front without configuration, or outside a provider, sees. */
export const NO_FEATURE_FLAGS: FeatureFlags = Object.freeze({ all: false, names: Object.freeze([]) as readonly string[] });

const FLAG_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const TICKET_NUMBER = /^mair-[0-9]+$/;

/** Whether a name is a valid flag: lowercase kebab-case named after a feature, never a ticket number. */
export function isValidFeatureName(name: string): boolean {
  return FLAG_NAME.test(name) && !TICKET_NUMBER.test(name);
}

/** Parse a `FEATURE_FLAGS` value. Invalid entries are ignored, with a warning naming the entry only. */
export function parseFeatureFlags(value: string | undefined | null, warn: (message: string) => void = console.warn): FeatureFlags {
  const raw = value?.trim() ?? '';
  if (raw === '*') return { all: true, names: [] };
  const names = new Set<string>();
  for (const entry of raw.split(',').map((part) => part.trim()).filter(Boolean)) {
    if (isValidFeatureName(entry)) names.add(entry);
    else warn(`FEATURE_FLAGS: ignored invalid flag name "${entry}".`);
  }
  return names.size === 0 ? NO_FEATURE_FLAGS : { all: false, names: [...names].sort() };
}

/** The flags of this instance, read from the server environment at every call (never at build time). */
export function readFeatureFlags(env: Record<string, string | undefined> = process.env): FeatureFlags {
  return parseFeatureFlags(env.FEATURE_FLAGS);
}

/** Whether a feature is enabled. A name no flag lists, or an invalid one, is disabled. */
export function isFeatureEnabled(flags: FeatureFlags | undefined | null, name: string): boolean {
  if (!flags || !isValidFeatureName(name)) return false;
  return flags.all || flags.names.includes(name);
}
