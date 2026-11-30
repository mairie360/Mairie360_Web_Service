"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFrameSlot } from "@/components/AppFrame";

import type { InitialAdministration } from '../../lib/administration-response';
import { logoutAndReload, useAuthSession } from '../../lib/auth-session';
import { AdministrationConsole } from './components/AdministrationConsole';
import { AccessDenied } from './components/AccessDenied';
import { LogoutFailure } from './components/LogoutFailure';
import { ProfileChecking } from './components/ProfileChecking';
import { ProfileUnavailable } from './components/ProfileUnavailable';
import { useHeaderSearch } from './use-header-search';

/** The administration page: the profile check, then the console, or the way back to the dashboard for another role. */
export default function AdministrationPage({ initialState, initialSearch, commune }: { initialState?: InitialAdministration; initialSearch?: string; commune?: string }) {
  const [initial] = useState(initialState);
  const session = useAuthSession(undefined, initial?.session);
  const router = useRouter();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutPending = useRef(false);
  const headerSearch = useHeaderSearch(initialSearch);
  const requestLogout = async () => {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try { await logoutAndReload(); }
    catch (error) { setLogoutError(error instanceof Error ? error.message : "La déconnexion reste à vérifier."); }
    finally { logoutPending.current = false; }
  };
  // The shared shell shows the account of the session, signs out through the section, only offers the modules the
  // role opens (MAIR-916) and, once the console is open, drives the agents search from its header field.
  useFrameSlot({
    user: session.loading || !session.user?.name ? undefined : { name: session.user.name, role: session.user.role },
    commune,
    onLogout: requestLogout,
    modules: session.loading ? undefined : session.modules,
    search: session.isAdmin ? { scopeLabel: "Administration", label: "Rechercher un agent", placeholder: "Rechercher un agent…", value: headerSearch.value, onChange: headerSearch.onChange, onSearch: headerSearch.onSearch } : undefined,
  });
  // The administration is for administrators: any other account is sent back to the dashboard.
  const refused = !session.loading && !session.error && !session.isAdmin;
  useEffect(() => { if (refused) router.replace("/"); }, [refused, router]);
  return (
    // The module area of the shared shell has no padding: the page gives the mockup's 24 px.
    <div className="administration-page min-w-0 w-full p-6">
      {logoutError && <LogoutFailure message={logoutError} />}
      {session.loading ? <ProfileChecking />
        : session.error ? <ProfileUnavailable error={session.error} onRetry={session.retry} />
        : session.isAdmin ? <AdministrationConsole initialState={initial?.console ?? undefined} initialSearch={initialSearch} currentUserId={session.user?.id ?? null} />
        : <AccessDenied />}
    </div>
  );
}
