'use client';

import { Button, ErrorAlert, RetryButton } from "@mairie360/lib-components/primitives";
import { useState, type ReactNode } from "react";
import { useFrameSlot } from '@/components/AppFrame';
import { navigateToLogin } from '@/modules/messages/lib/logout';
import { logoutAndReload, normalizeAppRole, useAuthSession, type AuthSession, type AuthSessionUser } from '@/modules/messages/lib/auth-session';

type MessagingShellProps = {
  /** Unread messages shown on « Messagerie » in the navigation of the shared shell. */
  unreadCount?: number;
  children: ReactNode | ((session: AuthSession) => ReactNode);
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

/**
 * Binds the messaging to the one shell of the front (rendered by the root layout): the agent of the messaging
 * session, the unread total on « Messagerie » and the section's sign-out (the header bell is the shell's, MAIR-1399).
 * It renders the bounded messaging viewport and the notice of a failed sign-out.
 */
export function MessagingShell({ unreadCount = 0, children, currentUser }: MessagingShellProps) {
  const session = useAuthSession();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  async function logout() {
    setLogoutError(null);
    try { await logoutAndReload(); } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "La déconnexion n’a pas abouti. Veuillez réessayer.");
    }
  }
  const user = shellUser(currentUser, session);
  useFrameSlot({
    // Only used while the root layout has no account of its own (its session read failed).
    user: { name: user.name || undefined, role: user.role || undefined },
    unreadMessages: unreadCount,
    onLogout: logout,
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
    </>
  );
}
