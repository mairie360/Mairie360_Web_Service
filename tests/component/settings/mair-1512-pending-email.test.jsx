import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Home from './framed-settings';
import { InstanceProvider } from "@mairie360/lib-components/react";
import { loadSettings, saveProfile, saveProfilePhoto } from "@/modules/settings/lib/settings-api";
import { toProfilePhoto } from "@/modules/settings/lib/profile-photo";

vi.mock("@/modules/settings/lib/settings-api", () => ({
  loadSettings: vi.fn(),
  saveProfile: vi.fn(),
  saveProfilePhoto: vi.fn(),
  loadProfilePhoto: vi.fn(async () => null),
  loadTwoFactor: vi.fn(async () => ({ enabled: false, backup_codes_remaining: 0 })),
  searchEverywhere: vi.fn(),
}));
vi.mock("@/modules/settings/lib/profile-photo", async (original) => ({ ...(await original()), toProfilePhoto: vi.fn() }));

// MAIR-1512: a new e-mail address is only requested; the account keeps the current one until the e-mailed link is used.
const CURRENT = "test@example.invalid";
const NEXT = "nouvelle@example.invalid";
const TITLE = "Confirmez votre nouvelle adresse e-mail";
const SENT = `Un lien de confirmation, valable une heure, a été envoyé à ${NEXT}. Votre adresse actuelle reste active jusqu’à la confirmation.`;
const profile = (overrides = {}) => ({ first_name: "Test", last_name: "User", email: CURRENT, phone: null, pending_email: null, ...overrides });
const email = () => screen.getByRole("textbox", { name: "E-mail" });
const receipt = (name) => screen.queryByRole("group", { name });

async function open(initial = profile()) {
  vi.mocked(loadSettings).mockResolvedValue({ profile: initial, sessions: [], sources: { sessions: "available" } });
  const user = userEvent.setup();
  const view = render(<InstanceProvider timeZone="UTC"><Home /></InstanceProvider>);
  await screen.findByRole("textbox", { name: "Prénom" });
  return { user, view };
}
async function requestChange(user, saved) {
  vi.mocked(saveProfile).mockResolvedValueOnce(saved);
  fireEvent.change(email(), { target: { value: NEXT } });
  fireEvent.change(screen.getByLabelText("Mot de passe actuel"), { target: { value: "secret" } });
  await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

it("MAIR-1512 says a link was sent and never that the address is saved, then keeps the pending address by the field", async () => {
  const { user } = await open();
  await requestChange(user, profile({ pending_email: NEXT }));
  const toast = await screen.findByRole("group", { name: TITLE });
  expect(toast.textContent).toContain(SENT);
  expect(toast.textContent).not.toMatch(/enregistré/);
  expect(receipt("Profil enregistré")).toBeNull();
  expect(email().value).toBe(CURRENT);
  expect(screen.getByRole("textbox", { name: "E-mail", description: `En attente de confirmation : ${NEXT}` })).toBe(email());
});

it("MAIR-1512 keeps the message until it is closed, unlike the receipt of a saved profile", async () => {
  await open();
  vi.useFakeTimers();
  vi.mocked(saveProfile).mockResolvedValueOnce(profile({ pending_email: NEXT }));
  fireEvent.change(email(), { target: { value: NEXT } });
  fireEvent.change(screen.getByLabelText("Mot de passe actuel"), { target: { value: "secret" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enregistrer", exact: true })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(receipt(TITLE)).not.toBeNull();
});

it.each([
  ["the link was used in another tab", { email: NEXT }],
  ["another account signed in", { first_name: "Autre", email: "autre@example.invalid" }],
])("MAIR-1512 closes the message when the page comes back and %s", async (_, next) => {
  const { user } = await open();
  await requestChange(user, profile({ pending_email: NEXT }));
  await screen.findByRole("group", { name: TITLE });
  vi.mocked(loadSettings).mockResolvedValue({ profile: profile(next), sessions: [], sources: { sessions: "available" } });
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await waitFor(() => expect(email().value).toBe(next.email));
  expect(receipt(TITLE)).toBeNull();
  expect(screen.queryByText(/En attente de confirmation/)).toBeNull();
});

it("MAIR-1512 says the other fields of the same request are saved", async () => {
  const { user } = await open();
  fireEvent.change(screen.getByRole("textbox", { name: "Prénom" }), { target: { value: "Autre" } });
  await requestChange(user, profile({ first_name: "Autre", pending_email: NEXT }));
  expect((await screen.findByRole("group", { name: TITLE })).textContent).toContain(`${SENT} Vos autres modifications sont enregistrées.`);
  expect(saveProfile).toHaveBeenCalledExactlyOnceWith({ first_name: "Autre", email: NEXT, current_password: "secret" });
});

it("MAIR-1512 still says the link was sent when the photo of the same save is refused", async () => {
  const { user } = await open();
  vi.mocked(toProfilePhoto).mockResolvedValue(new Blob(["x"], { type: "image/webp" }));
  vi.mocked(saveProfilePhoto).mockRejectedValueOnce(new Error("Core API indisponible."));
  await user.upload(screen.getByLabelText(/Photo de profil/, { selector: "input" }), new File(["x"], "a.png", { type: "image/png" }));
  await requestChange(user, profile({ pending_email: NEXT }));
  const toast = await screen.findByRole("group", { name: TITLE });
  expect(toast.textContent).toContain(SENT);
  expect(toast.textContent).not.toContain("autres modifications");
  expect(receipt("Photo non enregistrée")).not.toBeNull();
});

it("MAIR-1512 shows the pending address on load, keeps it after another save and drops it once confirmed", async () => {
  const { user, view } = await open(profile({ pending_email: NEXT }));
  const hint = `En attente de confirmation : ${NEXT}`;
  expect(screen.getByRole("textbox", { name: "E-mail", description: hint })).toBe(email());
  expect((await axe(view.container)).violations.filter(({ impact }) => ["serious", "critical"].includes(impact))).toEqual([]);
  vi.mocked(saveProfile).mockResolvedValueOnce(profile({ first_name: "Autre", pending_email: NEXT }));
  fireEvent.change(screen.getByRole("textbox", { name: "Prénom" }), { target: { value: "Autre" } });
  await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
  expect((await screen.findByRole("group", { name: "Profil enregistré" })).textContent).toContain("Votre profil a été enregistré.");
  expect(receipt(TITLE)).toBeNull();
  expect(screen.getByRole("textbox", { name: "E-mail", description: hint })).toBe(email());
  view.unmount();
  await open(profile({ email: NEXT }));
  expect(email().value).toBe(NEXT);
  expect(screen.queryByText(/En attente de confirmation/)).toBeNull();
});
