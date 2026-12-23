import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TaskRow } from './TaskRow';
import { defaultDashboardTasks } from '@tests/component/dashboard-fixtures';

describe('TaskRow', () => {
  it('shows the title, deadline and priority pill and delegates selection', async () => {
    const user = userEvent.setup(); const onSelect = vi.fn();
    render(<TaskRow task={defaultDashboardTasks[0]} onSelect={onSelect} />);
    const row = screen.getByRole('button', { name: /Validation budget formation/ });
    expect(row).toHaveAttribute('data-task-priority', 'high'); expect(screen.getByText('Haute')).toHaveAttribute('data-priority', 'high');
    expect(screen.getByText("Échéance : Aujourd'hui")).toBeInTheDocument();
    await user.click(row); expect(onSelect).toHaveBeenCalledWith(defaultDashboardTasks[0]);
  });

  it('MAIR-1255 shows the priority pill with its leading dot and the relative deadline, as the artifact', () => {
    render(<TaskRow task={{ id: 'p:t', title: 'Répondre à la préfecture', dueLabel: 'Demain', priority: 'medium' }} />);
    const pill = screen.getByText('Moyenne');
    expect(pill).toHaveAttribute('data-priority', 'medium');
    expect(pill.querySelector(':scope > span[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Échéance : Demain')).toBeInTheDocument();
  });

  it('MAIR-1513 says whose a task is, in the name of the row too, and nothing on the agent’s own', () => {
    const { rerender } = render(<TaskRow onSelect={() => undefined} task={{ id: 'p:t', title: 'Commander les plants', dueLabel: 'Demain', priority: 'low', assigneeLabel: 'Assignée à Marie Dupont' }} />);
    expect(screen.getByRole('button', { name: /Commander les plants.*Échéance : Demain.*Assignée à Marie Dupont.*Basse/ })).toBeInTheDocument();
    rerender(<TaskRow task={{ id: 'p:t', title: 'Commander les plants', dueLabel: 'Demain', priority: 'low' }} />);
    expect(screen.queryByText(/ssignée/)).not.toBeInTheDocument();
  });

  it('MAIR-1378 centres the priority pill on the row, right of the title and its one-text deadline', () => {
    render(<TaskRow task={{ id: 'p:t', title: 'Valider le budget 2027', dueLabel: 'Aujourd’hui', priority: 'high' }} />);
    const row = screen.getByRole('button');
    const [text, pill] = Array.from(row.children) as HTMLElement[];
    expect(text).toHaveClass('dashboard-row-text');
    expect(pill).toHaveTextContent('Haute');
    const deadline = text.querySelector('.dashboard-row-meta') as HTMLElement;
    // One text node after the icon: « Échéance : Aujourd’hui ».
    const texts = Array.from(deadline.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent);
    expect(texts).toEqual(['Échéance : Aujourd’hui']);
  });
});
