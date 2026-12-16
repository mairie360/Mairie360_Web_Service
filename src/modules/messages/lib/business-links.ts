/**
 * MAIR-1421 F52: the page of a `#` reference (a project, a task, an event) in this front.
 *
 * The BFF builds the page of a reference from `PROJECT_FRONT_URL` / `CALENDAR_FRONT_URL`
 * (`<front>/?project=<id>&task=<id>`, `<front>/?date=<day>&event=<id>`). The single BFF is not given them, so its
 * references came without a page and were not links; an older configuration names the host of a retired front,
 * which only redirects to the home page. The query of such a URL is kept and opened on the route of its section on
 * this origin (`/projets`, `/calendrier`); a project needs no URL at all, its id is enough. A task or an event without
 * a URL cannot be opened (the projects section needs the task's project, the calendar the event's day).
 */

const PROJECTS_ROUTE = "/projets";
const CALENDAR_ROUTE = "/calendrier";
const REFERENCE_ID = /^(project|task|event)-(\d{1,9})$/;

type Reference = { id?: string | number; kind?: string; href?: string; url?: string };

function route(path: string, entries: Array<[string, string | null]>) {
  const query = new URLSearchParams();
  for (const [name, value] of entries) if (value) query.set(name, value);
  return `${path}?${query.toString()}`;
}

/** The page of `reference` on this origin, the URL it carries when it names no project nor event, else `undefined`. */
export function businessReferenceHref(reference: Reference): string | undefined {
  const given = (reference.href ?? reference.url)?.trim() || undefined;
  if (given) {
    let url: URL | null = null;
    try { url = new URL(given, "http://front.invalid"); } catch { url = null; }
    const params = url?.searchParams;
    const project = params?.get("project")?.trim();
    if (project && reference.kind !== "event") return route(PROJECTS_ROUTE, [["project", project], ["task", params!.get("task")?.trim() || null]]);
    const event = params?.get("event")?.trim();
    const date = params?.get("date")?.trim();
    if (event && date && reference.kind !== "project" && reference.kind !== "task") return route(CALENDAR_ROUTE, [["date", date], ["event", event]]);
  }
  const match = REFERENCE_ID.exec(String(reference.id ?? "").trim());
  if (match?.[1] === "project" && (!reference.kind || reference.kind === "project")) return route(PROJECTS_ROUTE, [["project", match[2]]]);
  return given;
}
