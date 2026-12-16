import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const content = { id: '27', title: 'Vidéo', type: 'video' as const, required: true };
const chapter = { id: 'c1', title: 'Chapitre', duration: '10 min', description: '', contents: [content] };

import { ChapterContentEditor } from './ChapterContentEditor';

describe('ChapterContentEditor', () => {
  it('stores a link as href, a file as fileName, and toggles the required flag', async () => {
    const onChange = vi.fn(); const onRemove = vi.fn();
    const { rerender } = render(<ChapterContentEditor content={content} contentIndex={0} chapterIndex={0} removable={false} onChange={onChange} onRemove={onRemove} />);
    expect(screen.getByRole('button', { name: 'Supprimer la ressource 1 du chapitre 1' })).toBeDisabled();
    fireEvent.change(document.getElementById('content-resource-27')!, { target: { value: 'cours.pdf' } }); expect(onChange).toHaveBeenLastCalledWith({ fileName: 'cours.pdf', href: undefined });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ressource obligatoire pour terminer la formation' })); expect(onChange).toHaveBeenLastCalledWith({ required: false });
    rerender(<ChapterContentEditor content={{ ...content, type: 'link' }} contentIndex={1} chapterIndex={0} removable onChange={onChange} onRemove={onRemove} />);
    fireEvent.change(document.getElementById('content-resource-27')!, { target: { value: 'https://x.test' } }); expect(onChange).toHaveBeenLastCalledWith({ href: 'https://x.test', fileName: undefined });
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer la ressource 2 du chapitre 1' })); expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('MAIR-1322 a new PDF takes its file through the upload field, and a change of type forgets it', async () => {
    const onChange = vi.fn();
    const upload = vi.fn().mockResolvedValue({ uploadKey: 'formations/pdf/u/a.pdf', fileName: 'a.pdf' });
    const fresh = { id: 'content-new', title: 'Guide', type: 'pdf' as const, uploadKey: 'formations/pdf/old/b.pdf', fileName: 'b.pdf' };
    render(<ChapterContentEditor content={fresh} contentIndex={0} chapterIndex={0} removable onChange={onChange} onRemove={vi.fn()} uploadFile={upload} />);
    const input = document.getElementById('content-resource-content-new') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toContain('application/pdf');
    expect(screen.getByText('Fichier envoyé : b.pdf')).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] } });
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ uploadKey: 'formations/pdf/u/a.pdf', fileName: 'a.pdf' }));
    expect(screen.getByRole('combobox', { name: /Type/ })).toBeInTheDocument();
  });
});
