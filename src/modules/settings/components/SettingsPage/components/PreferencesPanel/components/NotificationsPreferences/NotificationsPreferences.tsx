"use client";
import { Bell, CalendarDays, FolderKanban, ListChecks, Mail, MessageSquare, RefreshCw, Smartphone, type LucideIcon } from "lucide-react";
import { Panel, SettingToggle, SettingToggleGroup } from '@mairie360/lib-components/primitives';
import type { SettingsNotifications } from '@mairie360/bff-mairie360-openapi/model';

type Module = 'messaging' | 'projects' | 'calendar' | 'dashboard';

type Field = keyof SettingsNotifications;
export interface NotificationsPreferencesProps {
  values: SettingsNotifications;
  disabled: boolean;
  save: (patch: Partial<SettingsNotifications>, receipt: string) => Promise<unknown>;
}

/** The switches of the mock-up, in its two groups (MAIR-902), with the artifact's texts (MAIR-1384). « Bureau » and SMS are not offered (C2). */
export const channels: ReadonlyArray<{ field: Field; label: string; description: string; icon: LucideIcon; module?: Module }> = [
  { field: 'email', label: 'Notifications par e-mail', description: 'Recevoir un résumé quotidien des activités.', icon: Mail },
  { field: 'push', label: 'Notifications push', description: 'Alertes en temps réel dans le navigateur.', icon: Smartphone },
];
export const types: ReadonlyArray<{ field: Field; label: string; description: string; icon: LucideIcon; module?: Module }> = [
  { field: 'messages', label: 'Nouveaux messages', description: 'Messagerie interne et e-mails.', icon: MessageSquare, module: 'messaging' },
  { field: 'projects', label: 'Tâches assignées', description: 'Projets et échéances.', icon: FolderKanban, module: 'projects' },
  { field: 'calendar', label: 'Événements du calendrier', description: 'Rappels de réunions.', icon: CalendarDays, module: 'calendar' },
  { field: 'system_updates', label: 'Mises à jour système', description: 'Maintenance et nouveautés.', icon: RefreshCw, module: 'dashboard' },
];

// `null` is the account default, on for every notification.
const shown = (value: boolean | null | undefined) => value ?? true;

/** Each switch saves at once with a toast; a refusal brings it back (lib SettingToggle) and the page shows « Enregistrement impossible. ». */
export const NotificationsPreferences = ({ values, disabled, save }: NotificationsPreferencesProps) => {
  const toggle = ({ field, label, description, icon, module }: (typeof channels)[number]) => (
    <SettingToggle key={field} id={`settings-notification-${field}`} label={label} description={description}
      icon={icon} iconTone={module ? 'module' : 'neutral'} iconColor={module} checked={shown(values[field])} disabled={disabled}
      onChange={async (checked) => { await save({ [field]: checked }, `${checked ? 'Option activée' : 'Option désactivée'} — ${label}`); }} onError={() => undefined} />
  );
  // MAIR-1384: a rule under each title and between the rows, as in the artifact.
  return <>
    <Panel icon={Bell} title="Canaux" description="Comment vous êtes prévenu. Les changements s’appliquent immédiatement." className="settings-notifications-channels" divider>
      <SettingToggleGroup aria-label="Canaux de notification">{channels.map(toggle)}</SettingToggleGroup>
    </Panel>
    <Panel icon={ListChecks} title="Types de notifications" description="De quoi vous êtes prévenu, module par module." className="settings-notifications-types" divider>
      <SettingToggleGroup aria-label="Types de notifications">{types.map(toggle)}</SettingToggleGroup>
    </Panel>
  </>;
};
