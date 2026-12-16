"use client";
import { BellRing, Clock, Globe, Settings } from "lucide-react";
import { useState } from 'react';
import { FormActions, Panel, SelectField, SettingToggle, SettingToggleGroup } from '@mairie360/lib-components/primitives';
import type { SettingsGeneral } from '@mairie360/bff-mairie360-openapi/model';
import { choices, listValue, timezoneLabel } from '../../preferences';

export interface GeneralPreferencesProps {
  values: SettingsGeneral;
  disabled: boolean;
  save: (patch: Partial<SettingsGeneral>, receipt: string) => Promise<unknown>;
}

const FIELDS = ['language', 'timezone', 'date_format'] as const;
type Field = (typeof FIELDS)[number];
type Draft = Record<Field, string>;
const LABELS: Record<Field, string> = { language: 'Langue', timezone: 'Fuseau horaire', date_format: 'Format de date' };

const confirmed = (values: SettingsGeneral): Draft =>
  Object.fromEntries(FIELDS.map(field => [field, listValue(field, values[field])])) as Draft;

/**
 * « Général » of the V2 mock-up (MAIR-921; MAIR-1384, artifact): « Langue et région » is a form (Annuler / Enregistrer,
 * the count of changed fields), language and time zone side by side; « Préférences » saves at once: the home page,
 * the automatic save of drafts and the automatic opening of notifications (served by the BFF, not in the artifact).
 */
export const GeneralPreferences = ({ values, disabled, save }: GeneralPreferencesProps) => {
  const baseline = confirmed(values);
  const [draft, setDraft] = useState<Partial<Draft>>({});
  const [busy, setBusy] = useState(false);
  // The home page chosen while it is being saved; the confirmed one comes back when the save is refused.
  const [homePage, setHomePage] = useState<string | null>(null);
  const shown = { ...baseline, ...draft };
  const changed = FIELDS.filter(field => shown[field] !== baseline[field]);
  const status = changed.length === 0 ? 'Aucune modification à enregistrer.'
    : changed.length === 1 ? '1 champ modifié.' : `${changed.length} champs modifiés.`;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || disabled || changed.length === 0) return;
    setBusy(true);
    try {
      await save(Object.fromEntries(changed.map(field => [field, shown[field]])), 'Langue et région enregistrées');
      setDraft({});
    } catch { /* the page shows the refusal; the draft stays for another attempt */ }
    finally { setBusy(false); }
  };
  const select = (field: Field, options: ReadonlyArray<{ value: string; label: string }> = choices[field]) => (
    <SelectField key={field} id={`settings-${field.replace('_', '-')}`} label={LABELS[field]} options={options}
      placeholder={null} disabled={disabled || busy} value={shown[field]}
      onChange={(value) => setDraft(current => ({ ...current, [field]: value }))} />
  );
  const saveHomePage = (value: string) => {
    if (homePage !== null) return;
    setHomePage(value);
    void save({ home_page: value }, 'Page d’accueil enregistrée').catch(() => undefined).finally(() => setHomePage(null));
  };
  return <>
    <Panel icon={Globe} title="Langue et région" description="Langue de l’interface, heure et format des dates." className="settings-general" divider>
      <form method="post" noValidate onSubmit={submit} aria-label="Langue et région" className="settings-general-form">
        <div className="settings-field-grid">
          {select('language')}
          {select('timezone', choices.timezone.map(({ value }) => ({ value, label: timezoneLabel(value) })))}
        </div>
        {select('date_format')}
        <FormActions sticky status={status} dirty={changed.length > 0} busy={busy} saveDisabled={disabled || changed.length === 0}
          saveLabel="Enregistrer" cancelLabel="Annuler" onCancel={() => setDraft({})} />
      </form>
    </Panel>
    <Panel icon={Settings} title="Préférences" description="Ce qui s’ouvre et s’enregistre pour vous." className="settings-general-preferences" divider>
      <div className="settings-general-preferences-body">
        <SelectField id="settings-home-page" label="Page d’accueil" options={choices.home_page} placeholder={null} hint="Page affichée après la connexion."
          disabled={disabled} value={homePage ?? listValue('home_page', values.home_page)} onChange={saveHomePage} />
        <SettingToggleGroup aria-label="Préférences enregistrées immédiatement">
          <SettingToggle id="settings-autosave" icon={Clock} label="Sauvegarde automatique"
            description="Enregistrer les brouillons toutes les 30 secondes." checked={values.autosave ?? true}
            disabled={disabled} onChange={async (checked) => { await save({ autosave: checked }, `${checked ? 'Option activée' : 'Option désactivée'} — Sauvegarde automatique`); }}
            onError={() => undefined} />
          <SettingToggle id="settings-auto-open-notifications" icon={BellRing} label="Ouvrir automatiquement les notifications"
            description="Le centre de notifications s’ouvre quand une nouvelle notification arrive." checked={values.auto_open_notifications ?? false}
            disabled={disabled} onChange={async (checked) => { await save({ auto_open_notifications: checked }, `${checked ? 'Option activée' : 'Option désactivée'} — Ouverture automatique des notifications`); }}
            onError={() => undefined} />
        </SettingToggleGroup>
      </div>
    </Panel>
  </>;
};
