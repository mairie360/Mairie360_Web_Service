import { claimLoginNavigation } from "./bff-client";
import { getLoginFrontHref } from "./navigation";

/**
 * Sign-out of the shell: this front owns the session, so it ends it through its own route (`POST /api/auth/logout`,
 * which revokes the refresh token through the single BFF and expires both cookies, also when the revocation fails),
 * then opens Login whatever the answer, never a retry. A request that never reached the front opens Login too, but
 * without clearing the cookies.
 */
export async function logoutAndRedirect() {
  const loginHref = getLoginFrontHref();
  if (!loginHref) throw new Error("Login frontend URL is unavailable");
  // From now on this sign-out owns the Login navigation: a read answered 401 in the meantime must not open Login a
  // second time. The claim is never released, the document is about to leave.
  const location = window.location;
  const navigates = claimLoginNavigation(location);
  await fetch("/api/auth/logout", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "manual",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
  }).catch(() => undefined);
  if (navigates) location.replace(new URL("/", loginHref).href);
}
