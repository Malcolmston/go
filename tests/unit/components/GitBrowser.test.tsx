import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GitBrowser from '../../../app/git/GitBrowser';

const main = { name: 'refs/heads/main', kind: 'branch', shortName: 'main', hash: '5885d9ea2c2341e80560f50a9969b590ce838846' };
const release = { name: 'refs/tags/v0.6.0', kind: 'tag', shortName: 'v0.6.0', hash: 'b'.repeat(40) };
const commit = { hash: 'c'.repeat(40), message: 'Update the Express example', author: 'Taylor', date: '2026-12-31' };
const contents = 'module goported.com/express\n\n// <em>source text</em>\ngo 1.23';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem('goported:git-stars:v1');
  window.history.replaceState(null, '', '/');
});

function start(hash = '', unavailable = false, ciSha = '') {
  const requests: URLSearchParams[] = [];
  const activities: URLSearchParams[] = [];
  const fetcher = vi.fn(async (input: string) => {
    const url = new URL(input, window.location.href);
    const params = url.searchParams;
    if (url.href === 'https://git.goported.com/review/api/express/summary') {
      return unavailable ? new Response(null, { status: 503 }) :
        Response.json({ issues: 3, pulls: 1, stacks: 0 });
    }
    if (url.pathname !== '/api/git' || params.get('repo') !== 'express') return new Response(null, { status: 404 });
    const ref = params.get('ref') || 'HEAD';
    const selected = ref === 'HEAD' ? main.name : ref;
    const refs = [main, release];
    const hash = refs.find(entry => entry.name === selected)?.hash ?? selected;
    const base = { ref: selected, hash, refs, hasMore: false };
    if (params.get('view') === 'activity') {
      activities.push(params);
      const run = ciSha ? { sha: ciSha, version: 'v0.6.0', label: 'Verified', dry: true } : undefined;
      return Response.json({ ...base, run,
        runs: run ? [{ ...run, updated: Date.UTC(2026, 5, 3) }] : [],
        activity: {
        sampleSize: 4, uniqueAuthors: 2,
        authors: [{ name: 'Taylor', count: 3 }, { name: 'Morgan', count: 1 }],
        dates: [{ date: '2026-12-30', count: 1 }, { date: '2026-12-31', count: 3 }],
        latest: { ...commit, hash },
        ciPath: selected === release.name ? '.goported/ci.yml' : null,
      } });
    }
    requests.push(params);
    if (unavailable && requests.length === 1) return new Response(null, { status: 503 });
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
  const { unmount } = render(<GitBrowser />);
  return { requests, activities, fetcher, unmount };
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

  it('filters a folder and opens the README in the selected revision', async () => {
    const user = userEvent.setup();
    const { requests } = start('#repo-express?ref=refs%2Ftags%2Fv0.6.0');
    const filter = await screen.findByRole('searchbox', { name: 'Find in folder' });
    await user.type(filter, 'MOD');
    expect(screen.getByRole('link', { name: 'go.mod' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'src' })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'README' }));
    expect(await screen.findByLabelText('Markdown preview', {}, { timeout: 4000 })).toBeVisible();
    expect(requests.at(-1)?.get('ref')).toBe(release.name);
    expect(requests.at(-1)?.get('path')).toBe('README.md');
    await user.click(screen.getByRole('button', { name: 'Plain' }));
    expect(screen.getByLabelText('Plain text').textContent).toBe(contents);
    await user.click(screen.getByRole('button', { name: 'Source' }));
    expect(screen.getByLabelText('README.md')).toHaveTextContent('go 1.23');
    expect(screen.getByRole('link', { name: 'Releases' })).toHaveAttribute('href', expect.stringContaining('view=releases'));
    await user.click(screen.getByRole('link', { name: 'CI/CD' }));
    const config = await screen.findByRole('link', { name: 'View configuration' });
    expect(config).toHaveAttribute('href', '/git#repo-express?view=file&path=.goported%2Fci.yml&ref=' + release.hash);
    await waitFor(() => expect(requests.at(-1)?.get('path')).toBe('.goported/ci.yml'));
    expect(requests.at(-1)?.get('ref')).toBe(release.hash);
  });

  it('restores stars after remounting and filters them without loading any repository', async () => {
    const user = userEvent.setup();
    const first = start();
    const star = screen.getByRole('button', { name: 'Star Express' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    await user.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(first.fetcher).not.toHaveBeenCalled();
    first.unmount();

    const { fetcher } = start();
    await user.click(screen.getByRole('button', { name: 'Starred (1)' }));
    expect(screen.getByRole('link', { name: 'Browse Express' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Browse chalk' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Star Express', pressed: true }));
    expect(screen.getByText(/Select a star/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('button', { name: 'Star Express', pressed: false })).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shows a labeled dry run badge only at the exact checked revision', async () => {
    const user = userEvent.setup();
    const { requests, activities } = start('#repo-express', false, release.hash);
    expect(await screen.findByText(/Recent release/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /CI\/CD Verified/ })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Branches & tags' }));
    await user.click(await screen.findByRole('link', { name: /v0\.6\.0 Tag/ }));
    const badge = await screen.findByRole('link', { name: /CI\/CD Verified · Dry run/ });
    expect(badge).toHaveAttribute('href', '/git#repo-express?view=pipelines&ref=' + encodeURIComponent(release.name));
    expect(screen.getByRole('link', { name: 'Pipeline configuration' })).toBeVisible();
    await user.click(badge);
    expect(await screen.findByRole('button', { name: /View run for v0.6.0/, pressed: true })).toBeVisible();
    expect(activities).toHaveLength(2);
    expect(requests.some(params => params.get('path') === '.goported/ci.yml')).toBe(false);
  });

  it('links to PortCI only at a revision that contains its configuration', async () => {
    const user = userEvent.setup();
    const { activities, requests } = start('#repo-express');
    expect(await screen.findByText(main.hash.slice(0, 8))).toBeVisible();
    expect(screen.queryByRole('link', { name: /PortCI configured/ })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Branches & tags' }));
    await user.click(await screen.findByRole('link', { name: /v0\.6\.0 Tag/ }));
    const badge = await screen.findByRole('link', { name: /PortCI configured/ });
    expect(activities.map(params => params.get('ref'))).toEqual(['HEAD', release.name]);
    await user.click(badge);
    await waitFor(() => expect(requests.at(-1)?.get('path')).toBe('.goported/ci.yml'));
    expect(requests.at(-1)?.get('view')).toBe('file');
    expect(requests.at(-1)?.get('ref')).toBe(release.name);
  });

  it('shows author shares and daily counts, then opens the contribution guide without reloading activity', async () => {
    const user = userEvent.setup();
    const { requests, activities } = start('#repo-express');
    await user.click(await screen.findByRole('link', { name: 'Contributors' }));
    expect(await screen.findByRole('heading', { name: 'Commit activity' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Contributors 2' })).toBeVisible();
    expect(screen.getByText('Taylor')).toBeVisible();
    expect(screen.getByText('75%')).toBeVisible();
    expect(screen.getByText('Morgan')).toBeVisible();
    expect(screen.getByText('25%')).toBeVisible();
    expect(screen.getByText('2 active days · Peak of 3 commits')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Contribute' }));
    expect(await screen.findByRole('heading', { name: 'Contribute to express' })).toBeVisible();
    for (const [name, url] of [
      [/New code proposal/, 'https://api.goported.com/dashboard/new'],
      [/Request a package/, 'https://api.goported.com/dashboard/request'],
      [/Contribution dashboard/, 'https://api.goported.com/dashboard'],
      [/Contribution policy/, 'https://git.goported.com/contribute'],
    ] as const) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', url);
    }
    await user.click(screen.getByRole('button', { name: 'Create a working branch' }));
    expect(screen.getByRole('heading', { name: 'Create a branch' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create browser fork' })).toBeEnabled();
    expect(activities).toHaveLength(1);
    expect(requests).toHaveLength(1);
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
    const { requests, activities } = start('#repo-express', true);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeInTheDocument();
    expect(requests.map(params => params.get('repo'))).toEqual(['express', 'express']);
    expect(activities).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('opens hosted issues, pull requests and stacks with the selected branch and no extra source fetches', async () => {
    const user = userEvent.setup();
    const { requests, activities, fetcher } = start('#repo-express?ref=refs%2Fheads%2Ffeature%2Fdemo');
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeVisible();
    for (const [label, section, count] of [
      ['Issues', 'issues', 3], ['Pull requests', 'pulls', 1], ['Stacked merges', 'stacks', 0],
    ] as const) {
      const tab = await screen.findByRole('link', { name: label + ', ' + count + ' open' });
      await user.click(tab);
      const frame = await screen.findByTitle(label + ' for express');
      const src = new URL(frame.getAttribute('src')!);
      expect(src.origin).toBe('https://git.goported.com');
      expect(src.pathname).toBe('/review/express/' + section);
      expect(src.searchParams.get('ref')).toBe('feature/demo');
      expect(src.searchParams.get('embed')).toBe('1');
      expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
      expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
      expect(tab).toHaveAttribute('aria-current', 'page');
    }
    expect(fetcher).toHaveBeenCalledWith('https://git.goported.com/review/api/express/summary',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }));
    expect(requests).toHaveLength(1);
    expect(activities).toHaveLength(1);
    await user.click(screen.getByRole('link', { name: 'Files' }));
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeVisible();
    expect(requests.at(-1)?.get('ref')).toBe('refs/heads/feature/demo');
  });

  it('keeps issue and PR links shareable, accepting updates only from the mounted Git frame', async () => {
    const { fetcher } = start('#repo-express?view=issues&number=27');
    const frame = await screen.findByTitle('Issues for express') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('src', 'https://git.goported.com/review/express/issues/27?embed=1');
    const send = (data: object, origin = 'https://git.goported.com', source = frame.contentWindow) =>
      fireEvent(window, new MessageEvent('message', { data, origin, source }));
    const location = { type: 'goported-review-location', section: 'pulls', number: 12 };
    send(location, 'https://unrelated.example');
    send(location, undefined, window);
    send({ ...location, number: '../1' });
    send({ ...location, section: 'https://unrelated.example' });
    expect(window.location.hash).toBe('#repo-express?view=issues&number=27');
    send({ type: 'goported-review-height', height: 320 }, 'https://unrelated.example');
    expect(frame).toHaveAttribute('height', '540');
    send({ type: 'goported-review-height', height: 619.8 });
    expect(frame).toHaveAttribute('height', '620');
    send({ type: 'goported-review-height', height: 100000 });
    expect(frame).toHaveAttribute('height', '8000');
    send(location);
    expect(window.location.hash).toContain('view=pulls');
    expect(window.location.hash).toContain('number=12');
    expect(screen.getByTitle('Pull requests for express')).toBe(frame);
    expect(frame).toHaveAttribute('src', 'https://git.goported.com/review/express/issues/27?embed=1');
    const before = fetcher.mock.calls.length;
    send({ type: 'goported-review-updated' });
    await waitFor(() => expect(fetcher.mock.calls.length).toBe(before + 1));
  });

  it('opens reviewed commits inside the source browser and rejects arbitrary navigation', async () => {
    start('#repo-express?view=pulls&number=12');
    const frame = await screen.findByTitle('Pull requests for express') as HTMLIFrameElement;
    const send = (sha: string, origin = 'https://git.goported.com') =>
      fireEvent(window, new MessageEvent('message', {
        data: { type: 'goported-review-commit', sha }, origin, source: frame.contentWindow,
      }));
    expect(frame.getAttribute('sandbox')).not.toContain('allow-popups');
    send('https://example.org');
    send(main.hash, 'https://example.org');
    expect(window.location.hash).toBe('#repo-express?view=pulls&number=12');
    send(main.hash);
    await waitFor(() => expect(window.location.hash).toBe('#repo-express?ref=' + main.hash));
    expect(await screen.findByRole('link', { name: 'go.mod' })).toBeVisible();
  });

  it('changes review tabs and returns to an item through history without reloading the account frame', async () => {
    const user = userEvent.setup();
    start('#repo-express?view=issues&number=27');
    const frame = await screen.findByTitle('Issues for express') as HTMLIFrameElement;
    const target = frame.contentWindow!;
    const outgoing = vi.spyOn(target, 'postMessage').mockImplementation(() => {});
    const report = (section: string, number?: number) => fireEvent(window, new MessageEvent('message', {
      origin: 'https://git.goported.com', source: target, data: { type: 'goported-review-location', section, number },
    }));
    report('issues', 27);
    await user.click(await screen.findByRole('link', { name: 'Stacked merges, 0 open' }));
    await waitFor(() => expect(outgoing).toHaveBeenCalledWith({
      type: 'goported-review-open', section: 'stacks',
    }, 'https://git.goported.com'));
    report('pulls', 44);
    expect(window.location.hash).toContain('view=stacks');
    report('stacks');
    window.history.replaceState(null, '', '/git#repo-express?view=issues&number=27');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() => expect(outgoing).toHaveBeenLastCalledWith({
      type: 'goported-review-open', section: 'issues', number: 27,
    }, 'https://git.goported.com'));
    report('issues', 27);
    expect(screen.getByTitle('Issues for express')).toBe(frame);
    expect(frame.contentWindow).toBe(target);
    expect(outgoing).toHaveBeenCalledTimes(2);
  });

  it('keeps the review tabs available without counts and ignores untrusted item paths and local fork state', async () => {
    const { requests } = start('#repo-express?view=pulls&number=..%2Fx&fork=1', true);
    const frame = await screen.findByTitle('Pull requests for express');
    expect(frame).toHaveAttribute('src', 'https://git.goported.com/review/express/pulls?embed=1');
    expect(screen.getByRole('link', { name: 'Pull requests' })).toHaveAttribute('aria-current', 'page');
    expect(requests).toHaveLength(0);
    expect(screen.queryByText('Browser fork')).toBeNull();
  });
});
