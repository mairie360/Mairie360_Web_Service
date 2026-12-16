import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { ContentFileField } from './ContentFileField';

const pdf = (size = 12, name = 'Guide RGPD.pdf', type = 'application/pdf') => {
  const file = new File(['x'.repeat(Math.min(size, 64))], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const choose = (file: File) => fireEvent.change(document.getElementById('content-resource-r1')!, { target: { files: [file] } });

describe('ContentFileField (MAIR-1322)', () => {
  it('sends the chosen PDF at once and hands its key and stored name to the form', async () => {
    let finish: (value: { uploadKey: string; fileName: string }) => void = () => {};
    const upload = vi.fn(() => new Promise<{ uploadKey: string; fileName: string }>((resolve) => { finish = resolve; }));
    const onUploaded = vi.fn();
    const { rerender } = render(<ContentFileField id="content-resource-r1" type="pdf" uploaded={false} onUploaded={onUploaded} upload={upload} />);
    expect(screen.getByText('PDF · 50 Mo max')).toBeInTheDocument();
    const file = pdf();
    choose(file);
    // The former key is dropped while the new file is sent: the course cannot be saved meanwhile.
    expect(onUploaded).toHaveBeenNthCalledWith(1, { uploadKey: undefined, fileName: undefined });
    expect(await screen.findByText('Envoi du fichier en cours…')).toBeInTheDocument();
    finish({ uploadKey: 'formations/pdf/u/Guide_RGPD.pdf', fileName: 'Guide_RGPD.pdf' });
    await waitFor(() => expect(onUploaded).toHaveBeenLastCalledWith({ uploadKey: 'formations/pdf/u/Guide_RGPD.pdf', fileName: 'Guide_RGPD.pdf' }));
    expect(upload).toHaveBeenCalledWith('pdf', file, expect.any(AbortSignal));
    rerender(<ContentFileField id="content-resource-r1" type="pdf" uploaded fileName="Guide_RGPD.pdf" onUploaded={onUploaded} upload={upload} />);
    expect(screen.getByText('Fichier envoyé : Guide_RGPD.pdf')).toBeInTheDocument();
  });

  it('refuses a file of the wrong type or above the limit without sending it', async () => {
    const upload = vi.fn();
    const onUploaded = vi.fn();
    render(<ContentFileField id="content-resource-r1" type="video" uploaded={false} onUploaded={onUploaded} upload={upload} />);
    choose(pdf());
    expect(await screen.findByText('Choisissez une vidéo au format MP4.')).toBeInTheDocument();
    choose(pdf(500 * 1024 * 1024 + 1, 'cours.mp4', 'video/mp4'));
    expect(await screen.findByText('La vidéo dépasse 500 Mo.')).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
    expect(onUploaded).toHaveBeenCalledWith({ uploadKey: undefined, fileName: undefined });
  });

  it('shows the French failure of the upload, then the form error once nothing is pending', async () => {
    const upload = vi.fn().mockRejectedValue(new Error('L’envoi du fichier a échoué. Réessayez.'));
    const onUploaded = vi.fn();
    const { rerender } = render(<ContentFileField id="content-resource-r1" type="pdf" uploaded={false} onUploaded={onUploaded} upload={upload} />);
    choose(pdf());
    expect(await screen.findByText('L’envoi du fichier a échoué. Réessayez.')).toBeInTheDocument();
    expect(onUploaded).toHaveBeenCalledTimes(1);
    rerender(<ContentFileField id="content-resource-r1" type="pdf" uploaded={false} error="Choisissez le fichier." onUploaded={onUploaded} upload={upload} />);
    expect(screen.getByText('L’envoi du fichier a échoué. Réessayez.')).toBeInTheDocument();
  });
});
