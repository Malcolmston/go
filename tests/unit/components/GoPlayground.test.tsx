import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { ExampleProject } from '../../../src/components/ExampleProject';
import { GoPlayground } from '../../../src/components/GoPlayground';
import { AceCode } from '../../../src/components/AceCode';

const source = 'package main\nfunc main() {}';
const example = {
  library: 'migrate',
  path: 'examples/migrate/main.go',
  code: source,
  readme: 'Project instructions',
  goMod: 'module example',
  goSum: 'checksum',
  files: [
    { name: 'helper.go', content: 'package main' },
    { name: 'main_test.go', content: 'package main' },
    { name: 'migrations/test.sql', content: 'SELECT 1' },
  ],
};
const success = { stdout: 'ok\n', stderr: '', exitCode: 0, timedOut: false, durationMs: 34 };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const button = (name: string) => screen.getByRole('button', { name });

async function editor(name = 'main.go') {
  const input = await screen.findByLabelText(label => label.startsWith('Edit ' + name));
  const ace = await import('ace-builds');
  return ace.edit(input.closest<HTMLElement>('.ace_editor')!);
}

afterEach(() => vi.unstubAllGlobals());

describe('Go playground', () => {
  it('jumps to a function in editable Ace without a native select', async () => {
    const user = userEvent.setup();
    const { container } = render(<ExampleProject example={{ ...example, code: source + '\nfunc helper() {}' }} />);
    const main = await editor();
    const jump = screen.getByRole('combobox', { name: 'Jump to function' });
    expect(container.querySelector('select')).toBeNull();
    await user.click(jump);
    await user.click(screen.getByRole('option', { name: /helper/ }));
    expect(main.getCursorPosition().row).toBe(2);
    expect(jump).toHaveAttribute('aria-expanded', 'false');
  });

  it('scrolls to the chosen function in read-only Go samples', async () => {
    const user = userEvent.setup();
    const code = source + '\n'.repeat(40) + 'func helper() {}';
    const { container } = render(<AceCode numbered label="Go sample" language="golang" text={code} />);
    const pre = container.querySelector('pre')!;
    Object.defineProperty(pre.querySelectorAll('.lib-line')[41], 'offsetTop', { value: 625 });
    await user.click(screen.getByRole('combobox', { name: 'Jump to function' }));
    await user.keyboard('{End}{Enter}');
    expect(pre.scrollTop).toBe(615);
    expect(container.querySelector('select')).toBeNull();
  });

  it('retains edits when switching files, runs only editable files and resets the project', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn().mockResolvedValue(reply(success));
    vi.stubGlobal('fetch', fetch);
    render(<ExampleProject example={example} />);
    const main = await editor();
    const edited = source + '\n// custom';
    act(() => { main.setValue(edited); });
    await user.click(button('migrations/test.sql'));
    const sql = await editor('migrations/test.sql');
    act(() => { sql.setValue('SELECT 2'); });
    await user.click(button('main_test.go'));
    expect(screen.getByText(/Read only/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Edit main_test/)).not.toBeInTheDocument();
    await user.click(button('main.go'));
    expect((await editor()).getValue()).toBe(edited);
    expect(fetch).not.toHaveBeenCalled();

    await user.click(button('Run'));
    expect(await screen.findByLabelText('Standard output')).toHaveTextContent('ok');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/playground');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ library: 'migrate', files: {
      'main.go': edited, 'helper.go': 'package main', 'migrations/test.sql': 'SELECT 2',
    } });

    await user.click(button('Reset'));
    expect((await editor()).getValue()).toBe(source);
    expect(screen.queryByLabelText('Standard output')).not.toBeInTheDocument();
    await user.click(button('migrations/test.sql'));
    expect((await editor('migrations/test.sql')).getValue()).toBe('SELECT 1');
  });

  it('copies edited code and patches it into the full downloadable project', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const archive = zipSync({
      'migrate/main.go': strToU8(source),
      'migrate/README.md': strToU8('Complete README'),
      'migrate/migrations/test.sql': strToU8('SELECT 1'),
    });
    const fetch = vi.fn().mockResolvedValue(new Response(Uint8Array.from(archive)));
    vi.stubGlobal('fetch', fetch);
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(blob: Blob) { blobs.push(blob); return 'blob:download'; }
      static revokeObjectURL() {}
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const read = (blob: Blob) => new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = reject;
      reader.readAsArrayBuffer(blob);
    });

    render(<ExampleProject example={example} />);
    const main = await editor();
    act(() => { main.setValue('updated source'); });
    const copy = document.querySelector<HTMLButtonElement>('.gp-box .copy')!;
    await user.click(copy);
    expect(write).toHaveBeenCalledWith('updated source');
    await user.click(button('Download'));
    expect(strFromU8(await read(blobs[0]))).toBe('updated source');

    await user.click(button('migrations/test.sql'));
    const sql = await editor('migrations/test.sql');
    act(() => { sql.setValue('SELECT 5'); });
    await user.click(button('Download project'));
    await waitFor(() => expect(blobs).toHaveLength(2));
    const files = unzipSync(await read(blobs[1]));
    expect(strFromU8(files['migrate/main.go'])).toBe('updated source');
    expect(strFromU8(files['migrate/migrations/test.sql'])).toBe('SELECT 5');
    expect(strFromU8(files['migrate/README.md'])).toBe('Complete README');
    expect(fetch).toHaveBeenCalledWith('/example-projects/migrate.zip');
  });

  it('submits the edited quick start on Ctrl+Enter and shows compiler diagnostics as text', async () => {
    const fetch = vi.fn().mockResolvedValue(reply({ ...success, stdout: '', stderr: '<b>invalid</b>', exitCode: 1 }));
    vi.stubGlobal('fetch', fetch);
    render(<GoPlayground variant="quick" library="express" source={source} />);
    const main = await editor();
    act(() => { main.setValue('broken'); });
    fireEvent.keyDown(main.textInput.getElement(), { key: 'Enter', ctrlKey: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Exit code 1');
    expect(screen.getByLabelText('Standard error')).toHaveTextContent('<b>invalid</b>');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      library: 'express', variant: 'quick', files: { 'main.go': 'broken' },
    });
  });

  it('stops a pending run, ignores late results and cancels on unmount', async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    const fetch = vi.fn().mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetch);
    const { unmount } = render(<GoPlayground variant="quick" library="express" source={source} />);
    await user.click(button('Run'));
    await user.click(button('Stop'));
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => finish(reply(success)));
    expect(screen.getByText('Stopped')).toBeInTheDocument();
    expect(screen.queryByLabelText('Standard output')).not.toBeInTheDocument();
    await user.click(button('Run'));
    unmount();
    expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  });

  it('keeps edits available after a rejected request and a timeout', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn().mockResolvedValueOnce(reply({ error: 'Runner unavailable' }, 503))
      .mockResolvedValueOnce(reply({ ...success, exitCode: 124, timedOut: true }));
    vi.stubGlobal('fetch', fetch);
    render(<GoPlayground variant="quick" library="express" source={source} />);
    const main = await editor();
    act(() => { main.setValue('modified'); });
    await user.click(button('Run'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Runner unavailable');
    await user.click(button('Run'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Run timed out'));
    expect(main.getValue()).toBe('modified');
    expect(button('Run')).toBeEnabled();
  });
});
