import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GraphData, GraphPackage } from '../../../src/api/graph';
import { AskImports } from '../../../src/components/AskImports';

const node = (name: string, synopsis = ''): GraphPackage => ({
  id: 'goported.com/' + name, importPath: 'goported.com/' + name, synopsis,
  name: name.split('/').at(-1)!, library: name.split('/')[0], symbolCount: 0,
});
const root = node('express');
const direct = ['encodeurl', 'etag', 'httperrors', 'statuses'].map(name =>
  node('express/' + name, 'Package ' + name + ' provides ' + name + ' helpers. More details.'));
const reverse = Array.from({ length: 12 }, (_, i) => node('express/middleware/test' + String(i).padStart(2, '0')));
const sibling = node('morgan');
const edge = (source: GraphPackage, target: GraphPackage, kind: GraphData['edges'][number]['kind'] = 'import') =>
  ({ source: source.id, target: target.id, weight: 1, kind });
const graph: GraphData = {
  libraries: [], generatedAt: '', packages: [root, ...direct, ...reverse, sibling],
  edges: [
    edge(root, sibling, 'shared-upstream'), ...reverse.map(pkg => edge(pkg, root)),
    ...direct.map(pkg => edge(root, pkg)), edge(root, direct[1]),
  ],
};
const props = { pkg: root, graph, onExplore: vi.fn(), onGraph: vi.fn() };

describe('Ask inline imports', () => {
  it('answers the dependency question from real import edges, with docs, graph and copy actions', async () => {
    const user = userEvent.setup();
    render(<AskImports {...props} view="imports" />);
    expect(screen.getByRole('region')).toHaveTextContent('Express directly imports 4 indexed packages.');
    expect(screen.getByText(/4 within this library/)).toBeVisible();
    expect(screen.getByText(/Go standard library and unindexed imports/)).toBeVisible();
    expect(screen.getByText('Provides etag helpers.')).toBeVisible();
    expect(screen.getByRole('link', { name: direct[1].id })).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress%2Fetag');
    expect(screen.getByRole('table')).not.toHaveTextContent(/morgan|middleware/);
    await user.click(screen.getByRole('button', { name: 'Graph for ' + direct[1].id }));
    expect(props.onExplore).toHaveBeenCalledWith(direct[1].id);
    await user.click(screen.getByRole('button', { name: 'Show graph' }));
    expect(props.onGraph).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Copy import paths' }));
    expect(await navigator.clipboard.readText()).toEqual(direct.map(pkg => pkg.id).join('\n'));
    expect(screen.getByRole('status')).toHaveTextContent('Copied 4 paths');
  });

  it('paginates the complete importer list and copies every page', async () => {
    const user = userEvent.setup();
    render(<AskImports {...props} view="importers" />);
    expect(screen.getByRole('region')).toHaveTextContent('12 indexed packages import Express directly.');
    expect(screen.getByRole('status')).toHaveTextContent('1–6 of 12');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('status')).toHaveTextContent('7–12 of 12');
    expect(screen.getByRole('link', { name: reverse[11].id })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Copy import paths' }));
    expect(await navigator.clipboard.readText()).toEqual(reverse.map(pkg => pkg.id).join('\n'));
  });

  it('distinguishes an empty direct view from a package missing from the index', () => {
    const view = render(<AskImports {...props} pkg={sibling} view="imports" />);
    expect(screen.getByText('0 indexed packages')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy import paths' })).toBeNull();
    view.rerender(<AskImports {...props} pkg={node('unknown')} view="imports" />);
    expect(screen.getByRole('status')).toHaveTextContent(/unavailable in the current index/);
  });
});
