import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from './framed-settings';
import { InstanceProvider } from "@mairie360/lib-components/react";
import { loadSettings, saveProfile, searchEverywhere } from "@/modules/settings/lib/settings-api";
import { findToastAlert, toastAlertText } from "./page-alerts";
import { setBrowserFrontUrls } from "@/lib/front-urls";

vi.mock("@/modules/settings/lib/settings-api", () => ({
  loadSettings: vi.fn(),
  saveProfile: vi.fn(),
  // MAIR-1125: the page header reads the second factor.
  loadTwoFactor: vi.fn(async () => ({ enabled: false, backup_codes_remaining: 0 })),
  searchEverywhere: vi.fn(),
}));

// The lib ToastProvider keeps an empty assertive region mounted: page alerts are read without it.
const pageAlerts = () => screen.queryAllByRole("alert").filter(node => !node.matches('[data-m360-component~="ToastProvider"]'));
const pageAlert = async () => { await screen.findAllByRole("alert"); return pageAlerts()[0]; };
const receipt = (name = "Profil enregistré") => screen.queryByRole("group", { name });

function bootstrap(overrides = {}) {
  return {
    profile: {
      first_name: "Test",
      last_name: "User",
      email: "test@example.invalid",
      phone: null,
    },
    sessions: [],
    sources: { sessions: "available" },
    ...overrides,
  };
}

async function openSettings({ role, timeZone = "UTC" } = {}) {
  const user = userEvent.setup();
  render(<InstanceProvider role={role} timeZone={timeZone}><Home /></InstanceProvider>);
  await screen.findByRole("textbox", { name: "Prénom" });
  return user;
}

beforeEach(() => {
  setBrowserFrontUrls({ ADMINISTRATION_FRONT_URL: "https://admin.test.example/" });
  vi.mocked(loadSettings).mockResolvedValue(bootstrap());
  vi.mocked(saveProfile).mockImplementation(async (patch) => ({
    ...bootstrap().profile,
    ...patch,
  }));
});

describe("Settings page", () => {
  it("MAIR-851: a confirmed save is announced once by a closable toast at the top right, never before the receipt", async () => {
    let confirm;
    vi.mocked(saveProfile).mockImplementation(() => new Promise(resolve => { confirm = resolve; }));
    const user = await openSettings();
    await user.clear(screen.getByRole("textbox", { name: "Prénom" }));
    await user.type(screen.getByRole("textbox", { name: "Prénom" }), "Updated");
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
    expect(receipt()).toBeNull();
    await act(async () => confirm({ ...bootstrap().profile, first_name: "Updated" }));
    const toast = receipt();
    expect(toast.textContent).toContain("Votre profil a été enregistré.");
    expect(toast.closest('[data-placement="top-end"], section')).not.toBeNull();
    expect(screen.getAllByRole("status").filter(node => node.textContent.includes("Votre profil a été enregistré.")).length).toBe(1);
    await user.click(within(toast).getByRole("button", { name: "Fermer la notification" }));
    expect(receipt()).toBeNull();
    expect(saveProfile).toHaveBeenCalledTimes(1);
  });

  it("renders six recognizable tabs with hidden icons and a responsive grid of the profile fields", async () => {
    await openSettings();
    // MAIR-608: the tabs are the lib Tabs (Figma Base/Tabs) with the lib Icon per tab.
    const navigation = screen.getByRole("tablist", { name: "Paramètres" });
    expect(navigation.closest(".settings-tabs")).not.toBeNull();
    for (const label of ["Profil", "Sécurité", "Sessions", "Notifications", "Apparence", "Général"]) {
      const tab = within(navigation).getByRole("tab", { name: label, exact: true });
      expect(tab.querySelector('svg[aria-hidden="true"][focusable="false"]')).toBeTruthy();
      expect(tab.id).toBe(`settings-tab-${{ Profil: 'profile', Sécurité: 'security', Sessions: 'sessions', Notifications: 'notifications', Apparence: 'appearance', Général: 'general' }[label]}`);
      expect(tab.getAttribute("aria-controls")).toBe(tab.getAttribute("aria-selected") === "true"
        ? tab.id.replace("-tab-", "-panel-") : null);
    }
    const grid = screen.getByRole("textbox", { name: "Prénom" }).closest(".settings-profile-fields");
    expect(within(grid).getAllByRole("textbox").map((field) => field.name)).toEqual(["first_name", "last_name", "email", "phone", "service", "job_title", "biography"]);
    expect(screen.getByRole("tabpanel").className).toBe("settings-panel");
    expect(loadSettings).toHaveBeenCalledTimes(1);
  });

  it("keeps focus-following keyboard selection after adding decorative icons", async () => {
    const user = await openSettings();
    const tabs = within(screen.getByRole("tablist", { name: "Paramètres" })).getAllByRole("tab");
    await user.click(tabs[0]);
    for (const [key, selected] of [["{ArrowLeft}", 5], ["{ArrowRight}", 0], ["{End}", 5], ["{Home}", 0], ["{ArrowRight}", 1]]) {
      await user.keyboard(key);
      expect(document.activeElement).toBe(tabs[selected]);
      expect(tabs[selected].getAttribute("aria-selected")).toBe("true");
      expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(tabs[selected].id);
    }
    expect(loadSettings).toHaveBeenCalledTimes(1);
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("renders contract-backed profile fields without an invented session", async () => {
    await openSettings();

    expect(loadSettings).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Test");
    expect(screen.getByRole("textbox", { name: "E-mail" }).value).toBe("test@example.invalid");
    expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(true);
  });

  it("sends only changed profile fields and confirms the persisted result", async () => {
    const user = await openSettings();
    await user.clear(screen.getByRole("textbox", { name: "Prénom" }));
    await user.type(screen.getByRole("textbox", { name: "Prénom" }), "Updated");
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));

    expect(saveProfile).toHaveBeenCalledExactlyOnceWith({ first_name: "Updated" });
    await screen.findByRole("group", { name: "Profil enregistré" });
    expect(receipt().textContent).toContain("Votre profil a été enregistré.");
    expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(true);
  });

  it("retains an unsaved edit and shows an error when the BFF rejects it", async () => {
    vi.mocked(saveProfile).mockRejectedValue(new Error("Service indisponible"));
    const user = await openSettings();
    await user.clear(screen.getByRole("textbox", { name: "Prénom" }));
    await user.type(screen.getByRole("textbox", { name: "Prénom" }), "Updated");
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));

    expect(await findToastAlert()).toContain("Service indisponible");
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Updated");
    expect(receipt()).toBeNull();
  });

  it.each([
    ["incomplete object", {}],
    ["null", null],
    ["array", []],
    ["missing first name", { last_name: "Returned", email: "returned@example.invalid" }],
    ["non-string surname", { ...bootstrap().profile, last_name: 42 }],
    ["non-string email", { ...bootstrap().profile, email: false }],
    ["non-string phone", { ...bootstrap().profile, phone: 42 }],
    ["body-less response", undefined],
  ])("retains all four draft fields after an unusable %s confirmation and permits retry", async (_label, reply) => {
    vi.mocked(saveProfile).mockResolvedValueOnce(reply);
    const user = await openSettings();
    const draft = { first_name: "Draft", last_name: "Surname", email: "draft@example.invalid", phone: "+33987654321" };
    const fields = [["Prénom", "first_name"], ["Nom", "last_name"], ["E-mail", "email"], ["Téléphone", "phone"]];
    for (const [label, field] of fields) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: draft[field] } });
    }
    // MAIR-511: a changed e-mail asks for the current password, sent once as current_password.
    fireEvent.change(screen.getByLabelText("Mot de passe actuel"), { target: { value: "secret" } });
    const payload = { ...draft, current_password: "secret" };
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
    expect(await findToastAlert()).toContain("L’enregistrement du profil n’a pas été confirmé. Réessayez.");
    expect(saveProfile).toHaveBeenCalledExactlyOnceWith(payload);
    expect(screen.getByLabelText("Mot de passe actuel").value).toBe("secret");
    expect(receipt()).toBeNull();
    for (const [label, field] of fields) {
      expect(screen.getByRole("textbox", { name: label }).value).toBe(draft[field]);
      expect(screen.getByRole("textbox", { name: label }).disabled).toBe(false);
    }
    await user.click(screen.getByRole("tab", { name: "Sécurité", exact: true }));
    await user.click(screen.getByRole("tab", { name: "Profil", exact: true }));
    for (const [label, field] of fields) expect(screen.getByRole("textbox", { name: label }).value).toBe(draft[field]);
    vi.mocked(saveProfile).mockResolvedValueOnce({ ...draft, first_name: "Official", phone: null });
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
    expect(saveProfile.mock.calls).toEqual([[payload], [payload]]);
    expect(screen.queryByLabelText("Mot de passe actuel")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Official");
    expect(screen.getByRole("textbox", { name: "Téléphone" }).value).toBe("");
    expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(true);
    expect(pageAlerts()).toHaveLength(0);
    expect((await screen.findByRole("group", { name: "Profil enregistré" })).textContent).toContain("Votre profil a été enregistré.");
  });

  it("locks one pending save across tab returns, retains a refused draft and unlocks a confirmed retry", async () => {
    let rejectSave;
    vi.mocked(saveProfile).mockImplementationOnce(() => new Promise((resolve, reject) => { rejectSave = reject; }));
    const user = await openSettings();
    const firstName = screen.getByRole("textbox", { name: "Prénom" });
    await user.clear(firstName); await user.type(firstName, "Updated");
    const form = firstName.closest("form");
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(saveProfile).toHaveBeenCalledExactlyOnceWith({ first_name: "Updated" });
    expect(form.getAttribute("aria-busy")).toBe("true");
    for (const label of ["Prénom", "Nom", "E-mail", "Téléphone"]) {
      expect(screen.getByRole("textbox", { name: label }).disabled).toBe(true);
    }
    await user.type(firstName, "Discarded edit");
    expect(firstName.value).toBe("Updated");
    expect(screen.getByRole("button", { name: "Enregistrement…" }).disabled).toBe(true);
    expect(receipt()).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Sécurité" }));
    await user.click(screen.getByRole("tab", { name: "Profil" }));
    expect(screen.getByRole("textbox", { name: "Prénom" }).disabled).toBe(true);
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Updated");
    await act(async () => { rejectSave(new Error("Service indisponible")); });
    expect(toastAlertText()).toContain("Service indisponible");
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("Updated");
    expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(false);

    let resolveSave;
    vi.mocked(saveProfile).mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
    await user.click(screen.getByRole("button", { name: "Enregistrer", exact: true }));
    expect(saveProfile).toHaveBeenCalledTimes(2);
    expect(saveProfile).toHaveBeenLastCalledWith({ first_name: "Updated" });
    expect(pageAlerts()).toHaveLength(0);
    expect(receipt()).toBeNull();
    await act(async () => { resolveSave({ ...bootstrap().profile, first_name: "UPDATED", last_name: "USER" }); });
    expect(receipt().textContent).toContain("Votre profil a été enregistré.");
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("UPDATED");
    expect(screen.getByRole("textbox", { name: "Nom" }).value).toBe("USER");
    for (const label of ["Prénom", "Nom", "E-mail", "Téléphone"]) {
      expect(screen.getByRole("textbox", { name: label }).disabled).toBe(false);
    }
    await user.type(screen.getByRole("textbox", { name: "Prénom" }), " again");
    expect(screen.getByRole("textbox", { name: "Prénom" }).value).toBe("UPDATED again");
    expect(screen.getByRole("button", { name: "Enregistrer", exact: true }).disabled).toBe(false);
  });

  it.each([
    ["available", "Aucune session à afficher."],
    ["unavailable", "Les sessions sont temporairement indisponibles."],
  ])("shows the %s session state honestly", async (source, message) => {
    vi.mocked(loadSettings).mockResolvedValue(bootstrap({ sources: { sessions: source } }));
    const user = await openSettings();
    await user.click(screen.getByRole("tab", { name: "Sessions" }));

    expect(screen.getByText(message)).toBeTruthy();
  });

  it("formats real session timestamps without exposing raw ISO values", async () => {
    vi.mocked(loadSettings).mockResolvedValue(bootstrap({
      sessions: [{
        id: "session-1",
        device_info: "Firefox sur Linux",
        ip_address: "192.0.2.10",
        created_at: "2026-09-15T08:00:00Z",
        expires_at: "2026-09-22T08:00:00Z",
        revoked_at: null,
      }],
    }));
    const user = await openSettings({ timeZone: "Indian/Reunion" });
    await user.click(screen.getByRole("tab", { name: "Sessions" }));

    const dates = document.querySelectorAll("time");
    expect(dates).toHaveLength(2);
    expect(dates[0].dateTime).toBe("2026-09-15T08:00:00Z");
    expect(dates[1].dateTime).toBe("2026-09-22T08:00:00Z");
    expect(dates[0].textContent).toBe(new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "medium", timeStyle: "short", timeZone: "Indian/Reunion",
    }).format(new Date(dates[0].dateTime)));
    expect(screen.queryByText("2026-09-15T08:00:00Z")).toBeNull();
  });

  it("does not invent dates for invalid session timestamps", async () => {
    vi.mocked(loadSettings).mockResolvedValue(bootstrap({
      sessions: [{
        id: "session-2",
        device_info: "Firefox sur Linux",
        ip_address: "192.0.2.10",
        created_at: "2026-02-30T08:00:00Z",
        expires_at: "not-a-date",
        revoked_at: null,
      }],
    }));
    const user = await openSettings();
    await user.click(screen.getByRole("tab", { name: "Sessions" }));

    expect(screen.getAllByText("Date indisponible")).toHaveLength(2);
    expect(document.querySelectorAll("time")).toHaveLength(0);
    expect(screen.queryByText("not-a-date")).toBeNull();
  });

  it.each([["Notifications", "Préférences de notification"], ["Apparence", "Apparence"], ["Général", "Langue et région"]])("shows the persisted %s controls, saved at once or by their form", async (tabName, heading) => {
    const user = await openSettings();
    await user.click(screen.getByRole("tab", { name: tabName }));

    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    if (tabName === "Général") expect(screen.getByRole("button", { name: "Enregistrer" }).disabled).toBe(true);
    else expect(screen.getByText(/s’appliquent immédiatement/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enregistrer les préférences" })).toBeNull();
    expect(document.querySelector("main").textContent).not.toContain("BFF");
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("has labeled controls, keyboard navigation and no serious axe violations", async () => {
    const user = await openSettings();
    const navigation = screen.getByRole("tablist", { name: "Paramètres" });
    const profileTab = within(navigation).getByRole("tab", { name: "Profil" });
    for (let index = 0; index < 12 && document.activeElement !== profileTab; index += 1) {
      await user.tab();
    }
    expect(document.activeElement).toBe(profileTab);

    const results = await axe(document.querySelector("main"));
    expect(results.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
  });
});

for (const [role, unusedRoleResult, expected] of [['Admin', false, true], ['Guest', true, false], [undefined, true, false]]) {
  it(`administration follows the trusted SSR role ${role ?? 'missing claim'} without a role lookup`, async () => {
    await openSettings({ role });
    if (expected) expect(screen.getAllByRole('button', { name: 'Administration', exact: true, hidden: true }).length).toBeGreaterThan(0);
    else expect(screen.queryAllByRole('button', { name: 'Administration', exact: true, hidden: true })).toHaveLength(0);
    expect(loadSettings).toHaveBeenCalledTimes(1);
  });
}

it('an unavailable role endpoint cannot hide navigation confirmed by the Admin SSR claim', async () => {
  await openSettings({ role: 'Admin' });
  expect(screen.getAllByRole('button', { name: 'Administration', exact: true, hidden: true }).length).toBeGreaterThan(0);
  expect(screen.getByRole('textbox', { name: 'Prénom' }).value).toBe('Test');
  expect(loadSettings).toHaveBeenCalledTimes(1);
});
