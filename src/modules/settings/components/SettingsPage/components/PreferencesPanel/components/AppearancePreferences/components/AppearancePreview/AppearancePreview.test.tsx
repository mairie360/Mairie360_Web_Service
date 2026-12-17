import { describe, expect, it } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { AppearancePreview } from './AppearancePreview';

describe('MAIR-1479 AppearancePreview', () => {
  it('draws the example card at the size being chosen, without any control', () => {
    const { container, rerender } = render(<AppearancePreview fontSize={16} />);
    expect(screen.getByRole('heading', { name: 'Aperçu en direct' })).toBeInTheDocument();
    const card = container.querySelector<HTMLElement>('.settings-preview-card')!;
    expect(card.style.getPropertyValue('--mairie-text-m')).toBe('16px');
    rerender(<AppearancePreview fontSize={22} />);
    expect(card.style.getPropertyValue('--mairie-text-m')).toBe('22px');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
