import { Alert, Card, DataState, PageHeader, RetryButton, Text } from "@mairie360/lib-components/primitives";

export interface CatalogReadErrorProps {
  /** With a catalogue on screen the last confirmed data stay displayed under the alert. */
  hasCatalog: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** The page subtitle, kept above the error when nothing could be read (MAIR-1382). */
  subtitle?: string;
  /** « Catalogue » for an agent, « Catalogue de la commune » for an administrator. */
  catalogTitle?: string;
}

const ALERT_TITLE = 'Le service de formation est momentanément indisponible.';

/**
 * MAIR-913: the catalogue read failed. Warning alert, then the retry (DataState) when nothing can be shown.
 * MAIR-1382 (artifact « Catalogue indisponible »): with nothing to show, the page header and « Catalogue » stay, the
 * alert and the error card sit under them; the message of the service stays the alert's second line.
 */
export const CatalogReadError = ({ hasCatalog, loading, error, onRetry, subtitle, catalogTitle = 'Catalogue' }: CatalogReadErrorProps) => {
  if (!error) return null;
  if (hasCatalog) {
    return (
      <div data-elearning-read-error className="flex flex-col gap-4">
        <Alert role="alert" tone="warning" title={ALERT_TITLE} description={`${error} Les dernières données confirmées restent affichées.`} />
        <div><RetryButton size="s" loading={loading} onClick={onRetry} /></div>
      </div>
    );
  }
  return (
    <div data-elearning-read-error className="flex flex-col gap-6">
      <PageHeader size="l" title="E-learning" subtitle={subtitle} />
      <section aria-labelledby="elearning-catalog-error-title" className="flex flex-col gap-4">
        <Text as="h2" id="elearning-catalog-error-title" size="xl" weight="semibold">{catalogTitle}</Text>
        <Alert role="alert" tone="warning" title={ALERT_TITLE} description={error} />
        <Card className="p-[8px]">
          <DataState
            state="error"
            title="Les formations n’ont pas pu être chargées."
            description="Le catalogue ne répond pas. Vos progressions sont conservées."
            action={<RetryButton loading={loading} onClick={onRetry} />}
          />
        </Card>
      </section>
    </div>
  );
};
