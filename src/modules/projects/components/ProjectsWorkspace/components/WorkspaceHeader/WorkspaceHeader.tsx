import { Settings } from 'lucide-react';
import { Button, CreateButton, PageHeader } from '@mairie360/lib-components/primitives';

export interface WorkspaceHeaderProps {
  title: string;
  subtitle: string;
  onCreate?: () => void;
  /** Without it (the first paint, before the page is read), both actions are drawn disabled. */
  onSettings?: () => void;
}

/**
 * The lib PageHeader (MAIR-828): title, subtitle, then « Paramètres » and « Nouveau projet » (when allowed), as in the
 * artifact. MAIR-1379: no rule under it, the page gap (24 px) separates it from the filters. The loading state shows
 * the same header with « Paramètres » disabled and no « Nouveau projet »: the creation right is not known yet, and an
 * agent without it must never see the button.
 */
export const WorkspaceHeader = ({ title, subtitle, onCreate, onSettings }: WorkspaceHeaderProps) => (
  <section>
    <PageHeader
      title={title}
      subtitle={subtitle}
      actions={(
        <>
          <Button label="Paramètres" variant="outline" tone="neutral" icon={Settings} disabled={!onSettings} onClick={onSettings} />
          {onCreate && <CreateButton label="Nouveau projet" onClick={onCreate} />}
        </>
      )}
    />
  </section>
);
