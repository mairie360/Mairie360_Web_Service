import { Button, Card, CreateButton, DataState } from '@mairie360/lib-components/primitives';

export interface CatalogEmptyStateProps {
  label: string;
  /** MAIR-1382: the second line of the artifact (« Les formations publiées par votre mairie apparaîtront ici. »). */
  description?: string;
  /** Shown when a filter is active, to clear them all. */
  onResetFilters?: () => void;
  /** MAIR-1382: an administrator in front of an empty catalogue creates its first course. */
  onCreate?: () => void;
}

/**
 * MAIR-1382 (artifact `.panel` + `dataState('empty', …)`): the empty catalogue, or a search that matches nothing, in a
 * white card with the illustration, its two lines and the action that gets out of it.
 */
export const CatalogEmptyState = ({ label, description, onResetFilters, onCreate }: CatalogEmptyStateProps) => (
  <Card className="p-[8px]" data-catalog-empty>
    <DataState state="empty" title={label} description={description ?? null}
      action={onResetFilters ? <Button variant="outline" tone="neutral" label="Réinitialiser les filtres" onClick={onResetFilters} />
        : onCreate ? <CreateButton label="Nouvelle formation" onClick={onCreate} /> : undefined} />
  </Card>
);
