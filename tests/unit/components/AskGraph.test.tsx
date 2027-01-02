import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AskGraph } from '../../../src/components/AskGraph';

const root = { found: true, library: 'express', package: 'goported.com/express' };
const child = { library: 'morgan', package: 'goported.com/morgan', kind: 'import', direction: 'out' };
const target = { library: 'axios', package: 'goported.com/axios', kind: 'reference', direction: 'in' };

describe('Inline package graph', () => {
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
