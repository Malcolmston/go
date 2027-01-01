import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Explore } from '../../../src/components/Explore';
import { groupPackages, overview } from '../../../src/components/ExploreLayout';

// The Explore tab talks to the serverless search + package-graph API when it is
// available, and otherwise degrades to the data files bundled in web/public.
// These tests only exercise that offline/fallback path: global.fetch is stubbed
// so the API health probe fails (no serverless functions, e.g. GitHub Pages)
// while the bundled graph.json / search-index.json resolve to empty payloads.
// We assert the component renders its shell — search box + a status badge —
// and never assert on network-dependent content (hits, nodes, edges).
describe('Explore', () => {
  beforeEach(() => {
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(typeof input === 'object' && 'url' in input ? input.url : input);
      // API probe / live endpoints are unavailable in this environment: reject so
      // hasApi() resolves to "no API" and the component uses the bundled fallback.
      if (url.includes('/api/')) {
        return Promise.reject(new Error('no serverless functions'));
      }
      // Bundled fallback data files resolve to well-formed but empty payloads.
      const body = url.includes('search-index')
        ? { generatedAt: '2026-01-01T00:00:00Z', symbols: [] }
        : { generatedAt: '2026-01-01T00:00:00Z', libraries: [], packages: [], edges: [] };
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
      } as Response);
    });
  });

  it('renders without throwing and shows a search input', () => {
    const { container } = render(<Explore />);
    // A text/search input for querying symbols is always present.
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
  });

  it('shows the fallback badge when the live API is unavailable', async () => {
    render(<Explore />);
    // Once the health probe fails and the bundled data loads, the component
    // reports that it is running on the bundled fallback (not Elasticsearch /
    // GraphQL). Match tolerantly so the exact wording can evolve.
    await waitFor(() => {
      expect(screen.getByText(/fallback|bundled|offline/i)).toBeInTheDocument();
    });
    // Note: hasApi() memoizes its health probe (probe once per session), so we
    // assert on the resulting badge rather than on fetch call counts, which are
    // sensitive to that cache across tests in the same module.
  });

  it('labels the search box for assistive tech', () => {
    render(<Explore />);
    // The box had only a placeholder, which is not an accessible name.
    expect(screen.getByRole('combobox', { name: /Search symbols/i })).toBeInTheDocument();
  });

  it('announces the result count in a live region', async () => {
    render(<Explore />);
    await userEvent.type(screen.getByRole('combobox'), 'Router');
    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status.textContent).toMatch(/Searching…|results?/);
    });
  });

  it('leaves the search-clear button out of the tab order until there is a query', async () => {
    render(<Explore />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await userEvent.type(screen.getByRole('combobox'), 'Router');
    const clear = screen.getByRole('button', { name: 'Clear search' });
    // Inside no <form>, but an implicit type="submit" is still a footgun.
    expect(clear).toHaveAttribute('type', 'button');
    await userEvent.click(clear);
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('recovers from a rejected search instead of spinning forever', async () => {
    render(<Explore />);
    await userEvent.type(screen.getByRole('combobox'), 'Router');
    // /api/* rejects in this suite and the bundled index is empty, so the query
    // must settle on an explicit "no results" rather than staying in "Searching…".
    await waitFor(
      () => {
        expect(screen.getByRole('status').textContent).not.toMatch(/Searching…/);
      },
      { timeout: 3000 },
    );
    expect(screen.getByText(/No symbols match/)).toBeInTheDocument();
  });

  // The library dropdown was removed: the tab now renders ONE graph containing
  // every package of every library, so there is nothing to pick between.
  it('renders a single graph with no library picker', async () => {
    render(<Explore />);
    await waitFor(() => {
      expect(screen.getByText(/no graph data available/)).toBeInTheDocument();
    });
    expect(screen.queryByLabelText('Library graph')).toBeNull();
    // The picker was a <select>. Assert on the element rather than on the
    // combobox role: the search input now carries role="combobox" (the ARIA 1.2
    // pattern it already implemented via aria-expanded/aria-controls), so the
    // role no longer identifies a library picker uniquely.
    expect(document.querySelector('select')).toBeNull();
    expect(screen.getByText('Package graph')).toBeInTheDocument();
  });

  it('summarises the whole corpus rather than one library', async () => {
    // src/api/graph.ts memoizes the bundled graph in a module-level cache, so
    // the empty payload from the tests above would otherwise be reused here.
    // Reset the registry and re-import so this case gets its own fetch.
    vi.resetModules();
    const pkgs = [
      { id: 'a/1', library: 'alpha', importPath: 'github.com/x/alpha', name: 'alpha', synopsis: '', symbolCount: 3 },
      { id: 'a/2', library: 'alpha', importPath: 'github.com/x/alpha/sub', name: 'sub', synopsis: '', symbolCount: 1 },
      { id: 'b/1', library: 'beta', importPath: 'github.com/x/beta', name: 'beta', synopsis: '', symbolCount: 2 },
    ];
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(typeof input === 'object' && 'url' in input ? input.url : input);
      if (url.includes('/api/')) return Promise.reject(new Error('no serverless functions'));
      const body = url.includes('search-index')
        ? { generatedAt: 'x', symbols: [] }
        : {
            generatedAt: 'x',
            libraries: [
              { id: 'alpha', name: 'alpha', packageCount: 2 },
              { id: 'beta', name: 'beta', packageCount: 1 },
            ],
            packages: pkgs,
            edges: [],
          };
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
      } as Response);
    });

    const { Explore: Fresh } = await import('../../../src/components/Explore');
    const { container } = render(<Fresh />);
    // All three packages from both libraries are drawn in the one graph. The
    // caption is assembled from several JSX children, so match on the
    // collapsed text of the whole pane rather than a single text node.
    await waitFor(() => {
      const text = (container.textContent ?? '').replace(/\s+/g, ' ');
      expect(text).toMatch(/3 packages across 2 libraries/);
    });
  });

  // Selecting a package opens the left-hand info panel, which reports the
  // package's details and its hop distance to the rest of the graph.
  it('opens a dismissable details panel with cluster distance for a selected package', async () => {
    vi.resetModules();
    const pkgs = [
      { id: 'github.com/x/alpha', library: 'alpha', importPath: 'github.com/x/alpha', name: 'alpha', synopsis: 'Root of alpha.', symbolCount: 3 },
      { id: 'github.com/x/alpha/sub', library: 'alpha', importPath: 'github.com/x/alpha/sub', name: 'sub', synopsis: '', symbolCount: 1 },
      { id: 'github.com/x/beta', library: 'beta', importPath: 'github.com/x/beta', name: 'beta', synopsis: '', symbolCount: 2 },
    ];
    const body = {
      generatedAt: 'x',
      libraries: [
        { id: 'alpha', name: 'alpha', packageCount: 2, parityAfter: '97%' },
        { id: 'beta', name: 'beta', packageCount: 1 },
      ],
      packages: pkgs,
      edges: [
        { source: 'github.com/x/alpha/sub', target: 'github.com/x/alpha', kind: 'same-library', weight: 1 },
        { source: 'github.com/x/alpha/sub', target: 'github.com/x/beta', kind: 'import', weight: 4 },
      ],
    };
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(typeof input === 'object' && 'url' in input ? input.url : input);
      if (url.includes('/api/')) return Promise.reject(new Error('no serverless functions'));
      const payload = url.includes('search-index') ? { generatedAt: 'x', symbols: [] } : body;
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': '10' }),
        json: () => Promise.resolve(payload),
        text: () => Promise.resolve(JSON.stringify(payload)),
      } as Response);
    });

    const { Explore: Fresh } = await import('../../../src/components/Explore');
    render(<Fresh />);
    const node = await waitFor(() => {
      const el = document.querySelector('.xpl-node[title="github.com/x/alpha/sub"]');
      if (!el) throw new Error('node not rendered yet');
      return el as HTMLElement;
    });
    await userEvent.click(node);

    const panel = screen.getByRole('complementary', { name: /github\.com\/x\/alpha\/sub/ });
    const text = (panel.textContent ?? '').replace(/\s+/g, ' ');
    // Identity + measured/declared parity + the distance metric it is showing.
    expect(text).toMatch(/github\.com\/x\/alpha\/sub/);
    expect(text).toMatch(/97%/);
    expect(screen.getByRole('link', { name: 'Package API' })).toHaveAttribute(
      'href', '/lib/alpha#doc/github.com%2Fx%2Falpha%2Fsub/',
    );
    expect(text).toMatch(/Cluster distance/);
    expect(text).toMatch(/Hop count = shortest path over/);
    // Both neighbours are one hop away over all edge kinds.
    expect(text).toMatch(/Nearest packages/);
    expect(text).toMatch(/2 of 2 packages reachable/);

    // Restricting the metric to dependency edges drops the same-library hop.
    await userEvent.click(screen.getByRole('button', { name: 'dependency edges' }));
    expect((panel.textContent ?? '').replace(/\s+/g, ' ')).toMatch(/1 of 2 packages reachable/);

    // And the panel can be dismissed.
    await userEvent.click(screen.getByRole('button', { name: 'Close package details' }));
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  // The search box highlights matches in place: every node stays on the map.
  it('highlights search matches without filtering the graph', async () => {
    vi.resetModules();
    const body = {
      generatedAt: 'x',
      libraries: [{ id: 'alpha', name: 'alpha', packageCount: 2 }],
      packages: [
        { id: 'github.com/x/alpha', library: 'alpha', importPath: 'github.com/x/alpha', name: 'alpha', synopsis: '', symbolCount: 3 },
        { id: 'github.com/x/alpha/router', library: 'alpha', importPath: 'github.com/x/alpha/router', name: 'router', synopsis: '', symbolCount: 1 },
      ],
      edges: [],
    };
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(typeof input === 'object' && 'url' in input ? input.url : input);
      if (url.includes('/api/')) return Promise.reject(new Error('no serverless functions'));
      const payload = url.includes('search-index') ? { generatedAt: 'x', symbols: [] } : body;
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': '10' }),
        json: () => Promise.resolve(payload),
        text: () => Promise.resolve(JSON.stringify(payload)),
      } as Response);
    });

    const { Explore: Fresh } = await import('../../../src/components/Explore');
    render(<Fresh />);
    await waitFor(() => expect(document.querySelectorAll('.xpl-node')).toHaveLength(2));
    await userEvent.type(screen.getByRole('combobox'), 'router');
    await waitFor(() => {
      expect(document.querySelectorAll('.xpl-node.is-hit')).toHaveLength(1);
    });
    // Nothing was removed — the non-match is only de-emphasised.
    expect(document.querySelectorAll('.xpl-node')).toHaveLength(2);
    expect(document.querySelectorAll('.xpl-node.is-dim')).toHaveLength(1);
  });

  it('offers real example queries and searchable library shortcuts', async () => {
    const user = userEvent.setup();
    render(<Explore />);
    expect(screen.getByRole('heading', { name: 'Explore', level: 1 })).toBeInTheDocument();
    const input = screen.getByRole('combobox');
    await user.click(screen.getByRole('button', { name: 'Router' }));
    expect(input).toHaveValue('Router');
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'expressjs/express');
    expect(screen.getByRole('link', { name: 'Express' })).toHaveAttribute('href', '/lib/express');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveFocus();
  });

  it('changes grouping on the graph, identifies links and keeps keyboard selection', async () => {
    vi.resetModules();
    const make = (id: string, library: string) => ({
      id, library, name: id.split('/').at(-1), importPath: id, symbolCount: 2, synopsis: '',
    });
    const root = make('goported.com/express', 'express');
    const neighbors = Array.from({ length: 12 }, (_, n) => make(root.id + '/pkg' + n, 'express'));
    const payload = {
      generatedAt: 'x',
      libraries: [{ id: 'express', name: 'Express' }, { id: 'numpy', name: 'numpy' }],
      packages: [root, ...neighbors, make('goported.com/numpy', 'numpy')],
      edges: neighbors.map(node => ({ source: node.id, target: root.id, weight: 1, kind: 'import' })),
    };
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/')) throw new Error('offline');
      return Response.json(payload);
    });
    const { Explore: Fresh } = await import('../../../src/components/Explore');
    const user = userEvent.setup();
    const { container } = render(<Fresh />);
    const button = (name: string) => screen.getByRole('button', { name });
    const plotted = () => container.querySelectorAll('.xpl-node');
    await waitFor(() => expect(plotted()).toHaveLength(14));
    await user.click(button('Zoom in'));
    expect(button('Fit all packages')).toHaveTextContent('130%');
    await user.click(button('Fit all packages'));
    await user.click(screen.getByRole('button', { name: /Python 1/ }));
    expect(plotted()).toHaveLength(1);
    await user.click(button('All'));
    await user.click(button(root.id));
    expect(plotted()).toHaveLength(9);
    await user.click(button('Show 4 more neighbors'));
    expect(plotted()).toHaveLength(13);
    await user.click(button('Show fewer'));
    expect(plotted()).toHaveLength(9);
    await user.click(button('Back to overview'));
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Graph key' })).toHaveTextContent(/Library root.*Package.*Import/);
    expect(button('Origin')).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.network-region')).toHaveTextContent('Node.js');
    await user.click(button('Library'));
    expect(container.querySelector('.network-region')).toHaveTextContent('Express');
    await user.click(button('Connections'));
    expect(button('Connections')).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('.network-region')).toHaveLength(3);
    expect(container.querySelector('.network-region')).toHaveTextContent('Isolated');
    expect(plotted()).toHaveLength(14);
    await user.hover(button(root.id));
    expect(container.querySelectorAll('.xpl-edges path')).toHaveLength(12);
    await user.unhover(button(root.id));
    await user.click(button(root.id + '/pkg11'));
    expect(screen.getByRole('complementary')).toHaveAccessibleName('Details for ' + root.id + '/pkg11');
    await user.click(button('Back to overview'));
    const pane = screen.getByRole('group', { name: /Package graph/ });
    pane.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('complementary')).toHaveAccessibleName('Details for ' + root.id);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(plotted()).toHaveLength(14));
  });

  it.each([
    ['?package=goported.com%2Fexpress%2Frouter', 'goported.com/express/router'],
    ['?library=express', 'goported.com/express'],
    ['?module=goported.com%2Fexpress', 'goported.com/express'],
    ['?q=Router', 'Router'],
  ])('opens a link to Explore from Ask (%s)', async (params, expected) => {
    vi.resetModules();
    const payload = {
      generatedAt: 'x', libraries: [], edges: [],
      packages: ['goported.com/express/router', 'goported.com/express'].map(id => ({
        id, library: 'express', importPath: id, name: id.split('/').at(-1), synopsis: '', symbolCount: 1,
      })),
    };
    global.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/')) throw new Error('offline');
      return Response.json(payload);
    });
    const original = location.href;
    try {
      history.replaceState({}, '', '/explore' + params);
      const { Explore: Fresh } = await import('../../../src/components/Explore');
      render(<Fresh />);
      if (params.startsWith('?q=')) expect(screen.getByRole('combobox')).toHaveValue(expected);
      else expect(await screen.findByRole('complementary')).toHaveAccessibleName('Details for ' + expected);
    } finally {
      history.replaceState({}, '', original);
    }
  });
});

describe('Explore graph layout', () => {
  const packages = [['express', 203], ['numpy', 18], ['d3', 1]].flatMap(([library, total]) =>
    Array.from({ length: Number(total) }, (_, i) => {
      const id = String(library) + (i ? '/package' + i : '');
      return { id, importPath: id, library: String(library), name: id, synopsis: '', symbolCount: 1 };
    }));
  const groups = groupPackages(packages);
  const edges = packages.slice(1, 203).flatMap(({id}) => [
    { source: id, target: 'express', kind: 'import' as const, weight: 1 },
    { source: 'express', target: id, kind: 'same-library' as const, weight: 1 },
  ]);

  it.each(['Origin', 'Library', 'Connections'] as const)('allocates distinct, non-overlapping cells by %s', grouping => {
    for (const size of [{width: 288, height: 440}, {width: 940, height: 570}]) {
      const { positions, regions } = overview(groups, size, grouping, edges);
      expect(positions.size).toBe(packages.length);
      expect(regions.reduce((sum, r) => sum + r.count, 0)).toBe(packages.length);
      if (grouping === 'Connections') {
        // Both import and same-library point to one neighbor, not two.
        expect(regions.map(r => [r.name, r.count])).toEqual([
          ['Isolated', 19], ['1 neighbor', 202], ['5+ neighbors', 1],
        ]);
      }
      const cells = [...positions.values()];
      const overlap = cells.some((a, i) => {
        const r = (a.spacing ?? 0) / 2;
        if (r <= 0 || a.x < r || a.y < r || a.x + r > size.width || a.y + r > size.height) return true;
        return cells.slice(0, i).some(b =>
          Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) + .001 < r + (b.spacing ?? 0) / 2);
      });
      expect(overlap).toBe(false);
    }
  });
});
