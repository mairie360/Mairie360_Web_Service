import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { SessionMetrics } from './SessionMetrics';

describe('SessionMetrics', () => {
  it('shows the four indicators, « — » for what could not be read and no invented location', () => {
    render(<SessionMetrics active={3} others={2} history={null} />);
    expect(screen.getByText('Connexions actives').closest('[data-m360-component~="MetricCard"]').textContent).toContain('3');
    expect(screen.getByText('Autres appareils connectés').closest('[data-m360-component~="MetricCard"]').textContent).toContain('2');
    expect(screen.getByText('Historique des sessions').closest('[data-m360-component~="MetricCard"]').textContent).toContain('—');
    expect(screen.getByText('Localisation de cet appareil').closest('[data-m360-component~="MetricCard"]').textContent).toContain('Non disponible');
  });

  // MAIR-1258: the warning colour of the chip is set through the CSSOM once mounted (MAIR-1307: never a style
  // attribute in the server HTML), so it is read here, on the mounted chip.
  it('paints the « Autres appareils connectés » chip in the warning colour only while other devices are connected', () => {
    const chipOf = () => screen.getByText('Autres appareils connectés').closest('[data-m360-component~="MetricCard"]').querySelector('[data-m360-component~="IconChip"]');
    const { rerender } = render(<SessionMetrics active={3} others={2} history={1} />);
    expect(chipOf().style.background).toBe('var(--mairie-warning-text)');
    expect(chipOf().getAttribute('data-tone')).toBe('module');
    rerender(<SessionMetrics active={1} others={0} history={1} />);
    expect(chipOf().style.background).toBe('');
    expect(chipOf().getAttribute('data-tone')).toBe('neutral');
  });
});
