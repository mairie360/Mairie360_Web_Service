import { PageHeader, Skeleton } from '@mairie360/lib-components/primitives';

/** Loading boundary of « Mes tâches » (its own: the one of `/projets` draws the project board). */
export default function LoadingMyTasks() {
  return (
    <section className="w-full space-y-6 p-6" aria-busy="true">
      <PageHeader title="Mes tâches" />
      <p role="status" className="sr-only">Chargement de vos tâches…</p>
      <Skeleton className="min-h-32" />
    </section>
  );
}
