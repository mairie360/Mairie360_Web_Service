'use client';

import { Card, Icon, RetryButton, Spinner, Text, icons } from "@mairie360/lib-components/primitives";

type MessagesBootstrapStateProps = {
  loading: boolean;
  onRetry: () => void;
};

/**
 * Loading / unavailable state of the messaging start (MAIR-847). MAIR-1381 (artifact `render`, screens « loading » and
 * « error »): one card filling the height of the section, its content centred: the loading indicator or the red
 * pictogram, the title, one sentence, and « Réessayer » once loading failed. The reason the BFF gave is
 * technical and in English: it is not shown.
 */
export function MessagesBootstrapState({ loading, onRetry }: MessagesBootstrapStateProps) {
  return (
    <Card
      aria-labelledby="messages-bootstrap-title"
      aria-busy={loading}
      className="messages-bootstrap-state flex min-h-0 flex-1 flex-col items-center justify-center gap-[10px] overflow-y-auto px-[16px] py-[24px] text-center"
    >
      {loading
        ? <Spinner size="l" />
        : <span aria-hidden="true" className="text-[var(--mairie-error-text)]"><Icon icon={icons['circle-alert']} size="xl" strokeWidth={1.1} className="!size-16 fill-[var(--mairie-error-surface)]" /></span>}
      <Text as="h1" size="m" weight="semibold" id="messages-bootstrap-title">
        {loading ? "Chargement de la messagerie" : "Messagerie indisponible"}
      </Text>
      <Text as="p" size="s" tone="muted" role={loading ? "status" : "alert"} className="max-w-[32ch]">
        {loading
          ? "Les conversations sont en cours de chargement."
          : "Les conversations n’ont pas pu être chargées. Réessayez dans un instant."}
      </Text>
      {!loading && <div className="mt-[2px]"><RetryButton onClick={onRetry} /></div>}
    </Card>
  );
}
