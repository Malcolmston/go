import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { ForkChanges, LocalFileEditor, useLocalFork } from '../../../app/git/LocalFork';

const { download } = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../../../src/components/GoPlayground', () => ({ downloadBlob: download }));
vi.mock('../../../src/components/GoEditor', () => ({
  GoEditor: ({ value, onEdit }: { value: string; onEdit: (text: string) => void }) =>
    <textarea aria-label="Edit source" value={value} onChange={e => onEdit(e.target.value)} />,
}));

const sha = 'a'.repeat(40);
afterEach(() => { localStorage.clear(); vi.clearAllMocks(); });

function fork() {
  const hook = renderHook((id: string) => useLocalFork(id), { initialProps: 'express' });
  act(() => { expect(hook.result.current.create(sha, 'feature/hello')).toBe(true); });
  return hook;
}

describe('Local Git fork', () => {
  it('pins changes per library, preserves the original and removes reverted edits', () => {
    const { result, rerender } = fork();
    act(() => { result.current.save('a.go', 'base', 'first'); });
    act(() => { result.current.save('a.go', 'first', 'second'); });
    rerender('chalk');
    expect(result.current.fork).toBeNull();
    rerender('express');
    expect(result.current.fork).toEqual({ base: sha, branch: 'feature/hello', files: {
      'a.go': { original: 'base', text: 'second' },
    } });
    act(() => { result.current.save('a.go', 'base', 'base'); });
    expect(result.current.fork?.files).toEqual({});
  });

  it('rejects unsafe names, oversized edits and accidental replacement', () => {
    const { result } = renderHook(() => useLocalFork('express'));
    act(() => { expect(result.current.create('HEAD', 'main')).toBe(false); });
    act(() => { expect(result.current.create(sha, '../head')).toBe(false); });
    act(() => { expect(result.current.create(sha, 'edit')).toBe(true); });
    act(() => { expect(result.current.create(sha, 'overwrite')).toBe(false); });
    for (const path of ['../a.go', 'src/\nb.go', '.git/config', '/tmp/file', '__proto__']) {
      act(() => { expect(result.current.save(path, 'a', 'b')).toBe(false); });
    }
    act(() => { expect(result.current.save('a.go', '', 'x'.repeat(262145))).toBe(false); });
    expect(result.current.fork?.files).toEqual({});
  });

  it('allows a deliberate replacement of a damaged local record', () => {
    localStorage.setItem('goported-fork-v1:express', '{broken');
    const { result } = renderHook(() => useLocalFork('express'));
    expect(result.current.fork).toBeNull();
    expect(result.current.error).toMatch(/invalid/i);
    act(() => { expect(result.current.create(sha, 'new')).toBe(true); });
    expect(result.current.error).toBe('');
    expect(result.current.fork?.branch).toBe('new');
  });

  it('reports storage failure without claiming a save', () => {
    const { result } = fork();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('quota'); });
    act(() => { expect(result.current.save('a.go', 'a', 'b')).toBe(false); });
    expect(result.current.error).toMatch(/storage/i);
    expect(result.current.fork?.files).toEqual({});
  });

  it('cancels an edit, saves a second draft and exposes a real proposal link', () => {
    function Example() {
      const workspace = useLocalFork('express');
      return <>
        <button onClick={() => workspace.create(sha, 'feature')}>Create</button>
        <LocalFileEditor path="a.go" original="package main" workspace={workspace} />
        <ForkChanges id="express" workspace={workspace} fileHref={p => '#' + p} onRemove={vi.fn()} />
      </>;
    }
    render(<Example />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Create');
    click('Edit');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'temporary' } });
    click('Cancel');
    expect(screen.getByLabelText('a.go')).toHaveTextContent('package main');
    click('Edit');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'package demo' } });
    click('Save');
    expect(screen.getByLabelText('a.go')).toHaveTextContent('package demo');
    expect(screen.getByRole('link', { name: 'a.go' })).toHaveAttribute('href', '#a.go');
    expect(screen.getByRole('link', { name: /Propose a change/ })).toHaveAttribute('href', 'https://api.goported.com/dashboard/new');
    click('Download file');
    expect(download).toHaveBeenCalledWith(expect.any(Blob), 'a.go');
  });

  it('exports one patch with exact newlines and asks before discarding', async () => {
    const { result } = fork();
    act(() => { result.current.save('src/a.go', 'before', 'after\n'); });
    act(() => { result.current.save('notes.md', '', 'hello'); });
    const onRemove = vi.fn();
    render(<ForkChanges id="express" workspace={result.current} fileHref={p => '#' + p} onRemove={onRemove} />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Download patch');
    const reader = new FileReader();
    const text = new Promise<string>(resolve => { reader.onload = () => resolve(String(reader.result)); });
    reader.readAsText(download.mock.calls[0][0]);
    expect(await text).toContain('--- a/src/a.go\n+++ b/src/a.go\n@@ -1,1 +1,1 @@\n-before\n\\ No newline at end of file\n+after\n');
    expect(await text).toContain('@@ -0,0 +1,1 @@\n+hello\n\\ No newline at end of file\n');
    click('Discard fork');
    expect(onRemove).not.toHaveBeenCalled();
    click('Keep fork');
    expect(result.current.fork).not.toBeNull();
    click('Discard fork');
    click('Confirm discard');
    expect(result.current.fork).toBeNull();
    expect(onRemove).toHaveBeenCalledOnce();
  });
});
