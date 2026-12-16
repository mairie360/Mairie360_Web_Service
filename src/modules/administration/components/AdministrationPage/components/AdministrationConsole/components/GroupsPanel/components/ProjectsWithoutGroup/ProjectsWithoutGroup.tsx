"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { Button, DataTable, Panel, StatusPill, formatDateTime, type DataTableColumn } from "@mairie360/lib-components/primitives";

import { administrationApi, type ProjectWithoutGroup } from '@/modules/administration/lib/administration-api';
import { getActiveFrontHrefs } from '@/lib/navigation';
import { useSectionNavigation } from '@/lib/section-navigation';

/**
 * Where « Choisir un groupe » leads: the project in the Projects front (its deep link, `?project=<id>`), where the
 * manager edits the project to give it a group. The Projects front reads no `edit` parameter.
 */
export function projectGroupHref(projectsFront: string | undefined, projectId: string) {
  if (!projectsFront) return undefined;
  // The projects are a section of this front: its destination is a route (`/projets`), kept relative.
  const relative = projectsFront.startsWith("/");
  const url = new URL(projectsFront, "http://front.invalid");
  url.searchParams.set("project", projectId);
  return relative ? `${url.pathname}${url.search}` : url.href;
}

/**
 * F21 (MAIR-683): projects created before the groups or whose group was deleted, above the groups, with
 * « Choisir un groupe » opening the project in the Projects front. Empty: « Tous les projets ont un groupe ».
 * MAIR-1383: the count is a badge after the title (no more « (N) » in it).
 */
export function ProjectsWithoutGroup() {
  const [projects, setProjects] = useState<ProjectWithoutGroup[] | null>(null);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<"loading" | "default" | "error">("loading");
  const revision = useRef(0);
  const projectsFront = getActiveFrontHrefs().projects;
  // The project opens in the projects section through the client router: the shared shell stays in place.
  const openSection = useSectionNavigation();
  const load = useCallback(async () => {
    const current = ++revision.current;
    setState("loading");
    try {
      const received = await administrationApi.listProjectsWithoutGroup();
      if (current !== revision.current) return;
      setProjects(received.projects);
      setTotal(received.total);
      setState("default");
    } catch {
      if (current === revision.current) setState("error");
    }
  }, []);
  useEffect(() => { void load(); return () => { revision.current += 1; }; }, [load]);

  const columns: DataTableColumn<ProjectWithoutGroup>[] = [
    { key: "title", header: "Projet", kind: "strong", cell: (project) => project.title },
    { key: "createdAt", header: "Créé le", cell: (project) => (project.createdAt ? formatDateTime(project.createdAt, "dateOnly") : null) ?? "—" },
    {
      key: "actions", header: "Actions", hideHeader: true, kind: "actions",
      cell: (project) => {
        const href = projectGroupHref(projectsFront, project.id);
        return href
          ? <Button variant="outline" tone="neutral" size="s" icon={BriefcaseBusiness} aria-label={`Choisir un groupe pour ${project.title}`} onClick={() => openSection(href)}>Choisir un groupe</Button>
          : null;
      },
    },
  ];
  const tableState = state === "loading" ? "loading" : state === "error" ? "error" : (projects ?? []).length === 0 ? "empty" : "default";
  const listed = state === "default" && total > 0;
  return (
    // MAIR-1383 (artifact): the count is a badge beside the title; the description says what to do while projects wait.
    <Panel className="administration-panel" flush
      title={<span className="inline-flex items-center gap-2">Projets sans groupe{listed && <StatusPill label={String(total)} tone="warning" size="s" />}</span>}
      description={listed
        ? "Projets créés avant les groupes, ou dont le groupe a été supprimé. Choisissez-leur un groupe depuis le module Projets."
        : "Chaque projet doit être rattaché à un groupe."}>
      <DataTable<ProjectWithoutGroup> label="Projets sans groupe" columns={columns} rows={projects ?? []} rowKey={(project) => project.id} state={tableState} skeletonRows={2}
        stateProps={tableState === "error"
          ? { title: "Les projets sans groupe sont indisponibles.", onRetry: () => void load() }
          : { title: "Tous les projets ont un groupe", description: "Rien à rattacher pour le moment." }} />
    </Panel>
  );
}
