import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AskGraph } from '../../../src/components/AskGraph';
import { traceConnections } from '../../../src/askConnections';
import type { GraphData } from '../../../src/api/graph';

const root = { found: true, library: 'express', package: 'goported.com/express' };
const child = { library: 'morgan', package: 'goported.com/morgan', kind: 'import', direction: 'out' };
const target = { library: 'axios', package: 'goported.com/axios', kind: 'reference', direction: 'in' };

function expressGraph(): GraphData {
  const direct = ['encodeurl', 'etag', 'httperrors', 'statuses'].map(name => root.package + '/' + name);
  const reverse = Array.from({ length: 13 }, (_, i) => root.package + '/middleware/m' + String(i).padStart(2, '0'));
  const packages = [root.package, child.package, ...direct, ...reverse].map(path => ({
    id: path, importPath: path, name: path.split('/').at(-1)!, symbolCount: 1,
    library: path === child.package ? 'morgan' : 'express', synopsis: '',
  }));
  const edge = (source: string, target: string, kind: GraphData['edges'][number]['kind']) =>
    ({ source, target, kind, weight: 1 });
  return {
    packages, libraries: [], generatedAt: '',
    edges: [
      edge(root.package, child.package, 'shared-upstream'),
      edge(child.package, root.package, 'shared-upstream'),
      ...reverse.flatMap(path => [edge(path, root.package, 'import'), edge(path, root.package, 'same-library')]),
      ...direct.map(path => edge(root.package, path, 'import')),
      edge(root.package, direct[1], 'import'),
    ],
  };
}

describe('Inline package graph', () => {
  it('prioritizes direct imports over the streamed sample and labels shared ownership separately', async () => {
    const graph = expressGraph();
    const data = traceConnections(graph, root.package);
    if (!data.found) throw Error('Missing Express fixture');
    expect(data.neighbors).toHaveLength(10);
    expect(data.neighbors.slice(0, 4).every(edge => edge.kind === 'import' && edge.direction === 'out')).toBe(true);
    const onExplore = vi.fn();
    render(<AskGraph output={{ ...data, neighbors: [] }} graph={graph} onExplore={onExplore} />);
    expect(screen.getByRole('button', { name: 'Imports 4' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All 18' })).toBeVisible();
    expect(screen.getByText(/4 within this library/)).toBeVisible();
    expect(screen.getByText(/standard library and unindexed imports are excluded/)).toBeVisible();
    expect(screen.queryByText('morgan')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Imports express/etag' }));
    expect(onExplore).toHaveBeenCalledWith('goported.com/express/etag');
    await userEvent.click(screen.getByRole('button', { name: 'Related 14' }));
    expect(screen.getByRole('button', { name: 'Shared upstream owner morgan' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Imports morgan' })).toBeNull();
    expect(screen.getByText(/ownership only/)).toBeVisible();
  });

  it('supports paging and filtering importers beyond the server sample and resets the filter on view change', async () => {
    const graph = expressGraph();
    render(<AskGraph graph={graph} output={root} initialView="importers" />);
    expect(screen.getByRole('button', { name: 'Imported by 13' })).toHaveAttribute('aria-pressed', 'true');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('link', { name: 'Imported by express/middleware/m12' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress%2Fmiddleware%2Fm12');
    await user.type(screen.getByRole('searchbox'), 'm01');
    expect(screen.getByRole('link', { name: 'Imported by express/middleware/m01' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Imports 4' }));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Imports express/encodeurl' })).toBeVisible();
  });

  it('keeps an explicitly requested zero-dependency view empty even when related packages exist', () => {
    const graph = expressGraph();
    render(<AskGraph graph={graph} output={{ found: true, ...child }} initialView="imports" />);
    expect(screen.getByText('No direct imports of other indexed packages.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Related 1' })).toBeVisible();
  });

  it('renders an expandable sample and links to local docs regardless of tool URLs', async () => {
    const more = ['first', 'second', 'third'].map(name => ({
      ...root, package: root.package + '/' + name, kind: 'same-library', direction: 'in',
    }));
    const graph = {
      ...root, graphUrl: 'https://example.com', counts: { neighbors: 16, imports: 1, importedBy: 3 },
      neighbors: [{ ...child, url: 'https://example.com' }, child, target, ...more],
    };
    render(<AskGraph output={graph} />);
    expect(screen.getByText('4 of 16 neighbors')).toBeVisible();
    expect(screen.getByText('Imported by 3')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Imports morgan' })).toHaveAttribute('href', '/lib/morgan#doc/goported.com%2Fmorgan');
    expect(screen.getByRole('link', { name: 'Open in Explore' })).toHaveAttribute('href', '/explore?package=goported.com%2Fexpress');
    const toggle = screen.getByRole('button', { name: 'Show 1 more' });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Same library express/third' })).toBeVisible();
    await userEvent.click(toggle);
    expect(screen.queryByText('express/third')).toBeNull();
  });

  it('lets keyboard users inspect a neighbor in the thread', async () => {
    const onExplore = vi.fn();
    render(<AskGraph output={{ ...root, neighbors: [{ ...child, direction: 'in' }] }} onExplore={onExplore} />);
    screen.getByRole('button', { name: 'Imported by morgan' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onExplore).toHaveBeenCalledWith(child.package);
  });

  it('preserves reverse and symmetric path relationships and signals incomplete data', () => {
    const owner = { ...target, kind: 'shared-upstream' };
    const view = render(<AskGraph output={{ ...root, target, hops: 2, path: [child, target] }} />);
    expect(screen.getByText('2 hops')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Referenced by axios' })).toBeVisible();
    view.rerender(<AskGraph output={{ ...root, target, hops: 1, path: [owner] }} />);
    expect(screen.getByRole('link', { name: 'Shared upstream owner axios' })).toBeVisible();
    view.rerender(<AskGraph output={{ ...root, target, hops: 3, pathTruncated: true, path: [child] }} />);
    expect(screen.getByText('1 of 3 hops')).toBeVisible();
    expect(screen.getByText('Remaining path unavailable.')).toBeVisible();
  });

  it('distinguishes no route, same package, no direct connections, and unknown package names', () => {
    const view = render(<AskGraph output={{ ...root, target, hops: null, path: null, neighbors: [child] }} />);
    expect(screen.getByText('No path in this snapshot.')).toBeVisible();
    expect(screen.queryByText('morgan')).toBeNull();
    view.rerender(<AskGraph output={{ ...root, target: root, hops: 0, path: [] }} />);
    expect(screen.getByText(/same package/)).toBeVisible();
    view.rerender(<AskGraph output={{ ...root, counts: { neighbors: 0 }, neighbors: [] }} />);
    expect(screen.getByText(/No direct connections/)).toBeVisible();
    view.rerender(<AskGraph output={{ found: false, candidates: [child] }} />);
    expect(screen.getByRole('link', { name: 'morgan' })).toBeVisible();
  });

  it('rejects unrecognized nodes and never silently joins a path across an invalid edge', () => {
    const view = render(<AskGraph output={{ ...root, package: 'goported.com/express/../other' }} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<AskGraph output={{ ...root, neighbors: [{ ...child, kind: '__proto__' }, { ...child, package: root.package }, null] }} />);
    expect(screen.queryByText('morgan')).toBeNull();
    view.rerender(<AskGraph output={{ ...root, target, path: [null, target], hops: 2 }} />);
    expect(screen.queryByText('Referenced by')).toBeNull();
    expect(screen.getByText('Remaining path unavailable.')).toBeVisible();
  });
});
