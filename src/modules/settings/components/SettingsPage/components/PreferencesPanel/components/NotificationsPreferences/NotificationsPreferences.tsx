"use client";
import { useState } from 'react';
import { Bell, CalendarDays, FolderKanban, GraduationCap, ListChecks, Mail, MessageSquare, RefreshCw, Smartphone, type LucideIcon } from "lucide-react";
import { Panel, RadioGroup, SettingToggle, SettingToggleGroup } from '@mairie360/lib-components/primitives';
import type { SettingsNotifications, SettingsNotificationsEmailFrequency } from '@mairie360/bff-mairie360-openapi/model';

type Module = 'messaging' | 'projects' | 'calendar' | 'dashboard' | 'training';

type Field = Exclude<keyof SettingsNotifications, 'email_frequency'>;
type Frequency = NonNullable<SettingsNotificationsEmailFrequency>;
export interface NotificationsPreferencesProps {
  values: SettingsNotifications;
  disabled: boolean;
  save: (patch: Partial<SettingsNotifications>, receipt: string) => Promise<unknown>;
}

/** The switches of the mock-up, in its two groups (MAIR-902), with the artifact's texts (MAIR-1384). « Bureau » and SMS are not offered (C2). */
export const channels: ReadonlyArray<{ field: Field; label: string; description: string; icon: LucideIcon; module?: Module }> = [
  { field: 'email', label: 'Notifications par e-mail', description: 'Recevoir vos notifications par e-mail, une à une ou en récapitulatif.', icon: Mail },
  { field: 'push', label: 'Notifications push', description: 'Alertes en temps réel dans le navigateur.', icon: Smartphone },
];
export const types: ReadonlyArray<{ field: Field; label: string; description: string; icon: LucideIcon; module?: Module }> = [
  { field: 'messages', label: 'Nouveaux messages', description: 'Messagerie interne et e-mails.', icon: MessageSquare, module: 'messaging' },
  { field: 'projects', label: 'Tâches assignées', description: 'Projets et échéances.', icon: FolderKanban, module: 'projects' },
  { field: 'calendar', label: 'Événements du calendrier', description: 'Rappels de réunions.', icon: CalendarDays, module: 'calendar' },
  { field: 'training', label: 'Formations obligatoires', description: 'Rappels des formations à suivre.', icon: GraduationCap, module: 'training' },
  { field: 'system_updates', label: 'Mises à jour système', description: 'Maintenance et nouveautés.', icon: RefreshCw, module: 'dashboard' },
];

/** How the notifications are e-mailed (MAIR-1399): one e-mail each, or a digest of those still unread. */
export const frequencies: ReadonlyArray<{ value: Frequency; label: string }> = [
  { value: 'immediate', label: 'À chaque notification' },
  { value: 'hourly', label: 'Récapitulatif toutes les heures' },
  { value: 'daily', label: 'Récapitulatif quotidien' },
];

// `null` is the account default, on for every notification.
const shown = (value: boolean | null | undefined) => value ?? true;

/** Each switch saves at once with a toast; a refusal brings it back (lib SettingToggle) and the page shows « Enregistrement impossible. ». */
export const NotificationsPreferences = ({ values, disabled, save }: NotificationsPreferencesProps) => {
  const [frequencySaving, setFrequencySaving] = useState(false);
  const toggle = ({ field, label, description, icon, module }: (typeof channels)[number]) => (
    <SettingToggle key={field} id={`settings-notification-${field}`} label={label} description={description}
      icon={icon} iconTone={module ? 'module' : 'neutral'} iconColor={module} checked={shown(values[field])} disabled={disabled || frequencySaving}
      onChange={async (checked) => { await save({ [field]: checked }, `${checked ? 'Option activée' : 'Option désactivée'} — ${label}`); }} onError={() => undefined} />
  );
  // MAIR-1384: a rule under each title and between the rows, as in the artifact.
  return <>
    <Panel icon={Bell} title="Canaux" description="Comment vous êtes prévenu. Les changements s’appliquent immédiatement." className="settings-notifications-channels" divider>
      <SettingToggleGroup aria-label="Canaux de notification">{channels.map(toggle)}</SettingToggleGroup>
      <RadioGroup className="mt-4" label="Fréquence des e-mails" name="settings-notification-email-frequency"
        hint="Un récapitulatif ne reprend que les notifications encore non lues." options={frequencies}
        value={values.email_frequency ?? 'immediate'} disabled={disabled || frequencySaving || !shown(values.email)}
        onChange={(value) => {
          const label = frequencies.find((frequency) => frequency.value === value)?.label ?? value;
          // One save at a time: a second choice made during the round trip would be refused by the page.
          setFrequencySaving(true);
          void save({ email_frequency: value }, `Fréquence des e-mails — ${label}`).catch(() => undefined).finally(() => setFrequencySaving(false));
        }} />
    </Panel>
    <Panel icon={ListChecks} title="Types de notifications" description="De quoi vous êtes prévenu, module par module." className="settings-notifications-types" divider>
      <SettingToggleGroup aria-label="Types de notifications">{types.map(toggle)}</SettingToggleGroup>
    </Panel>
  </>;
};
