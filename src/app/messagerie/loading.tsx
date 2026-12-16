import { Card, Spinner, Text } from "@mairie360/lib-components/primitives";

/**
 * Loading boundary of the route. MAIR-1381 (artifact « loading »): the card of the messaging fills the section, its
 * content centred: the loading indicator, « Chargement de la messagerie » and one sentence, like the client state
 * that follows it (`MessagesBootstrapState`).
 */
export default function LoadingMessages() {
  return (
    // The stylesheet of the section is not loaded yet: the boundary fills the main area with its own utilities.
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <section aria-busy="true" aria-label="Chargement de la messagerie" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Card className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[10px] px-[16px] py-[24px] text-center">
          <Spinner size="l" />
          <Text as="h1" size="m" weight="semibold">Chargement de la messagerie</Text>
          <Text as="p" size="s" tone="muted" role="status" aria-live="polite" className="max-w-[32ch]">
            Les conversations sont en cours de chargement.
          </Text>
        </Card>
      </section>
    </div>
  );
}
