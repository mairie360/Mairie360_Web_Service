import { getLoginFrontHref } from "./navigation";

/**
 * Sign-out of the shell: this front owns the session, so it ends it through its own route (`POST /api/auth/logout`,
 * which revokes the refresh token through the single BFF and expires both cookies, also when the revocation fails),
 * then opens Login whatever the answer, so a shared computer never keeps the session open.
 */
export async function logoutAndRedirect() {
  const loginHref = getLoginFrontHref();
  if (!loginHref) throw new Error("Login frontend URL is unavailable");
  await fetch("/api/auth/logout", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "manual",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
  }).catch(() => undefined);
  window.location.replace(new URL("/", loginHref).href);
}
