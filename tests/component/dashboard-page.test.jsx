import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from './framed';
import { frontUrl } from "@/lib/front-urls";
import { findPageAlert, pageAlert, pageAlerts, pageStatus } from './page-roles';

const getDashboardBootstrap = vi.hoisted(() => vi.fn());
vi.mock('@/lib/bff-client', () => ({ bffMairie360: { getDashboardBootstrap: async (options) => ({ data: await getDashboardBootstrap(options) }) } }));
vi.mock("@/lib/front-urls", () => ({ frontUrl: vi.fn(() => undefined) }));

function bootstrap(overrides = {}) {
  return {
    userFirstName: "Test",
    projects: [
      { id: "project-1", title: "Projet test", progress: 25, status: "review", dueDate: "2026-09-20" },
    ],
    tasks: [
      { id: "task-1", title: "Tâche test", dueDate: "2026-09-21", priority: "high", completed: false, projectId: "project-1" },
    ],
    events: [
      { id: 1, title: "Événement test", date: "2026-09-22", startTime: "10:00", location: "Salle test" },
    ],
    metrics: { totalProjects: 1 },
    sources: { projects: "available", tasks: "available", calendar: "available" },
    ...overrides,
  };
}

/** « Réessayer » of one tile (MAIR-1378): an unavailable source is retried from its own tile. */
const tileRetry = (title) => within(screen.getByRole("region", { name: title })).getByRole("button", { name: "Réessayer" });

async function openDashboard() {
  const user = userEvent.setup();
  render(<Home />);
  // MAIR-899: the tiles are drawn while loading; wait for their skeleton rows to give way to the data.
  await waitFor(() => expect(document.querySelector("[data-skeleton]")).toBeNull());
  return user;
}

beforeEach(() => {
  vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap());
});

describe("Dashboard page", () => {
  it("MAIR-1255 shows the tile titles alone, whether or not the BFF sends counts", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({
      metrics: { totalProjects: 12, eventsThisMonth: 7, eventsPeriod: { from: "2026-11-01", to: "2026-11-30" } },
    }));
    await openDashboard();
    expect(screen.getByRole("region", { name: "Projets récents" }).querySelector("h2").textContent).toBe("Projets récents");
    expect(screen.getByRole("region", { name: "Événements à venir" }).querySelector("h2").textContent).toBe("Événements à venir");
    expect(document.body.textContent).not.toMatch(/12 projets|7 en novembre/);
    expect(document.querySelector(".dashboard-panel-indicator")).toBeNull();
  });

  it("keeps invalid deadline text and only selectable valid events from a partial bootstrap", async () => {
    const payload = bootstrap({ events: [
      { id: "bad", title: "Impossible day", date: "2026-02-31", startTime: "09:00" },
      { id: "good", title: "Valid leap day", date: "2028-02-29", startTime: "09:00" },
    ] });
    payload.projects[0].dueDate = "3";
    vi.mocked(getDashboardBootstrap).mockResolvedValue(payload);
    await openDashboard();
    expect(screen.getByRole("button", { name: /Projet test/ }).textContent).toContain("Échéance : 3");
    expect(screen.getByRole("button", { name: /Projet test/ }).textContent).not.toContain("2001");
    expect(screen.queryByRole("button", { name: /Impossible day/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Valid leap day/ })).toBeTruthy();
    expect(screen.getByText(/Certains événements reçus ont une date ou une heure illisible/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Actualiser les dates illisibles" })).toHaveLength(1);
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
  });

  it("does not announce an empty calendar for unusable dates and recovers to confirmed empty through explicit GET", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValueOnce(bootstrap({ events: [
      { id: "bad", title: "Impossible time", date: "2026-10-06", startTime: "24:00" },
    ] })).mockResolvedValueOnce(bootstrap({ events: [] }));
    await openDashboard();
    expect(screen.queryByText("Aucun événement à venir.")).toBeNull();
    const unavailable = screen.getByRole("region", { name: "Événements à venir" });
    expect(within(unavailable).getByRole("status").textContent).toContain("Les événements reçus ne peuvent pas être affichés");
    expect(within(unavailable).getByRole("button", { name: "Ouvrir le calendrier" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Impossible time/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Actualiser les dates illisibles" }));
    await screen.findByText("Aucun événement à venir.");
    expect(screen.queryByText(/Certains événements reçus/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Actualiser les dates illisibles" })).toBeNull();
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(2);
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(2);
  });

  it("loads only the published bootstrap and renders DTO-backed cards", async () => {
    let resolveBootstrap;
    vi.mocked(getDashboardBootstrap).mockImplementation(() => new Promise((resolve) => {
      resolveBootstrap = resolve;
    }));
    render(<Home />);
    expect(pageStatus().textContent).toContain("Chargement");
    await act(async () => resolveBootstrap(bootstrap()));
    // MAIR-899: the tiles are drawn while loading; wait for their skeleton rows to give way to the data.
  await waitFor(() => expect(document.querySelector("[data-skeleton]")).toBeNull());

    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
    expect(getDashboardBootstrap).toHaveBeenCalledWith(expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tâche test/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Événement test/ })).toBeTruthy();
    expect([...screen.getByRole("main").childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim() === "0")).toBe(false);
    expect(screen.queryByRole("heading", { name: "Actions rapides" })).toBeNull();
  });

  it("preserves the heading, ordered cards and their existing controls", async () => {
    await openDashboard();
    const heading = screen.getByRole("heading", { name: /^Bon(?:jour|soir)/ });
    const pageSection = heading.closest("section");
    const cardHeadings = within(pageSection).getAllByRole("heading", { level: 2 });
    expect(cardHeadings.map(node => node.textContent)).toEqual([
      "Projets récents", "Tâches en attente", "Événements à venir", "Mes formations",
    ]);
    const cardGrid = cardHeadings[0].closest("section").parentElement;
    // MAIR-1378: the banners (none here) sit between the welcome and the tiles.
    const notices = heading.closest("header").nextElementSibling;
    expect(notices.classList.contains("dashboard-notices")).toBe(true);
    expect(notices.childElementCount).toBe(0);
    expect(notices.nextElementSibling).toBe(cardGrid);
    expect(cardHeadings.every(node => node.closest("section").parentElement === cardGrid)).toBe(true);
    expect(within(pageSection).getAllByRole("button", { name: /Voir les projets|Voir les tâches|Ouvrir le calendrier/ })).toHaveLength(3);
    // JSDOM does not lay out the compiled utility CSS. Pixel gaps and responsive
    // tracks are measured separately in the native browser on the final main.
  });

  it("keeps long DTO titles in the scoped responsive cards with their controls", async () => {
    const longTitle = "DashboardTitleWithoutSpaces".repeat(12);
    const payload = bootstrap();
    payload.projects[0].title = longTitle;
    payload.tasks[0].title = longTitle;
    payload.events[0].title = longTitle;
    payload.events[0].location = longTitle;
    vi.mocked(getDashboardBootstrap).mockResolvedValue(payload);
    await openDashboard();

    const grid = screen.getByRole("heading", { name: /^Bon(?:jour|soir)/ }).closest("section").querySelector(".dashboard-content-grid");
    expect(grid.querySelector(".dashboard-recent-projects")).toBeTruthy();
    expect(grid.querySelector(".dashboard-pending-tasks")).toBeTruthy();
    expect(grid.querySelector(".dashboard-upcoming-events")).toBeTruthy();
    expect(within(grid).queryAllByRole("link", { name: /Voir les projets|Voir les tâches|Ouvrir le calendrier/ }).length + within(grid).queryAllByRole("button", { name: /Voir les projets|Voir les tâches|Ouvrir le calendrier/ }).length).toBe(3);
    // Titles keep their own line; the event location follows its time (« 09:00 · lieu », MAIR-907).
    expect(within(grid).getAllByText(longTitle)).toHaveLength(3);
    expect(within(grid).getByText(new RegExp(`· ${longTitle}$`))).toBeTruthy();
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
  });

  it("uses contextual destinations and disables actions when configuration is missing", async () => {
    await openDashboard();
    for (const label of ["Voir les projets", "Voir les tâches", "Ouvrir le calendrier"]) {
      expect(screen.getByRole("button", { name: label }).disabled).toBe(true);
    }
  });

  it("shows empty sections instead of invented cards", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({ projects: [], tasks: [], events: [] }));
    await openDashboard();

    expect(screen.getByText("Aucun projet récent.")).toBeTruthy();
    expect(screen.getByText("Aucune tâche en attente.")).toBeTruthy();
    expect(screen.getByText("Aucun événement à venir.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Projet test|Tâche test|Événement test/ })).toBeNull();
  });

  it.each(["", "   "])("shows a neutral greeting without a first name (%j)", async (userFirstName) => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({ userFirstName }));
    await openDashboard();

    expect(screen.getByText("Bienvenue sur votre espace Mairie360.")).toBeTruthy();
    expect(screen.queryByText(/Bienvenue\s*,/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Utilisateur" })).toBeNull();
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
  });

  it("trims a nonblank first name in the greeting and account menu", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({ userFirstName: "  Alice  " }));
    await openDashboard();

    expect(screen.getByText(/^Bon(?:jour|soir) Alice$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Alice/ })).toBeTruthy();
    expect(screen.queryByText(/Bienvenue\s{2}|Alice\s{2}/)).toBeNull();
  });

  it("keeps upcoming events in a responsive grid without changing their chronological order", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({
      events: [
        { id: 3, title: "Dernier rendez-vous", date: "2026-09-24", startTime: "14:00", location: "Salle C" },
        { id: 1, title: "Premier rendez-vous", date: "2026-09-22", startTime: "09:00", location: "Salle A" },
        { id: 2, title: "Deuxième rendez-vous", date: "2026-09-23", startTime: "11:00", location: "Salle B" },
      ],
    }));
    await openDashboard();

    const events = screen.getByRole("heading", { name: "Événements à venir" }).closest("section");
    // MAIR-907: one column of compact rows in the tile.
    expect(events.querySelector(".dashboard-upcoming-events-grid")).toBeNull();
    expect(within(events).getAllByRole("button").slice(1).map((button) => button.textContent)).toEqual([
      expect.stringContaining("Premier rendez-vous"),
      expect.stringContaining("Deuxième rendez-vous"),
      expect.stringContaining("Dernier rendez-vous"),
    ]);
    expect(within(events).getByRole("button", { name: "Ouvrir le calendrier" })).toBeTruthy();
  });

  it("warns when one BFF source is unavailable without inventing its data", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValue(bootstrap({
      events: [],
      sources: { projects: "available", tasks: "available", calendar: "unavailable" },
    }));
    await openDashboard();

    expect(pageStatus().textContent).toContain("temporairement indisponibles");
    expect(screen.getByText("Événements indisponibles.")).toBeTruthy();
    // MAIR-1255 (artifact): the banner names the missing data and the tile names the module that did not answer.
    expect(screen.getByText("Les événements à venir ne peuvent pas être affichés pour le moment.")).toBeTruthy();
    expect(screen.getByText("Le calendrier ne répond pas.")).toBeTruthy();
    expect(screen.queryByText("Aucun événement à venir.")).toBeNull();
    expect(screen.queryByRole("button", { name: /Événement test/ })).toBeNull();
  });

  it("shows a controlled error when bootstrap fails", async () => {
    vi.mocked(getDashboardBootstrap).mockRejectedValue(new Error("Service indisponible"));
    render(<Home />);

    // MAIR-915, MAIR-1378 (artifact): a fixed message, never the service's; one card below the welcome, in place of the
    // tiles, with the error state and « Réessayer ».
    const alert = await findPageAlert();
    expect(within(alert).getByRole("heading", { level: 2 }).textContent).toBe("Le tableau de bord est temporairement indisponible.");
    expect(screen.queryByText(/Service indisponible/)).toBeNull();
    expect(screen.getByText("Le service n’a pas répondu. Vos projets, tâches, événements et formations s’afficheront dès qu’il répondra.")).toBeTruthy();
    expect(within(alert).getByRole("button", { name: "Réessayer" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Projets récents" })).toBeNull();
    expect(screen.getAllByRole("heading", { name: /^Bon(?:jour|soir)/, level: 1 })).toHaveLength(1);
  });

  it("recovers an initial failure through keyboard activation without automatically retrying", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardBootstrap).mockRejectedValueOnce(new Error("Chargement refusé"));
    render(<Home />);
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 20 && document.activeElement !== retry; index += 1) await user.tab();
    expect(document.activeElement).toBe(retry);
    await user.keyboard("{Enter}");
    // MAIR-1378: the card stays until the read answers, then the tiles show the data.
    await screen.findByRole("button", { name: /Projet test/ });
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(2);
    expect((pageAlerts()[0] ?? null)).toBeNull();
    expect(document.querySelector(".dashboard-failure")).toBeNull();
  });

  it("locks partial-source recovery until its one read completes and preserves confirmed cards on refusal", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValueOnce(bootstrap({ events: [], sources: { projects: "available", tasks: "available", calendar: "unavailable" } }));
    const user = await openDashboard();
    let refuse;
    vi.mocked(getDashboardBootstrap).mockImplementationOnce(() => new Promise((resolve, reject) => { refuse = reject; }));
    // MAIR-1378 (artifact): an unavailable source is retried from its own tile.
    const retry = tileRetry("Événements à venir");
    await user.dblClick(retry);
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(2);
    expect(retry.disabled).toBe(true);
    expect(retry.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
    await act(async () => refuse(new Error("Actualisation refusée")));
    expect((await findPageAlert()).textContent).toBe("Le tableau de bord est temporairement indisponible.");
    expect(screen.queryByText(/Actualisation refusée/)).toBeNull();
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
    expect(screen.getByText("Les dernières données reçues restent affichées.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Réessayer le chargement" }));
    await screen.findByRole("button", { name: /Événement test/ });
    expect((pageAlerts()[0] ?? null)).toBeNull();
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(3);
  });

  it("aborts a pending read on unmount without a new request", async () => {
    let finish;
    let signal;
    vi.mocked(getDashboardBootstrap).mockImplementation((init) => {
      signal = init.signal;
      return new Promise((resolve) => { finish = resolve; });
    });
    const mounted = render(<Home />);
    mounted.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => finish(bootstrap()));
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: /^Bon(?:jour|soir)/ })).toBeNull();
  });

  it("guards consecutive recovery events before the disabled state renders", async () => {
    vi.mocked(getDashboardBootstrap).mockResolvedValueOnce(bootstrap({ events: [], sources: { projects: "available", tasks: "available", calendar: "unavailable" } }));
    await openDashboard();
    let finish;
    vi.mocked(getDashboardBootstrap).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const retry = tileRetry("Événements à venir");
    act(() => { fireEvent.click(retry); fireEvent.click(retry); });
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(2);
    expect(retry.disabled).toBe(true);
    await act(async () => finish(bootstrap()));
    expect(within(screen.getByRole("region", { name: "Événements à venir" })).queryByRole("button", { name: "Réessayer" })).toBeNull();
  });

  it("does not turn a logout failure into a bootstrap retry or hide confirmed cards", async () => {
    const user = await openDashboard();
    await user.click(screen.getByRole("button", { name: /Test/ }));
    await user.click(await screen.findByText("Se déconnecter", { exact: true }));
    // MAIR-919: lib-components 2.x confirms the logout first (MAIR-834).
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Se déconnecter" }));
    expect((await findPageAlert()).textContent).toBe("La déconnexion est temporairement indisponible.Réessayez dans quelques instants.");
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Réessayer le chargement" })).toBeNull();
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(1);
  });

  it("ignores an aborted StrictMode read even when it resolves after the replacement", async () => {
    const reads = [];
    vi.mocked(getDashboardBootstrap).mockImplementation((init) => new Promise((resolve) => reads.push({ signal: init.signal, resolve })));
    render(<StrictMode><Home /></StrictMode>);
    expect(reads).toHaveLength(2);
    expect(reads[0].signal.aborted).toBe(true);
    await act(async () => reads[1].resolve(bootstrap({ userFirstName: "Réponse actuelle" })));
    await screen.findByText(/^Bon(?:jour|soir) Réponse actuelle$/);
    await act(async () => reads[0].resolve(bootstrap({ userFirstName: "Réponse obsolète" })));
    expect(screen.getByText(/^Bon(?:jour|soir) Réponse actuelle$/)).toBeTruthy();
    expect(screen.queryByText(/Réponse obsolète/)).toBeNull();
  });

  it("recovers to confirmed empty data without clearing an independent logout refusal", async () => {
    const user = userEvent.setup();
    vi.mocked(getDashboardBootstrap).mockRejectedValueOnce(new Error("Lecture initiale refusée"));
    render(<Home />);
    await findPageAlert();
    vi.mocked(getDashboardBootstrap).mockResolvedValueOnce(bootstrap({
      events: [], sources: { projects: "available", tasks: "available", calendar: "unavailable" },
    }));
    await user.click(within(await findPageAlert()).getByRole("button", { name: "Réessayer" }));
    await screen.findByRole("button", { name: /Projet test/ });

    let refuse;
    vi.mocked(getDashboardBootstrap).mockImplementationOnce(() => new Promise((resolve, reject) => { refuse = reject; }));
    const refresh = tileRetry("Événements à venir");
    act(() => { fireEvent.click(refresh); fireEvent.click(refresh); });
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(3);
    expect(refresh.disabled).toBe(true);
    await act(async () => refuse(new Error("Nouvelle lecture refusée")));
    await waitFor(() => expect(screen.getByText("Les dernières données reçues restent affichées.")).toBeTruthy());
    expect(screen.getByRole("button", { name: /Projet test/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Test/ }));
    await user.click(await screen.findByText("Se déconnecter", { exact: true }));
    // MAIR-919: lib-components 2.x confirms the logout first (MAIR-834).
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Se déconnecter" }));
    await screen.findByText("La déconnexion est temporairement indisponible.");
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(3);

    vi.mocked(getDashboardBootstrap).mockResolvedValueOnce(bootstrap({
      projects: [], tasks: [], events: [], userFirstName: "Confirmé", metrics: { totalProjects: 0 },
    }));
    await user.click(screen.getByRole("button", { name: "Réessayer le chargement" }));
    await screen.findByText(/^Bon(?:jour|soir) Confirmé$/);
    expect(screen.getByText("Aucun projet récent.")).toBeTruthy();
    expect(screen.getByText("Aucune tâche en attente.")).toBeTruthy();
    expect(screen.getByText("Aucun événement à venir.")).toBeTruthy();
    expect(screen.queryByText("Nouvelle lecture refusée")).toBeNull();
    expect(screen.queryByRole("button", { name: "Réessayer le chargement" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Projet test/ })).toBeNull();
    expect(pageAlert().textContent).toBe("La déconnexion est temporairement indisponible.Réessayez dans quelques instants.");
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(4);
    expect(getDashboardBootstrap).toHaveBeenCalledTimes(4);
  });

  it("keeps section controls keyboard-reachable and free of serious axe violations", async () => {
    vi.mocked(frontUrl).mockImplementation(key => `https://${key.toLowerCase()}.example/`);
    const user = await openDashboard();
    const projects = screen.getByRole("heading", { name: /^Projets récents/ }).closest("section");
    const viewAll = within(projects).getByRole("link", { name: "Voir les projets" });
    for (let index = 0; index < 20 && document.activeElement !== viewAll; index += 1) {
      await user.tab();
    }
    expect(document.activeElement).toBe(viewAll);

    const results = await axe(document.querySelector("main"));
    expect(results.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
    expect(frontUrl).toHaveBeenCalledWith("PROJECT_FRONT_URL");
  });
});
