import 'server-only';
import { notFound } from 'next/navigation';
import { isFeatureEnabled, readFeatureFlags, type FeatureFlags } from './feature-flags';

/**
 * Guard of a page (or a layout) behind a feature flag (MAIR-1463): called first thing by its server component,
 * it answers Next's 404 when the feature is disabled on this instance, so a direct access to the address shows
 * the page not found, exactly as an address that does not exist. The BFF routes of a disabled feature already
 * answer 404 on the BFF side.
 *
 * ```tsx
 * export default function Page() {
 *   requireFeature('project-budget');
 *   return <ProjectBudget />;
 * }
 * ```
 */
export function requireFeature(name: string, flags: FeatureFlags = readFeatureFlags()): void {
  if (!isFeatureEnabled(flags, name)) notFound();
}
