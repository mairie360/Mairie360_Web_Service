import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { defaultMessagingConversations } from '@tests/component/messaging/messaging-fixtures';
const [marie, pierre] = defaultMessagingConversations;

import { GroupMemberPicker } from './GroupMemberPicker';

describe('GroupMemberPicker', () => {
  it('filters contacts without accents, toggles one and says when none match', async () => {
    const onToggle = vi.fn(); const onSearchChange = vi.fn();
    const props = { label: 'Membres', members: [marie, pierre], selectedValues: ['pierre-martin'], disabled: false, onToggle, onSearchChange };
    const { rerender } = render(<GroupMemberPicker {...props} search="" />);
    expect(screen.getByRole('group', { name: 'Membres' })).toBeVisible(); expect(screen.getByRole('checkbox', { name: 'Pierre Martin - Urbanisme' })).toBeChecked();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Marie Dubois - Finances' })); expect(onToggle).toHaveBeenCalledWith('marie-dubois');
    rerender(<GroupMemberPicker {...props} search="FINANCÉS" />); expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    rerender(<GroupMemberPicker {...props} search="Inconnu" />); expect(screen.getByText('Aucun contact trouvé.')).toBeVisible();
  });

  it('MAIR-870 shows « Aucun contact trouvé. » as a muted lib Text', () => {
    render(<GroupMemberPicker label="Membres" members={[marie]} selectedValues={[]} disabled={false} onToggle={() => {}} onSearchChange={() => {}} search="Inconnu" />);
    const node = screen.getByText('Aucun contact trouvé.');
    expect(node.tagName).toBe('P');
    expect(node.getAttribute('data-m360-component')).toContain('Text');
    // Lib 2.17.5 draws the muted tone as a class (no style attribute, MAIR-1307): it must come once, from the tone.
    expect(node.className).not.toMatch(/border-dashed/);
    expect(node.className.match(/text-\[var\(--mairie-muted\)\]/g)).toHaveLength(1);
  });
});
