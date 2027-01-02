import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FileViewer from '../../../app/git/FileViewer';

const main = { name: 'refs/heads/main', kind: 'branch', shortName: 'main', hash: 'a'.repeat(40) };
const tag = { name: 'refs/tags/v1.0.0', kind: 'tag', shortName: 'v1.0.0', hash: 'b'.repeat(40) };
const props = { id: 'express', currentHash: main.hash, refName: main.name, refs: [main, tag],
  linkFor: (path: string) => '/git#repo-express?view=file&path=' + encodeURIComponent(path),
  permalink: '/git#repo-express?view=file&ref=' + main.hash + '&path=src%2Fexample.go' };

afterEach(() => { vi.unstubAllGlobals(); });

describe('Git file viewer', () => {
  it('compares the same file at another revision and shows line changes', async () => {
    const user = userEvent.setup();
    const load = vi.fn(async (_url: string) => Response.json({ text: 'package src\n// old\n' }));
    vi.stubGlobal('fetch', load);
    render(<FileViewer {...props} path="src/example.go" text={'package src\n// new\n'} />);
    expect(load).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const diff = await screen.findByLabelText('File differences', {}, { timeout: 3000 });
    expect(diff).toHaveTextContent('// old');
    expect(diff).toHaveTextContent('// new');
    expect(screen.getByText('1 added · 1 removed')).toBeVisible();
    const query = new URL(load.mock.calls[0][0], window.location.href).searchParams;
    expect(query.get('ref')).toBe(tag.name);
    expect(query.get('path')).toBe('src/example.go');
    expect(query.get('repo')).toBe('express');
  });

  it('does not treat missing or unchanged files as rewrites', async () => {
    const user = userEvent.setup();
    const load = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ text: 'abc' }));
    vi.stubGlobal('fetch', load);
    render(<FileViewer {...props} path="VERSION" text="abc" />);
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(await screen.findByText(/path is unavailable/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Source' }));
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(await screen.findByText('No differences in this file.')).toBeVisible();
  });

  it('previews the module pipeline and keeps its revision and unmodified YAML available', async () => {
    const user = userEvent.setup();
    const load = vi.fn();
    vi.stubGlobal('fetch', load);
    const text = [
      'api: goported/v1', 'name: Express release checks', 'triggers: [tag]', "go: '1.25.2'",
      'stages:', '  - id: validate', '    steps: [git.checkout, go.test]',
    ].join('\n');
    render(<FileViewer {...props} path=".goported/ci.yml" text={text} />);
    expect(screen.getByRole('link', { name: /View runs/ })).toHaveAttribute('href',
      '/git#repo-express?view=pipelines&ref=' + main.hash);
    expect(screen.getByLabelText('Go checks')).toHaveTextContent('go test -count=1 ./...');
    await user.click(screen.getByRole('button', { name: 'Plain' }));
    expect(screen.getByLabelText('Plain text').textContent).toBe(text);
    await user.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.getByLabelText('ci.yml')).toHaveTextContent('git.checkout, go.test');
    expect(load).not.toHaveBeenCalled();
  });

  it('opens saved parity reports as previews and preserves the exact source', async () => {
    const user = userEvent.setup();
    const text = JSON.stringify({ library: 'decimal', match: 1, cases: 2, mismatch: 0, deviations: 1,
      caseResults: [{ id: 'parse', status: 'match' }, { id: 'division-by-zero', status: 'deviation' }] });
    render(<FileViewer {...props} path="parity/parity.json" text={text} />);
    expect(screen.getByRole('heading', { name: 'decimal parity report' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Differences (1)' }));
    expect(screen.getByText('division-by-zero')).toBeVisible();
    expect(screen.queryByText('parse')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Plain' }));
    expect(screen.getByLabelText('Plain text').textContent).toBe(text);
    await user.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.getByLabelText('parity.json')).toHaveTextContent('division-by-zero');
  });
});
