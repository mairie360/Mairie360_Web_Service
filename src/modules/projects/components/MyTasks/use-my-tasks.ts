import React from 'react';

import { getMyTasks, type MyTasksPage } from '@/modules/projects/lib/bffProjectClient';

/** Tasks read per page (the default of the BFF). */
export const MY_TASKS_PAGE_SIZE = 20;

/** The one message of a failed read: the BFF relays the generic English text of the services (« Access denied »…). */
export const MY_TASKS_UNAVAILABLE = 'Vos tâches ne peuvent pas être affichées pour le moment. Réessayez dans un instant.';

/**
 * MAIR-1506 (F19): one page of the pending tasks of the agent. A newer read replaces an older one; the last page received
 * stays available while another one is read.
 */
export function useMyTasks(page: number, enabled: boolean) {
  const [retry, setRetry] = React.useState(0);
  // One object per read: the answer is kept with the read it answers, so « loading » needs no state of its own.
  const request = React.useMemo(() => ({ page, retry }), [page, retry]);
  const [result, setResult] = React.useState<{ request: typeof request; page?: MyTasksPage; error?: string } | null>(null);
  const [shown, setShown] = React.useState<MyTasksPage | null>(null);

  React.useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    getMyTasks({ page: request.page, limit: MY_TASKS_PAGE_SIZE }, controller.signal)
      .then((received) => {
        if (controller.signal.aborted) return;
        setResult({ request, page: received });
        setShown(received);
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ request, error: MY_TASKS_UNAVAILABLE }); });
    return () => controller.abort();
  }, [request, enabled]);

  const current = result?.request === request ? result : null;
  return {
    /** The page asked for once it is received, the previous one until then; `null` before any answer. */
    received: current?.page ?? shown,
    loading: !current,
    error: current?.error ?? '',
    retry: () => setRetry((value) => value + 1),
  };
}
