import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFeatureFlags } from './feature-flags';
import { requireFeature } from './require-feature';

afterEach(() => { vi.unstubAllEnvs(); });

const NOT_FOUND = 'NEXT_HTTP_ERROR_FALLBACK;404';

describe('MAIR-1463 requireFeature', () => {
  it('answers the 404 of a page whose feature is disabled, and lets an enabled one render', () => {
    expect(() => requireFeature('project-budget', parseFeatureFlags(''))).toThrow(NOT_FOUND);
    expect(() => requireFeature('project-budget', parseFeatureFlags('calendar-sync'))).toThrow(NOT_FOUND);
    expect(() => requireFeature('project-budget', parseFeatureFlags('project-budget'))).not.toThrow();
  });

  it('reads FEATURE_FLAGS of the server when no flags are given', () => {
    vi.stubEnv('FEATURE_FLAGS', '');
    expect(() => requireFeature('project-budget')).toThrow(NOT_FOUND);
    vi.stubEnv('FEATURE_FLAGS', '*');
    expect(() => requireFeature('project-budget')).not.toThrow();
  });
});
