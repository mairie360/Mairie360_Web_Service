"use client";
import { Sun } from "lucide-react";
import { useRef, useState } from 'react';
import { Panel, SelectField, Slider } from '@mairie360/lib-components/primitives';
import type { SettingsAppearance } from '@mairie360/bff-mairie360-openapi/model';
import { AppearancePreview } from './components/AppearancePreview';
import { choices, defaults, FONT_SIZE, listValue } from '../../preferences';

export interface AppearancePreferencesProps {
  values: SettingsAppearance;
  disabled: boolean;
  save: (patch: Partial<SettingsAppearance>, receipt: string) => Promise<unknown>;
}

/** The marks under the size slider (artifact), read with it through its description. */
export const FONT_SIZE_SCALE = ['Petit', 'Normal', 'Grand'] as const;

/**
 * « Affichage » of the Apparence tab (MAIR-912; MAIR-1384, artifact): text size, font and density save at once, with a
 * toast. The theme is not offered: the page is always light (MAIR-851). A refused value goes back to the confirmed one.
 * « Aperçu en direct » follows the slider before its value is saved.
 */
export const AppearancePreferences = ({ values, disabled, save }: AppearancePreferencesProps) => {
  const confirmedSize = values.font_size ?? defaults.font_size;
  // The slider moves freely; the size is only sent once the agent lets go of it (pointer, keyboard or focus out).
  const [size, setSize] = useState<number | null>(null);
  // A stored size may be out of the slider's range: the slider and the preview show the same one.
  const shownSize = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size ?? confirmedSize));
  // The value being sent, so a focus out right after the release does not send it twice.
  const sending = useRef<number | null>(null);
  const commitSize = () => {
    if (size === null || size === sending.current) return;
    if (size === confirmedSize) { setSize(null); return; }
    sending.current = size;
    void save({ font_size: size }, `Taille de police : ${size} px`).catch(() => undefined)
      .finally(() => { sending.current = null; setSize(null); });
  };
  const keep = (promise: Promise<unknown>) => { void promise.catch(() => undefined); };
  return <div className="settings-appearance-grid">
  <Panel icon={Sun} title="Affichage" description="Les réglages s’appliquent à tous les modules." className="settings-appearance" divider>
    <div className="settings-appearance-fields">
      <Slider id="settings-font-size" label="Taille de police" min={FONT_SIZE.min} max={FONT_SIZE.max} step={1} disabled={disabled}
        value={shownSize} format={(value) => `${value} px`}
        hint={<span className="settings-font-scale">{FONT_SIZE_SCALE.map(mark => <span key={mark}>{mark}</span>)}</span>}
        onChange={setSize} onPointerUp={commitSize} onKeyUp={commitSize} onBlur={commitSize} />
      <div className="settings-field-grid">
        <SelectField id="settings-font-family" label="Police" options={choices.font_family} placeholder={null} disabled={disabled}
          value={listValue('font_family', values.font_family)}
          onChange={(value) => keep(save({ font_family: value }, 'Police enregistrée'))} />
        <SelectField id="settings-density" label="Densité" options={choices.density} placeholder={null} disabled={disabled}
          value={listValue('density', values.density)}
          onChange={(value) => keep(save({ density: value }, 'Densité enregistrée'))} />
      </div>
    </div>
  </Panel>
  <AppearancePreview fontSize={shownSize} />
  </div>;
};
