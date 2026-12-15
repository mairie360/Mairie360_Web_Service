import { Button, Card, DataState } from '@mairie360/lib-components/primitives';

/** MAIR-1379 (artifact): the sentence of the empty list, the same whether a search, a filter or both hide every project. */
export const NO_MATCHING_PROJECT = 'Aucun projet ne correspond aux filtres sélectionnés.';

/**
 * No project matches the search or the filters; `onReset` offers « Réinitialiser les filtres » (MAIR-829, Figma F2).
 * MAIR-1379 (artifact): the state sits in a white card.
 */
export function ProjectsEmptyState({ onReset }: { onReset?: () => void } = {}) {
  return (
    <Card data-projects-empty="">
      <DataState
        state="empty"
        title="Aucun projet à afficher"
        description={NO_MATCHING_PROJECT}
        action={onReset ? <Button variant="outline" tone="neutral" label="Réinitialiser les filtres" onClick={onReset} /> : null}
      />
    </Card>
  );
}
