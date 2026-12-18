import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { parseFeatureFlags, type FeatureFlags } from '@/lib/feature-flags';
import { FeatureFlagsProvider } from '@/components/FeatureFlagsProvider';
import { Feature } from './Feature';

function Menu({ flags }: { flags: FeatureFlags }) {
  return (
    <FeatureFlagsProvider flags={flags}>
      <nav aria-label="Projet">
        <ul>
          <li><button type="button">Tâches</button></li>
          <Feature name="project-budget"><li><button type="button">Budget</button></li></Feature>
        </ul>
      </nav>
      <Feature name="project-budget"><button type="button">Saisir le budget</button></Feature>
      <Feature name="project-budget" fallback={<p>Le budget n’est pas encore disponible.</p>}><p>Budget voté</p></Feature>
    </FeatureFlagsProvider>
  );
}

describe('Feature (MAIR-1463)', () => {
  it('renders the button, the menu entry and the block of an enabled feature', () => {
    render(<Menu flags={parseFeatureFlags('project-budget')} />);
    expect(screen.getByRole('button', { name: 'Budget' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saisir le budget' })).toBeInTheDocument();
    expect(screen.getByText('Budget voté')).toBeInTheDocument();
    expect(screen.queryByText('Le budget n’est pas encore disponible.')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('leaves nothing of a disabled feature in the page: no hidden element, no empty list item', () => {
    const { container } = render(<Menu flags={parseFeatureFlags('calendar-sync')} />);
    expect(screen.queryByRole('button', { name: 'Budget' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Saisir le budget' })).toBeNull();
    expect(screen.queryByText('Budget voté')).toBeNull();
    expect(container.textContent).not.toContain('Budget');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    // The fallback replaces the block, when one is given.
    expect(screen.getByText('Le budget n’est pas encore disponible.')).toBeInTheDocument();
  });

  it('hides everything without configuration, and shows everything with `*`', () => {
    const { rerender } = render(<Menu flags={parseFeatureFlags(undefined)} />);
    expect(screen.queryByRole('button', { name: 'Budget' })).toBeNull();
    rerender(<Menu flags={parseFeatureFlags('*')} />);
    expect(screen.getByRole('button', { name: 'Budget' })).toBeInTheDocument();
  });
});
