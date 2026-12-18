import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { parseFeatureFlags } from '@/lib/feature-flags';
import { FeatureFlagsProvider, useFeature, useFeatureFlags } from './FeatureFlagsProvider';

function Probe({ name }: { name: string }) {
  return <p>{name}: {useFeature(name) ? 'on' : 'off'} ({useFeatureFlags().all ? 'all' : 'listed'})</p>;
}

describe('FeatureFlagsProvider (MAIR-1463)', () => {
  it('disables every feature outside a provider, like an instance without FEATURE_FLAGS', () => {
    render(<Probe name="project-budget" />);
    expect(screen.getByText('project-budget: off (listed)')).toBeInTheDocument();
  });

  it('enables the listed features only', () => {
    render(
      <FeatureFlagsProvider flags={parseFeatureFlags('project-budget')}>
        <Probe name="project-budget" />
        <Probe name="calendar-sync" />
      </FeatureFlagsProvider>,
    );
    expect(screen.getByText('project-budget: on (listed)')).toBeInTheDocument();
    expect(screen.getByText('calendar-sync: off (listed)')).toBeInTheDocument();
  });

  it('enables every valid feature with `*`', () => {
    render(
      <FeatureFlagsProvider flags={parseFeatureFlags('*')}>
        <Probe name="calendar-sync" />
      </FeatureFlagsProvider>,
    );
    expect(screen.getByText('calendar-sync: on (all)')).toBeInTheDocument();
  });
});
