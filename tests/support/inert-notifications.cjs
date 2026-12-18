// MAIR-1399: the shell reads the badge of the header bell and opens its stream on every page. The page harnesses do
// not script the single BFF for it: this port answers an empty bell and keeps its stream closed. The bell itself is
// tested by `src/lib/notifications/*.test.tsx`, `src/components/AppFrame/AppFrame.test.tsx` and
// `tests/mair-1399-notifications.test.cjs`.
const inertNotifications = Object.freeze({
  list: async () => [],
  unreadCount: async () => 0,
  consume: async () => undefined,
  consumeAll: async () => undefined,
  stream: ({ signal }) => new Promise((resolve) => signal.addEventListener('abort', () => resolve('aborted'), { once: true })),
});

module.exports = { inertNotifications };
