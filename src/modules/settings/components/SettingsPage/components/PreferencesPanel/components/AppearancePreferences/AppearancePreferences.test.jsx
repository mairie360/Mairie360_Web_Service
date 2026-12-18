import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AppearancePreferences } from './AppearancePreferences';

const values = { theme: null, font_family: 'Marianne', font_size: null, density: null };

describe('AppearancePreferences', () => {
  it('reads an unknown font and `null` values as the defaults and offers no theme (the page stays light)', () => {
    render(<AppearancePreferences values={values} disabled={false} save={vi.fn()} />);
    expect(screen.getByLabelText('Police').value).toBe('system');
    expect(screen.getByRole('slider', { name: /Taille de police/ }).value).toBe('16');
    expect(screen.getByLabelText('Densité').value).toBe('normal');
    expect(screen.queryByText('Thème')).toBeNull();
  });

  it('saves the font and the density at once, and the text size once the slider is released', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<AppearancePreferences values={values} disabled={false} save={save} />);
    await user.selectOptions(screen.getByLabelText('Police'), 'atkinson');
    expect(save).toHaveBeenCalledWith({ font_family: 'atkinson' }, 'Police enregistrée');
    await user.selectOptions(screen.getByLabelText('Densité'), 'compact');
    expect(save).toHaveBeenCalledWith({ density: 'compact' }, 'Densité enregistrée');
    const slider = screen.getByRole('slider', { name: /Taille de police/ });
    fireEvent.change(slider, { target: { value: '20' } });
    expect(save).toHaveBeenCalledTimes(2);
    fireEvent.pointerUp(slider);
    expect(save).toHaveBeenLastCalledWith({ font_size: 20 }, 'Taille de police : 20 px');
    fireEvent.blur(slider);
    expect(save).toHaveBeenCalledTimes(3);
  });

  it('MAIR-1384: is the artifact « Affichage » card, the size slider described by its « Petit / Normal / Grand » marks', () => {
    render(<AppearancePreferences values={values} disabled={false} save={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Affichage' })).toBeTruthy();
    expect(screen.getByText('Les réglages s’appliquent à tous les modules.')).toBeTruthy();
    const slider = screen.getByRole('slider', { name: /Taille de police/ });
    const scale = document.getElementById(slider.getAttribute('aria-describedby'));
    expect([...scale.querySelectorAll('.settings-font-scale > span')].map(mark => mark.textContent)).toEqual(['Petit', 'Normal', 'Grand']);
    expect([...screen.getByLabelText('Densité').options].map(option => option.textContent)).toEqual(['Compacte', 'Normale', 'Confortable']);
  });

  it('MAIR-1128: offers Lora at the end of the list and saves it at once', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue(undefined);
    render(<AppearancePreferences values={values} disabled={false} save={save} />);
    const options = [...screen.getByLabelText('Police').options].map((option) => option.textContent);
    expect(options).toEqual(['Police système', 'Geist', 'Atkinson Hyperlegible', 'Lora']);
    await user.selectOptions(screen.getByLabelText('Police'), 'lora');
    expect(save).toHaveBeenCalledWith({ font_family: 'lora' }, 'Police enregistrée');
  });

  it('keeps a refused value out of the page (the confirmed one comes back)', async () => {
    const save = vi.fn().mockRejectedValue(new Error('refused'));
    render(<AppearancePreferences values={{ ...values, font_size: 18 }} disabled={false} save={save} />);
    const slider = screen.getByRole('slider', { name: /Taille de police/ });
    fireEvent.change(slider, { target: { value: '22' } });
    fireEvent.keyUp(slider);
    expect(await screen.findByDisplayValue('18')).toBeTruthy();
  });

  it('MAIR-1479 previews the size the slider shows when the stored one is out of its range', () => {
    const { container } = render(<AppearancePreferences values={{ ...values, font_size: 100 }} disabled={false} save={vi.fn()} />);
    expect(screen.getByRole('slider', { name: /Taille de police/ }).value).toBe('24');
    expect(container.innerHTML).toContain('--mairie-text-m: 24px');
    expect(container.innerHTML).not.toContain('100px');
  });
});
