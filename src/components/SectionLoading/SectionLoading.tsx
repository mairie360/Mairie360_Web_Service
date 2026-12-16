import { PageHeader, Skeleton } from "@mairie360/lib-components/primitives";

export type SectionLoadingLayout = "cards" | "rows" | "grid";

export interface SectionLoadingProps {
  /** Title of the section, the page's h1 while it loads. */
  title: string;
  /** What is loading, read by screen readers only (« Chargement des projets… »). */
  status: string;
  /** Name of the busy region; the status without its ellipsis by default. */
  label?: string;
  /** `cards`: panels of two rows; `rows`: one column of list rows; `grid`: a grid of tall cards. */
  layout?: SectionLoadingLayout;
  /** Number of skeleton blocks. */
  count?: number;
}

const GRIDS: Record<SectionLoadingLayout, string> = {
  cards: "grid gap-5 md:grid-cols-2",
  rows: "grid gap-3",
  grid: "grid gap-5 sm:grid-cols-2 lg:grid-cols-3",
};

/**
 * MAIR-1388: the loading state of every section while its server read is pending (the route's `loading.tsx`).
 * Inside the shared shell, so no `<main>` of its own (the shell's is the page's only one); the page title as the
 * artifacts show it, skeletons of the lib for the content, and the status line for screen readers only: the
 * artifacts show no loading text.
 */
export function SectionLoading({ title, status, label, layout = "rows", count = 3 }: SectionLoadingProps) {
  const blocks = Array.from({ length: count }, (_, index) => index);
  return (
    <section aria-busy="true" aria-label={label ?? status.replace(/…$/, "")} className="section-loading" data-section-loading={layout}>
      <PageHeader title={title} size="l" />
      <p role="status" className="sr-only">{status}</p>
      <div aria-hidden="true" className={`mt-6 ${GRIDS[layout]}`}>
        {blocks.map(index => layout === "cards"
          ? (
            <div key={index} className="rounded-[var(--mairie-radius-l)] bg-[var(--mairie-surface)] p-6 shadow-[var(--mairie-shadow)]">
              <Skeleton className="mb-5 !h-5 !w-2/3" />
              <Skeleton className="mb-4 !h-12" />
              <Skeleton className="!h-12" />
            </div>
          )
          : <Skeleton key={index} shape="block" size={layout === "grid" ? "l" : "s"} className={layout === "grid" ? "!h-64" : undefined} />)}
      </div>
    </section>
  );
}
