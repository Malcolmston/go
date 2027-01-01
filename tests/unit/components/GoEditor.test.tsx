import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { gitLanguage } from '../../../app/git/language';
import { GoEditor } from '../../../src/components/GoEditor';

describe('Git fork editor', () => {
  it.each([
    ['ci.yml', 'jobs:', 'jobs', 'meta.tag'],
    ['go.mod', 'module goported.com/express', 'module', 'keyword'],
    ['go.work', 'use ./lib', 'use', 'keyword'],
    ['go.sum', 'example.org/lib v1.2.3 h1:xyz=', 'h1:xyz=', 'string'],
    ['page.tsx', 'const page = <div />;', 'const', 'storage.type'],
    ['config.json', '{"enabled":true}', '"enabled"', 'variable'],
    ['Makefile', 'test:\n\tgo test ./...', 'test:', 'entity.name.function.makefile'],
    ['notes.txt', 'module sample', 'module sample', 'text'],
  ])('colors and edits %s using the viewer mode without a worker', async (name, value, token, type) => {
    const onEdit = vi.fn();
    render(<GoEditor name={name} value={value} language={gitLanguage(name)}
      compact={false} onEdit={onEdit} download={null} />);
    const input = await screen.findByLabelText(label => label.startsWith('Edit ' + name));
    const ace = await import('ace-builds');
    const editor = ace.edit(input.closest<HTMLElement>('.ace_editor')!);
    expect(editor.session.getUseWorker()).toBe(false);
    expect(editor.session.getTokens(0)).toContainEqual(expect.objectContaining({ value: token, type }));
    expect(editor.getValue()).toBe(value);
    if (name === 'Makefile') expect(editor.session.getUseSoftTabs()).toBe(false);

    const changed = value + '\n';
    act(() => { editor.setValue(changed, -1); });
    expect(onEdit).toHaveBeenLastCalledWith(changed);
  });
});
