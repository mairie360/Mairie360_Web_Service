'use client';

import { NotificationCenter, type NotificationSource } from "@mairie360/lib-components/shell";
import { Button, ErrorAlert, RetryButton } from "@mairie360/lib-components/primitives";
import { useState, type MouseEvent, type ReactNode } from "react";
import { useFrameSlot } from '@/components/AppFrame';
import { navigateToLogin } from '@/modules/messages/lib/logout';
import { logoutAndReload, normalizeAppRole, useAuthSession, type AuthSession, type AuthSessionUser } from '@/modules/messages/lib/auth-session';

type MessagingShellProps = {
  /** Unread messages shown on « Messagerie » in the navigation of the shared shell. */
  unreadCount?: number;
  children: ReactNode | ((session: AuthSession) => ReactNode);
  /** Mention alerts of the header bell; without them the bell keeps the lib's default panel. */
  notifications?: ShellNotifications;
  /** Opens a conversation of the page; a bell link to it is followed without reloading the page. */
  onOpenConversation?: (conversationId: string) => void;
  /**
   * The signed-in agent read with the messaging bootstrap (server-rendered): the header shows their name and role
   * from the first paint instead of waiting for the client `GET /messaging/me`, which stays the fallback.
   */
  currentUser?: ShellUser | null;
};

/** The fields of the bootstrap's current user the header displays. */
export type ShellUser = { name?: string; email?: string; role?: string; service?: string; avatarUrl?: string };

/** The header user: the bootstrap's agent when it has a name, otherwise the session read from `GET /messaging/me`. */
export function shellUser(currentUser: ShellUser | null | undefined, session: AuthSession): AuthSessionUser {
  const name = currentUser?.name?.trim() || currentUser?.email?.trim();
  if (!currentUser || !name) return session.user;
  return {
    ...session.user,
    name,
    email: currentUser.email?.trim() || session.user.email,
    role: currentUser.role?.trim() ? normalizeAppRole(currentUser.role) : session.user.role,
    service: currentUser.service?.trim() || session.user.service,
    avatarUrl: currentUser.avatarUrl?.trim() || session.user.avatarUrl,
  };
}

/** The header bell of the page: unread count, the lib port, and the conversation a bell link opens. */
export type ShellNotifications = {
  count: number;
  source: NotificationSource;
  conversationOf: (href: string) => string | null;
};

/**
 * Binds the messaging to the one shell of the front (rendered by the root layout): the agent of the messaging
 * session, the unread total on « Messagerie », the mention alerts on the header bell and the section's sign-out.
 * It renders the bounded messaging viewport, the notice of a failed sign-out and the mention panel.
 */
export function MessagingShell({ unreadCount = 0, children, notifications, onOpenConversation, currentUser }: MessagingShellProps) {
  const session = useAuthSession();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  async function logout() {
    setLogoutError(null);
    try { await logoutAndReload(); } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "La déconnexion n’a pas abouti. Veuillez réessayer.");
    }
  }
  // The page renders the lib NotificationCenter itself: the shell's own panel would keep the count it read at its last
  // opening, while a mention may arrive with the panel closed.
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  function followNotificationLink(event: MouseEvent<HTMLDivElement>) {
    const link = (event.target as HTMLElement).closest?.('a[href]');
    const conversationId = link && notifications?.conversationOf(link.getAttribute('href') ?? '');
    if (!conversationId || !onOpenConversation || event.defaultPrevented || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setNotificationsOpen(false);
    onOpenConversation(conversationId);
  }
  const user = shellUser(currentUser, session);
  useFrameSlot({
    // Only used while the root layout has no account of its own (its session read failed).
    user: { name: user.name || undefined, role: user.role || undefined },
    unreadMessages: unreadCount,
    onLogout: logout,
    notifications: notifications ? { count: notifications.count, onOpen: () => setNotificationsOpen(true) } : undefined,
  });

  return (
    <>
      <div className="messages-main-inner">
        {logoutError && <div className="mb-4 shrink-0">
          <ErrorAlert title={logoutError} onDismiss={() => setLogoutError(null)} />
          <div className="mt-3 flex flex-wrap gap-3">
            <RetryButton variant="outline" tone="neutral" onClick={() => void logout()} />
            <Button variant="outline" tone="neutral" label="Retour à la connexion" onClick={() => navigateToLogin(true)} />
          </div>
        </div>}
        {typeof children === "function" ? children(session) : children}
      </div>
      {notifications && notificationsOpen && <div className="contents" onClickCapture={followNotificationLink}>
        <NotificationCenter source={notifications.source} onClose={() => setNotificationsOpen(false)} />
      </div>}
    </>
  );
}
