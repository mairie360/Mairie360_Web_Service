'use client';

import { Button, StatusPill, icons } from "@mairie360/lib-components/primitives";
import type { MessageStreamState } from "@/modules/messages/lib/message-stream";

type MessagesReceptionDelayedProps = {
  state: MessageStreamState;
  /** Restarts the reception. */
  onRetry: () => void;
};

/**
 * MAIR-1161: nothing is shown while the reception works (« Réception automatique active » is gone); a notice above
 * the module only once the real-time connection is lost. The polite live region stays mounted, so the notice is
 * announced when it appears without taking the focus. On reconnection the controller reads the missed messages again
 * (stream cursor + refresh) and the notice goes away.
 * MAIR-1381 (artifact `receptionPill`): a discreet warning pill « Réception automatique retardée » followed by the
 * ghost link « Réessayer la réception », not a full-width banner.
 */
export function MessagesReceptionDelayed({ state, onRetry }: MessagesReceptionDelayedProps) {
  return (
    <div className="messages-reception-delayed shrink-0 empty:-mb-3" aria-live="polite">
      {state === "offline" && (
        <div className="flex flex-wrap items-center gap-[8px]" data-reception-delayed="">
          <StatusPill tone="warning" dot size="s" label="Réception automatique retardée" />
          <Button variant="ghost" tone="primary" size="s" icon={icons['refresh-cw']} label="Réessayer la réception" onClick={onRetry} />
        </div>
      )}
    </div>
  );
}
