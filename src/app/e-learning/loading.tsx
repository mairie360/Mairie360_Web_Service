import { CatalogLoading } from '@/modules/elearning/components/ElearningModule/components/CatalogLoading';

/**
 * MAIR-1382: the route's first paint is the section's own loading state (artifact « Catalogue · chargement »): the page
 * header, « Catalogue » and six skeleton tiles, in the same centred column as the catalogue, so that nothing moves when
 * the catalogue arrives.
 */
export default function LoadingElearning() {
  return <div aria-busy="true" className="mx-auto flex min-w-0 w-full max-w-[1240px] flex-col gap-6 p-6">
    <CatalogLoading subtitle="Développez vos compétences à votre rythme." />
  </div>;
}
