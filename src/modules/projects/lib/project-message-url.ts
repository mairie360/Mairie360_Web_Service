import { parseFrontUrl } from '@/lib/front-url';
import { frontUrl } from '@/lib/front-urls';

const PROJECT_ID = /^(?:project-)?([1-9]\d{0,8})$/;

/**
 * Page of the messaging that writes a message about a project: `/messagerie?context=project-<n>` on this front (the
 * configured `MESSAGE_FRONT_URL` while the messaging section is not mounted). Only the id travels; the messaging
 * reads the title from the BFF. `undefined` when the messaging has no address or the id is not a project id.
 */
export function projectMessageHref(projectId: string): string | undefined {
  const base = parseFrontUrl(frontUrl('MESSAGE_FRONT_URL'));
  const match = PROJECT_ID.exec(projectId);
  if (!base || !match) return undefined;
  const url = new URL(base.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('context', `project-${match[1]}`);
  return url.href;
}
