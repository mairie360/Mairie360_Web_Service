"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Button, DataTable, Panel, StatusPill, UserIdentity, type DataTableColumn } from "@mairie360/lib-components/primitives";

import { administrationApi, type SecurityAlert } from '@/modules/administration/lib/administration-api';
import { ConnectionLogDrawer } from './components/ConnectionLogDrawer';
import { alertLevels, deviceAndAddress, eventDate } from './security-events';

const agentName = (alert: SecurityAlert) => `${alert.user.firstName} ${alert.user.lastName}`.trim();

/**
 * MAIR-1383 (« Sécurité » tab, A3 of MAIR-773): the uses of a stolen session over the last 30 days
 * (`GET /admin/security-alerts`), each with « Voir le journal » of the agent. The BFF gives no e-mail with an
 * alert: the agent is named alone.
 */
export function SecurityAlertsPanel() {
  const [alerts, setAlerts] = useState<SecurityAlert[] | null>(null);
  const [state, setState] = useState<"loading" | "default" | "error">("loading");
  const [journal, setJournal] = useState<{ id: number; name: string } | null>(null);
  const revision = useRef(0);

  const load = useCallback(async () => {
    const current = ++revision.current;
    setState("loading");
    try {
      const received = await administrationApi.listSecurityAlerts();
      if (current !== revision.current) return;
      setAlerts(received);
      setState("default");
    } catch {
      if (current === revision.current) setState("error");
    }
  }, []);
  useEffect(() => { void load(); return () => { revision.current += 1; }; }, [load]);

  const columns: DataTableColumn<SecurityAlert>[] = [
    { key: "date", header: "Date", cell: (alert) => eventDate(alert.createdAt) },
    { key: "agent", header: "Agent", kind: "content", cell: (alert) => <UserIdentity name={agentName(alert)} size="l" /> },
    {
      key: "level", header: "Niveau", kind: "content",
      cell: (alert) => <StatusPill label={alertLevels[alert.level].label} tone={alertLevels[alert.level].tone} dot size="s" />,
    },
    { key: "device", header: "Appareil et adresse IP", cell: (alert) => deviceAndAddress(alert.deviceInfo, alert.ipAddress) },
    {
      key: "actions", header: "Actions", kind: "actions",
      cell: (alert) => (
        <Button variant="outline" tone="neutral" size="s" icon={Clock} aria-label={`Voir le journal de ${agentName(alert)}`}
          onClick={() => setJournal({ id: alert.user.id, name: agentName(alert) })}>Voir le journal</Button>
      ),
    },
  ];
  const tableState = state === "loading" ? "loading" : state === "error" ? "error" : (alerts ?? []).length === 0 ? "empty" : "default";
  return (
    <Panel className="administration-panel" title="Alertes de sécurité récentes" flush
      description="Tentatives d’utilisation d’une session volée, sur les 30 derniers jours. Chaque alerte a aussi été envoyée par e-mail à l’agent et aux administrateurs.">
      <DataTable<SecurityAlert> label="Alertes de sécurité récentes" columns={columns} rows={alerts ?? []} rowKey={(alert) => String(alert.id)} state={tableState} skeletonRows={2}
        stateProps={tableState === "error"
          ? { title: "Alertes indisponibles", description: "Le service de sécurité ne répond pas. Réessayez dans un instant.", onRetry: () => void load() }
          : { title: "Aucune alerte ces 30 derniers jours.", description: "Les tentatives d’utilisation d’une session volée apparaîtront ici." }} />
      <ConnectionLogDrawer agent={journal} onClose={() => setJournal(null)} />
    </Panel>
  );
}
