"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Caption, DataState, Drawer, Help, StatusPill } from "@mairie360/lib-components/primitives";

import { administrationApi, type ConnectionLog } from '@/modules/administration/lib/administration-api';
import { connectionAction, deviceAndAddress, eventDate } from '../../security-events';

/**
 * MAIR-1383 (A3 of MAIR-773): « Voir le journal » of an alert, the latest lines of the sign-in journal of the agent
 * (`GET /admin/users/{userId}/connection-logs`) in a right drawer: the event, its date, the device and the address.
 */
export function ConnectionLogDrawer({ agent, onClose }: { agent: { id: number; name: string } | null; onClose: () => void }) {
  const [lines, setLines] = useState<ConnectionLog[] | null>(null);
  const [state, setState] = useState<"loading" | "default" | "error">("loading");
  const revision = useRef(0);
  const agentId = agent?.id ?? null;

  const load = useCallback(async (userId: number) => {
    const current = ++revision.current;
    setState("loading");
    try {
      const received = await administrationApi.listConnectionLogs(userId);
      if (current !== revision.current) return;
      setLines(received);
      setState("default");
    } catch {
      if (current === revision.current) setState("error");
    }
  }, []);
  useEffect(() => {
    if (agentId === null) return;
    setLines(null);
    void load(agentId);
    return () => { revision.current += 1; };
  }, [agentId, load]);

  return (
    <Drawer open={agent !== null} title={agent ? `Journal des connexions — ${agent.name}` : "Journal des connexions"} size="m" onClose={onClose} closeLabel="Fermer le journal">
      <div className="space-y-4">
        <Help>Connexions, déconnexions, changements de réseau et tentatives refusées des 30 derniers jours.</Help>
        {state === "loading" ? <DataState state="loading" size="s" title="Chargement du journal…" />
          : state === "error" ? <DataState state="error" size="s" title="Journal indisponible" description="Le service de sécurité ne répond pas. Réessayez dans un instant." onRetry={() => { if (agentId !== null) void load(agentId); }} />
          : !lines?.length ? <DataState state="empty" size="s" title="Aucune connexion enregistrée." description={null} />
          : (
            <ul aria-label="Journal des connexions" className="divide-y divide-[var(--mairie-border)] rounded-[var(--mairie-radius-l)] border border-[var(--mairie-border)]">
              {lines.map((line, index) => {
                const action = connectionAction(line.action);
                return (
                  <li key={`${line.occurredAt ?? ""}-${line.action}-${index}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <span className="flex flex-col gap-1">
                      <Caption>{eventDate(line.occurredAt)}</Caption>
                      <StatusPill label={action.label} tone={action.tone} size="xs" />
                    </span>
                    <Caption className="text-right">{deviceAndAddress(line.deviceInfo, line.ipAddress)}</Caption>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </Drawer>
  );
}
