import { MetricCard } from '@mairie360/lib-components/primitives';
import { CalendarClock, TrendingUp, TriangleAlert, Wallet } from 'lucide-react';

import { budgetMetric } from '@/modules/projects/lib/projectBudget';
import type { Project, ProjectTask } from '@/modules/projects/types/project';
import { dueMetric, overdueTasksMetric, progressMetric } from './project-metrics';

/**
 * MAIR-846 (C4, Figma F5 5.2): Avancement, Échéance, Budget engagé, Tâches en retard. The budget engaged on the
 * voted one comes from the contract since MAIR-1085; a project without budget says so. MAIR-1379 (artifact): labels in
 * sentence case, the progress bar under « Avancement » and the artifact icons.
 */
export const ProjectMetrics = ({ project, tasks }: { project: Project; tasks: ProjectTask[] }) => {
  const progress = progressMetric(project);
  const due = dueMetric(project);
  const overdue = overdueTasksMetric(tasks);
  const budget = budgetMetric(project);
  return (
    <section aria-label="Indicateurs du projet" className="grid grid-cols-2 gap-5 xl:grid-cols-4">
      <MetricCard label="Avancement" labelCase="normal" value={progress.value} icon={TrendingUp} trend="none" trendLabel={progress.detail} progress={project.progress} />
      <MetricCard label="Échéance" labelCase="normal" value={due.value} icon={CalendarClock} trend="none" trendLabel={due.detail} />
      <MetricCard label="Budget engagé" labelCase="normal" value={budget.value} icon={Wallet} trend={budget.over ? 'down' : 'none'} trendLabel={budget.detail} />
      <MetricCard label="Tâches en retard" labelCase="normal" value={overdue.value} icon={TriangleAlert} trend="none" trendLabel={overdue.detail} />
    </section>
  );
};
