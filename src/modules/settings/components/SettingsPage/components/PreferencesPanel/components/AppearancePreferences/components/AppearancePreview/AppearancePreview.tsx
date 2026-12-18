import { Eye } from 'lucide-react';
import { BodySmall, Panel, StatusPill, Text } from '@mairie360/lib-components/primitives';
import { useCssProperties } from '@mairie360/lib-components/react';

export interface AppearancePreviewProps {
  /** Text size being chosen, in px: the card follows the slider before the value is saved. */
  fontSize: number;
}

/**
 * « Aperçu en direct » (artifact): what a project card will look like. The font and the density apply to the whole
 * page as soon as they are chosen, this card included; only the size needs to be drawn here while the slider moves.
 * The card is an example: it has no control, so nothing in it can be mistaken for an action.
 */
export const AppearancePreview = ({ fontSize }: AppearancePreviewProps) => {
  // The lib texts take their size from these tokens: the card scales as the whole page will.
  const card = useCssProperties<HTMLDivElement>({ '--mairie-text-m': `${fontSize}px`, '--mairie-text-s': `${fontSize * 0.875}px` });
  return (
    <Panel icon={Eye} title="Aperçu en direct" description="Voici comment s’affichera une carte de projet." className="settings-appearance-preview" divider>
      <div className="settings-preview-frame">
        <div ref={card} className="settings-preview-card" data-preview-size={fontSize}>
          <StatusPill dot size="s" tone="success" label="En cours" className="self-start" />
          <Text as="p" size="m" weight="semibold">Rénovation de l’école Jules-Ferry</Text>
          <BodySmall as="p" tone="muted">Prochaine échéance : dépôt du permis le 4 décembre. 6 tâches sur 9 terminées.</BodySmall>
        </div>
      </div>
    </Panel>
  );
};
