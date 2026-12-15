import { PageHeader, Skeleton, Text } from "@mairie360/lib-components/primitives";

export interface CatalogLoadingProps {
  subtitle?: string;
  /** « Catalogue » for an agent, « Catalogue de la commune » for an administrator. */
  catalogTitle?: string;
}

/** MAIR-1382 (artifact `.skel-tile`): the height and radius of a course tile. */
const TILE_STYLE = { height: 224, borderRadius: 12 } as const;

/**
 * MAIR-913 / MAIR-1382: the page header and the « Catalogue » title stay in place while the catalogue is read, over six
 * skeleton tiles laid out like the catalogue grid (artifact « Catalogue · chargement »).
 */
export const CatalogLoading = ({ subtitle, catalogTitle = 'Catalogue' }: CatalogLoadingProps) => (
  <div className="flex flex-col gap-6" data-catalog-loading>
    <PageHeader size="l" title="E-learning" subtitle={subtitle} />
    <section aria-labelledby="elearning-catalog-loading-title" className="flex flex-col gap-4">
      <Text as="h2" id="elearning-catalog-loading-title" size="xl" weight="semibold">{catalogTitle}</Text>
      <div role="status" aria-label="Chargement des formations…" className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <span className="sr-only">Chargement des formations…</span>
        {[0, 1, 2, 3, 4, 5].map(tile => <Skeleton key={tile} shape="block" size="l" style={TILE_STYLE} />)}
      </div>
    </section>
  </div>
);
