import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CreateProjectFooter, submitLabel } from './CreateProjectFooter';

describe('CreateProjectFooter', () => {
  it('labels the submit for each state and closes', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<CreateProjectFooter editing={false} pending={false} creationConfirmed={false} submitBlocked={false} onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Créer le projet' }).disabled).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<CreateProjectFooter editing={false} pending={false} creationConfirmed submitBlocked onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Création vérifiée' }).disabled).toBe(true);
    expect([submitLabel({ editing: true, pending: false, creationConfirmed: false }), submitLabel({ editing: true, pending: true, creationConfirmed: false })])
      .toEqual(['Enregistrer', 'Enregistrement en cours…']);
  });

  it('MAIR-1136: moves through the creation steps', async () => {
    const onBack = vi.fn();
    const onSkipToRecap = vi.fn();
    const props = { editing: false, pending: false, creationConfirmed: false, submitBlocked: false, onClose: vi.fn(), stepCount: 4, onBack, onSkipToRecap };
    const { rerender } = render(<CreateProjectFooter step={0} {...props} />);
    expect(screen.getByRole('button', { name: 'Suivant' }).type).toBe('submit');
    expect(screen.queryByRole('button', { name: 'Précédent' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Passer au récapitulatif' })).toBeNull();
    rerender(<CreateProjectFooter step={1} canSkipToRecap {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Précédent' }));
    await userEvent.click(screen.getByRole('button', { name: 'Passer au récapitulatif' }));
    expect([onBack.mock.calls.length, onSkipToRecap.mock.calls.length]).toEqual([1, 1]);
    rerender(<CreateProjectFooter step={3} canSkipToRecap {...props} />);
    expect(screen.getByRole('button', { name: 'Créer le projet' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Passer au récapitulatif' })).toBeNull();
  });

  it('MAIR-1136: counts the changes and offers the deletion while editing', async () => {
    const onDelete = vi.fn();
    const props = { editing: true, pending: false, creationConfirmed: false, submitBlocked: false, onClose: vi.fn(), onDelete };
    const { rerender } = render(<CreateProjectFooter changeCount={0} {...props} />);
    expect(screen.getByRole('button', { name: 'Enregistrer (0)' }).disabled).toBe(true);
    rerender(<CreateProjectFooter changeCount={2} {...props} />);
    expect(screen.getByRole('button', { name: 'Enregistrer (2)' }).disabled).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1379: a white footer, « Annuler » on the left while creating, the « Suivant » arrow after its label', () => {
    const props = { editing: false, pending: false, creationConfirmed: false, submitBlocked: false, onClose: vi.fn(), stepCount: 4 };
    const { container } = render(<CreateProjectFooter step={1} canSkipToRecap {...props} />);
    const footer = container.querySelector('[data-project-form-footer]');
    expect(footer.className).toContain('bg-[var(--mairie-surface)]');
    expect(footer.className).not.toContain('surface-raised');
    const [left, right] = footer.children;
    expect(left.textContent).toBe('Annuler');
    expect([...right.querySelectorAll('button')].map((button) => button.textContent.trim())).toEqual(['Précédent', 'Passer au récapitulatif', 'Suivant']);
    const next = screen.getByRole('button', { name: 'Suivant' });
    expect(next.lastElementChild?.tagName.toLowerCase()).toBe('svg');
  });

  it('MAIR-1379: keeps « Supprimer » on the left and « Annuler » beside « Enregistrer » while editing', () => {
    const { container } = render(<CreateProjectFooter editing pending={false} creationConfirmed={false} submitBlocked={false} onClose={vi.fn()} changeCount={1} onDelete={vi.fn()} />);
    const [left, right] = container.querySelector('[data-project-form-footer]').children;
    expect(left.textContent).toContain('Supprimer');
    expect([...right.querySelectorAll('button')].map((button) => button.textContent.trim())).toEqual(['Annuler', 'Enregistrer (1)']);
  });
});
