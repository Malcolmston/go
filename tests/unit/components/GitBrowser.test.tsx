import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GitBrowser from '../../../app/git/GitBrowser';

const main = { name: 'refs/heads/main', kind: 'branch', shortName: 'main', hash: 'a'.repeat(40) };
const release = { name: 'refs/tags/v0.6.0', kind: 'tag', shortName: 'v0.6.0', hash: 'b'.repeat(40) };
const commit = { hash: 'c'.repeat(40), message: 'Update the Express example', author: 'Taylor', date: '2026-12-31' };
const contents = 'module goported.com/express\n\n// <em>source text</em>\ngo 1.23';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function start(hash = '', unavailable = false) {
  const requests: URLSearchParams[] = [];
  const fetcher = vi.fn(async (input: string) => {
    const url = new URL(input, window.location.href);
    const params = url.searchParams;
    if (url.pathname !== '/api/git' || params.get('repo') !== 'express') return new Response(null, { status: 404 });
    requests.push(params);
    if (unavailable && requests.length === 1) return new Response(null, { status: 503 });
    const ref = params.get('ref') || 'HEAD';
    const base = { ref: ref === 'HEAD' ? main.name : ref, refs: [main, release], hasMore: false };
    switch (params.get('view')) {
      case 'commits': return Response.json({ ...base, commits: [commit] });
      case 'refs': return Response.json(base);
      case 'file': return Response.json({ ...base, text: contents, size: contents.length });
      default: return Response.json({ ...base, entries: [
        { name: 'src', type: 'tree' }, { name: 'go.mod', type: 'file', size: contents.length },
      ] });
    }
  });
  vi.stubGlobal('fetch', fetcher);
  window.history.replaceState(null, '', '/git' + hash);
  render(<GitBrowser />);
  return { requests, fetcher };
}

describe('Git browser', () => {
  it('filters the local index before opening a repository and links to the matching module and docs', async () => {
    const user = userEvent.setup();
    const { fetcher } = start();
    expect(screen.getByRole('heading', { name: 'Git' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Original ecosystem' }));
    await user.click(screen.getByRole('option', { name: 'Python' }));
    expect(screen.queryByRole('link', { name: 'Browse Express' })).toBeNull();
    await user.click(screen.getByRole('combobox', { name: 'Original ecosystem' }));
    await user.click(screen.getByRole('option', { name: 'Node.js' }));
    await user.type(screen.getByRole('searchbox', { name: 'Find a repository' }), 'express');
    expect(screen.queryByRole('link', { name: 'Browse chalk' })).toBeNull();
    const link = screen.getByRole('link', { name: 'Browse Express' });
    expect(link).toHaveAttribute('href', '/git#repo-express');
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(link);
    expect(await screen.findByRole('heading', { name: 'Express' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go Repository' })).toHaveAttribute('href', '/repository#module-express');
    expect(screen.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/lib/express');
    await user.click(screen.getByRole('link', { name: /All repositories/ }));
    expect(await screen.findByRole('heading', { name: 'Git' })).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  it('opens a file as selectable source, preserves its URL and follows history back to the tree', async () => {
    const user = userEvent.setup();
    const { requests } = start('#repo-express');
    await user.click(await screen.findByRole('link', { name: 'go.mod' }));
    const source = await screen.findByLabelText('go.mod');
    expect(source).toHaveTextContent('module goported.com/express');
    expect(source).toHaveTextContent('<em>source text</em>');
    expect(source.querySelector('em')).toBeNull();
    expect(window.location.hash).toMatch(/^#repo-express\?/);
    const params = new URLSearchParams(window.location.hash.split('?')[1]);
    expect(params.get('path')).toBe('go.mod');
    expect(params.get('view')).toBe('file');
    expect(requests.at(-1)?.get('path')).toBe('go.mod');
    window.history.replaceState(null, '', '/git#repo-express');
    fireEvent.popState(window);
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeInTheDocument();
    expect(screen.queryByLabelText('go.mod')).toBeNull();
  });

  it('loads a direct file link, then handles a history change to commits and a snapshot', async () => {
    const { requests } = start('#repo-express?view=file&path=go.mod');
    expect(await screen.findByLabelText('go.mod')).toHaveTextContent('go 1.23');
    expect(requests[0].get('view')).toBe('file');
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Commits' }));
    expect(await screen.findByText(commit.message)).toBeInTheDocument();
    expect(requests.at(-1)?.get('view')).toBe('commits');
    await user.click(screen.getByRole('link', { name: /Update the Express example/ }));
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeInTheDocument();
    expect(requests.at(-1)?.get('ref')).toBe(commit.hash);
  });

  it('changes tags through the refs view and keeps the ref in file links', async () => {
    const user = userEvent.setup();
    const { requests } = start('#repo-express');
    await user.click(await screen.findByRole('link', { name: 'Branches & tags' }));
    await user.click(await screen.findByRole('link', { name: /v0\.6\.0 Tag/ }));
    const file = await screen.findByRole('link', { name: 'go.mod' });
    expect(requests.at(-1)?.get('ref')).toBe(release.name);
    expect(file.getAttribute('href')).toContain('ref=' + encodeURIComponent(release.name));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Branch or tag' })).toHaveTextContent('v0.6.0'));
  });

  it('offers a retry and recovers without losing the selected repository', async () => {
    const user = userEvent.setup();
    const { requests } = start('#repo-express', true);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeInTheDocument();
    expect(requests.map(params => params.get('repo'))).toEqual(['express', 'express']);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
