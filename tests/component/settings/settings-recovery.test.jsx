import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import Home from './framed-settings';
import { findPageAlert, pageAlerts, UNAVAILABLE } from './page-alerts';
import { findToastAlert, toastAlertText } from './page-alerts';
import { loadSettings, saveProfile } from "@/modules/settings/lib/settings-api";
import { logoutAndRedirect, navigateToLogin } from "@/modules/settings/lib/logout";

vi.mock("@/modules/settings/lib/settings-api", () => ({ searchEverywhere: vi.fn(), loadSettings: vi.fn(), saveProfile: vi.fn(), loadTwoFactor: vi.fn(async () => ({ enabled: false, backup_codes_remaining: 0 })) }));
vi.mock("@/modules/settings/lib/logout", () => ({ logoutAndRedirect: vi.fn(), navigateToLogin: vi.fn() }));

const initial = { first_name: "Test", last_name: "User", email: "test@example.invalid", phone: null };
const labels = ["Prénom", "Nom", "E-mail", "Téléphone"];
const fields = ["first_name", "last_name", "email", "phone"];
const dto = (profile = initial, source = "unavailable") => ({ profile, sessions: [], sources: { sessions: source } });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
};
async function open() {
  render(<Home />);
  await screen.findByRole("textbox", { name: "Prénom" });
  return userEvent.setup();
}
function change(label, value) {
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
}
beforeEach(() => {
  vi.mocked(loadSettings).mockReset().mockResolvedValue(dto());
  vi.mocked(saveProfile).mockReset().mockImplementation(async patch => ({ ...initial, ...patch }));
  vi.mocked(logoutAndRedirect).mockReset().mockRejectedValue(new Error("La déconnexion n’a pas été confirmée. Votre session reste à vérifier."));
});

it("recovers an initial refusal explicitly by keyboard, without an automatic read or save", async () => {
  vi.mocked(loadSettings).mockRejectedValueOnce(new Error("Lecture refusée"));
  render(<Home />);
  // MAIR-851 (O1): « Profil temporairement indisponible » with « Réessayer », never the reason.
  expect((await findPageAlert()).textContent).toContain(UNAVAILABLE);
  expect(screen.queryByText("Lecture refusée")).toBeNull();
  expect(screen.queryByRole("tablist")).toBeNull();
  expect(loadSettings).toHaveBeenCalledTimes(1);
  const pending = deferred();
  vi.mocked(loadSettings).mockReturnValueOnce(pending.promise);
  await userEvent.setup().click(screen.getByRole("button", { name: "Réessayer" }));
  // While the read runs the loading panel replaces the warning: no second « Réessayer » can be pressed.
  expect(screen.getByRole("heading", { name: "Chargement des paramètres…" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
  expect(loadSettings).toHaveBeenCalledTimes(2);
  expect(saveProfile).not.toHaveBeenCalled();
  await act(async () => pending.reject(new Error("Encore refusée")));
  const retry = screen.getByRole("button", { name: "Réessayer" });
  retry.focus();
  await userEvent.setup().keyboard("{Enter}");
  await screen.findByRole("textbox", { name: "Prénom" });
  expect(pageAlerts()).toHaveLength(0);
  expect(loadSettings).toHaveBeenCalledTimes(3);
  expect(saveProfile).not.toHaveBeenCalled();
});

it("preserves all four dirty fields, including pending edits, and blocks competing saves", async () => {
  const user = await open();
  labels.forEach((label, i) => change(label, ["Draft", "Draft surname", "draft@example.invalid", "+33123456789"][i]));
  // MAIR-511: the changed e-mail asks for the current password, kept with the draft until confirmed.
  fireEvent.change(screen.getByLabelText("Mot de passe actuel"), { target: { value: "secret" } });
  const pending = deferred();
  vi.mocked(loadSettings).mockReturnValueOnce(pending.promise);
  const refresh = screen.getByRole("button", { name: "Actualiser les paramètres" });
  act(() => { fireEvent.click(refresh); fireEvent.click(refresh); });
  expect(loadSettings).toHaveBeenCalledTimes(2);
  const form = screen.getByRole("textbox", { name: "Prénom" }).closest("form");
  expect(form.getAttribute("aria-busy")).toBe("true");
  expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(true);
  fireEvent.submit(form);
  expect(saveProfile).not.toHaveBeenCalled();
  change("Prénom", "Latest draft");
  await user.click(screen.getByRole("tab", { name: "Sessions" }));
  await act(async () => pending.resolve(dto({ first_name: "Server", last_name: "Server surname", email: "server@example.invalid", phone: "+33987654321" }, "available")));
  expect(screen.getByText("Aucune session à afficher.")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Sessions" }).getAttribute("aria-selected")).toBe("true");
  await user.click(screen.getByRole("tab", { name: "Profil" }));
  const values = ["Latest draft", "Draft surname", "draft@example.invalid", "+33123456789"];
  labels.forEach((label, i) => expect(screen.getByRole("textbox", { name: label }).value).toBe(values[i]));
  await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
  expect(saveProfile).toHaveBeenCalledExactlyOnceWith({ ...Object.fromEntries(fields.map((field, i) => [field, values[i]])), current_password: "secret" });
});

it("keeps an unusable save out of the read baseline and recovers only through explicit actions", async () => {
  const user = await open();
  const draft = { first_name: "Draft", last_name: "Draft surname", email: "draft@example.invalid", phone: "+33123456789" };
  labels.forEach((label, i) => change(label, draft[fields[i]]));
  fireEvent.change(screen.getByLabelText("Mot de passe actuel"), { target: { value: "secret" } });
  const sent = { ...draft, current_password: "secret" };
  const pendingSave = deferred();
  vi.mocked(saveProfile).mockReturnValueOnce(pendingSave.promise);
  const refresh = screen.getByRole("button", { name: "Actualiser les paramètres" });
  const form = screen.getByRole("textbox", { name: "Prénom" }).closest("form");
  act(() => { fireEvent.submit(form); fireEvent.submit(form); fireEvent.click(refresh); });
  expect(saveProfile).toHaveBeenCalledExactlyOnceWith(sent);
  expect(loadSettings).toHaveBeenCalledTimes(1);
  await act(async () => pendingSave.resolve({}));
  expect(await findToastAlert()).toContain("L’enregistrement du profil n’a pas été confirmé. Réessayez.");
  expect(screen.queryByText("Votre profil a été enregistré.")).toBeNull();

  const pendingRead = deferred();
  vi.mocked(loadSettings).mockReturnValueOnce(pendingRead.promise);
  act(() => { fireEvent.click(refresh); fireEvent.click(refresh); fireEvent.submit(form); });
  expect(loadSettings).toHaveBeenCalledTimes(2);
  expect(saveProfile).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(true);
  await user.click(screen.getByRole("tab", { name: "Sessions" }));
  await act(async () => pendingRead.resolve(dto({ first_name: "Read", last_name: "Read surname", email: "read@example.invalid", phone: "+33987654321" })));
  await user.click(screen.getByRole("tab", { name: "Profil" }));
  const latest = draft;
  labels.forEach((label, i) => expect(screen.getByRole("textbox", { name: label }).value).toBe(latest[fields[i]]));
  expect(toastAlertText()).toContain("L’enregistrement du profil n’a pas été confirmé. Réessayez.");
  expect(saveProfile).toHaveBeenCalledTimes(1);

  const official = { ...latest, first_name: "Confirmed", last_name: "Confirmed surname" };
  vi.mocked(saveProfile).mockResolvedValueOnce(official);
  await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
  await screen.findByText("Votre profil a été enregistré.");
  expect(vi.mocked(saveProfile).mock.calls.map(([patch]) => patch)).toEqual([sent, { ...latest, current_password: "secret" }]);
  expect(pageAlerts()).toHaveLength(0);
  expect(screen.queryByLabelText("Mot de passe actuel")).toBeNull();
  change("Prénom", "Next draft");
  vi.mocked(loadSettings).mockResolvedValueOnce(dto({ ...official, last_name: "After confirmation", phone: null }, "available"));
  await user.click(screen.getByRole("button", { name: "Actualiser les paramètres" }));
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Nom" }).value).toBe("After confirmation"));
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Next draft");
  expect(screen.getByRole("textbox", { name: "Téléphone" }).value).toBe("");
  expect(screen.getByRole("textbox", { name: "E-mail" }).value).toBe("draft@example.invalid");
  expect(loadSettings).toHaveBeenCalledTimes(3);
  expect(saveProfile).toHaveBeenCalledTimes(2);
// Many role queries over the whole shell (with the header search since MAIR-1230): ~4–6 s under jsdom, above the 5 s default.
}, 15_000);

it("updates clean fields from the response but retains dirty fields against the new confirmed baseline", async () => {
  await open();
  change("Prénom", "Draft");
  vi.mocked(loadSettings).mockResolvedValueOnce(dto({ ...initial, last_name: "Server", phone: "+33123456789" }));
  await userEvent.setup().click(screen.getByRole("button", { name: "Actualiser les paramètres" }));
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Nom" }).value).toBe("Server"));
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Draft");
  await userEvent.setup().click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
  expect(saveProfile).toHaveBeenCalledExactlyOnceWith({ first_name: "Draft" });
});

it("retains confirmed fields and drafts after read refusal and does not clear save errors on recovery", async () => {
  await open(); change("Prénom", "Draft");
  vi.mocked(saveProfile).mockRejectedValueOnce(new Error("Sauvegarde refusée"));
  await userEvent.setup().click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
  await screen.findByText("Sauvegarde refusée");
  vi.mocked(loadSettings).mockRejectedValueOnce(new Error("Lecture refusée"));
  await userEvent.setup().click(screen.getByRole("button", { name: "Actualiser les paramètres" }));
  await screen.findByText("Lecture refusée");
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Draft");
  expect(screen.getByRole("textbox", { name: "Nom" }).value).toBe("User");
  await userEvent.setup().click(screen.getByRole("button", { name: "Actualiser les paramètres" }));
  await waitFor(() => expect(screen.queryByText("Lecture refusée")).toBeNull());
  expect(screen.getByText("Sauvegarde refusée")).toBeTruthy();
  expect(saveProfile).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Votre profil a été enregistré.")).toBeNull();
});

it("does not start reads during a save, even through a synchronous event", async () => {
  const pending = deferred();
  vi.mocked(saveProfile).mockReturnValueOnce(pending.promise);
  await open(); change("Prénom", "Draft");
  const refresh = screen.getByRole("button", { name: "Actualiser les paramètres" });
  act(() => { fireEvent.submit(screen.getByRole("textbox", { name: "Prénom" }).closest("form")); fireEvent.click(refresh); });
  expect(loadSettings).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Actualiser les paramètres" }).disabled).toBe(true);
  await act(async () => pending.resolve({ ...initial, first_name: "Draft" }));
  expect(screen.getByRole("button", { name: "Actualiser les paramètres" }).disabled).toBe(false);
});

it("aborts unmounted reads and ignores even a transport that resolves after abort", async () => {
  const pending = deferred();
  vi.mocked(loadSettings).mockReturnValueOnce(pending.promise);
  const view = render(<Home />);
  const signal = vi.mocked(loadSettings).mock.calls[0][0];
  view.unmount(); expect(signal.aborted).toBe(true);
  await open();
  await act(async () => pending.resolve(dto({ ...initial, first_name: "Stale" })));
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Test");
});

it("ignores StrictMode stale completion without unlocking its current pending read", async () => {
  const stale = deferred(), current = deferred();
  vi.mocked(loadSettings).mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
  render(<StrictMode><Home /></StrictMode>);
  expect(loadSettings).toHaveBeenCalledTimes(2);
  expect(vi.mocked(loadSettings).mock.calls[0][0].aborted).toBe(true);
  await act(async () => stale.resolve(dto({ ...initial, first_name: "Stale" })));
  expect(screen.queryByRole("textbox", { name: "Prénom" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Chargement des paramètres…" })).toBeTruthy();
  await act(async () => current.resolve(dto()));
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Test");
});

it("retains logout errors when editing or recovering reads", async () => {
  const user = await open();
  await user.click(screen.getByRole("button", { name: /compte|Test User/i }));
  await user.click(screen.getByText("Se déconnecter", { exact: true }));
  // MAIR-834 (lib 2.0): the header confirms the logout first.
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Se déconnecter" }));
  await screen.findByText("La déconnexion n’a pas été confirmée. Votre session reste à vérifier.");
  change("Prénom", "Draft");
  await user.click(screen.getByRole("button", { name: "Actualiser les paramètres" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Actualiser les paramètres" }).disabled).toBe(false));
  expect(screen.getByText("La déconnexion n’a pas été confirmée. Votre session reste à vérifier.")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Draft");
  expect(navigateToLogin).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Retour à la connexion", exact: true }));
  expect(navigateToLogin).toHaveBeenCalledExactlyOnceWith({ explicit: true });
});
