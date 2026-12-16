import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BubbleAttachments, attachmentIcon, formatAttachmentSize } from './BubbleAttachments';

describe('BubbleAttachments', () => {
  it('downloads through the BFF when a handler is given, else links or lists the file', async () => {
    const onDownload = vi.fn();
    const files = [{ id: 'a1', name: 'plan.pdf', url: 'blob:plan' }];
    const { rerender } = render(<BubbleAttachments attachments={files} outgoing={false} downloadPending={false} onDownload={onDownload} />);
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger plan.pdf' })); expect(onDownload).toHaveBeenCalledWith(files[0]);
    rerender(<BubbleAttachments attachments={files} outgoing={false} downloadPending onDownload={onDownload} />);
    expect(screen.getByRole('button', { name: 'Téléchargement de plan.pdf…' })).toBeDisabled();
    rerender(<BubbleAttachments attachments={files} outgoing downloadPending={false} />);
    expect(screen.getByRole('link', { name: 'Télécharger plan.pdf' })).toHaveAttribute('download', 'plan.pdf');
    rerender(<BubbleAttachments attachments={[{ id: 'a2', name: 'note.txt' }]} outgoing downloadPending={false} />);
    expect(screen.getByText('note.txt')).toBeVisible(); expect(screen.queryByRole('link')).toBeNull(); expect(screen.queryByRole('button')).toBeNull();
  });
  // MAIR-1253 (design-match, Figma F2): a file card with its size and a download icon instead of the word.
  it('MAIR-1253 shows the size of the file and a download icon', () => {
    render(<BubbleAttachments attachments={[{ id: 'a1', name: 'Dossier subvention.pdf', size: 2516582, url: '/files/a1' }]} outgoing={false} downloadPending={false} />);
    const card = screen.getByText('Dossier subvention.pdf').closest('[data-message-attachment]') as HTMLElement;
    expect(card).toHaveTextContent('2,4 Mo');
    expect(screen.getByRole('link', { name: 'Télécharger Dossier subvention.pdf' }).querySelectorAll('svg').length).toBe(1);
  });
  // MAIR-1381 (artifact `.att`): a white card of 340 px at most, the file icon in a tinted chip, the name cut with an
  // ellipsis in 550, the size muted, and a separate « Télécharger <fichier> » button.
  it('MAIR-1381 draws the artifact file card, the download being its own button', async () => {
    const onDownload = vi.fn();
    render(<BubbleAttachments attachments={[{ id: 'a1', name: 'Chiffrage travaux toiture.xlsx', size: 151552 }]} outgoing={false} downloadPending={false} onDownload={onDownload} />);
    const card = screen.getByText('Chiffrage travaux toiture.xlsx').closest('[data-message-attachment]') as HTMLElement;
    expect(card).toHaveClass('max-w-[340px]', 'rounded-[10px]', 'bg-[var(--mairie-surface)]');
    expect(card.tagName).toBe('DIV');
    expect(screen.getByText('Chiffrage travaux toiture.xlsx')).toHaveClass('truncate', 'font-[550]');
    expect(screen.getByText('148 Ko')).toHaveClass('text-[var(--mairie-muted)]');
    expect(card.querySelector('[aria-hidden="true"]')).toHaveClass('bg-[var(--mairie-info-surface)]');
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger Chiffrage travaux toiture.xlsx' }));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });
  it('MAIR-1381 picks the icon of the file from its extension', () => {
    expect(attachmentIcon('a.XLSX')).not.toBe(attachmentIcon('a.pdf'));
    expect(attachmentIcon('a.png')).not.toBe(attachmentIcon('a.pdf'));
    expect(attachmentIcon('a.zip')).not.toBe(attachmentIcon('a.pdf'));
    expect(attachmentIcon('a.docx')).toBe(attachmentIcon('a.pdf'));
  });
  it('MAIR-1253 formats file sizes in French units', () => {
    expect(formatAttachmentSize(undefined)).toBeUndefined();
    expect(formatAttachmentSize(-1)).toBeUndefined();
    expect(formatAttachmentSize(512)).toBe('512 o');
    expect(formatAttachmentSize(1536)).toBe('1,5 Ko');
    expect(formatAttachmentSize(2516582)).toBe('2,4 Mo');
  });
});
