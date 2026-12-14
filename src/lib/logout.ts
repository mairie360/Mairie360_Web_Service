import { getLoginFrontHref } from "./navigation";

/**
 * Sign-out of the shell: this front owns the session, so it ends it through its own route (`POST /api/auth/logout`,
 * which revokes the refresh token through the single BFF and expires both cookies), then opens Login. Only a
 * confirmed revocation navigates; any other outcome throws, so the shell can offer a retry.
 */
export async function logoutAndRedirect() {
  const loginHref = getLoginFrontHref();
  if (!loginHref) throw new Error("Login frontend URL is unavailable");
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "manual",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
  });
  const receipt: unknown = await response.json().catch(() => null);
  const confirmed = response.status === 200 && typeof receipt === "object" && receipt !== null
    && "session_revoked" in receipt && receipt.session_revoked === true;
  if (!confirmed) throw new Error("The sign-out was not confirmed");
  window.location.replace(new URL("/", loginHref).href);
}
