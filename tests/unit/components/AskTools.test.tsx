import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AskTools, useGraph } from '../../../src/components/AskTools';
import { loadFallbackGraph, type GraphData } from '../../../src/api/graph';
import { LIBS } from '../../../src/data';

vi.mock('../../../src/api/graph', () => ({ loadFallbackGraph: vi.fn() }));

const express = LIBS.find(lib => lib.id === 'express')!;
const morgan = LIBS.find(lib => lib.id === 'morgan')!;
const graph: GraphData = {
  generatedAt: '', libraries: [],
  packages: [express, morgan].map(lib => ({
    id: lib.pkg, importPath: lib.pkg, name: lib.id, library: lib.id, synopsis: lib.tagline, symbolCount: 2,
  })),
  edges: [{ source: express.pkg, target: morgan.pkg, kind: 'import', weight: 1 }],
};
const open = vi.fn();
const props = { open, graph, records: [], chat: true, initial: '' };

beforeEach(() => vi.clearAllMocks());

describe('Inline Ask results', () => {
  it('waits for a graph request and keeps the result for follow-ups', async () => {
    vi.mocked(loadFallbackGraph).mockResolvedValue(graph);
    const { result, rerender } = renderHook(enabled => useGraph(enabled), { initialProps: false });
    expect(loadFallbackGraph).not.toHaveBeenCalled();
    rerender(true);
    await waitFor(() => expect(result.current).toBe(graph));
    rerender(false);
    rerender(true);
    expect(loadFallbackGraph).toHaveBeenCalledTimes(1);
  });

  it('shows both kinds of match with actions in the conversation', async () => {
    const user = userEvent.setup();
    render(<AskTools {...props} mode="find" initial="Express" />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    const library = screen.getByRole('link', { name: 'Express' });
    expect(library).toHaveAttribute('href', '/lib/express');
    expect(screen.getByRole('link', { name: 'express' })).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress');
    const actions = within(library.closest('article')!);
    await user.click(actions.getByRole('button', { name: 'Example' }));
    expect(open).toHaveBeenLastCalledWith('examples', express);
    await user.click(actions.getByRole('button', { name: 'Security' }));
    expect(open).toHaveBeenLastCalledWith('security', express);
    await user.click(screen.getByRole('button', { name: 'Connections for goported.com/express' }));
    expect(open).toHaveBeenLastCalledWith('connections', express, express.pkg);
  });

  it('traverses graph relationships and preserves the package in Explore', async () => {
    const view = render(<AskTools {...props} mode="connections" initial={express.pkg} />);
    expect(screen.getByRole('link', { name: 'Open in Explore' })).toHaveAttribute('href', '/explore?package=goported.com%2Fexpress');
    await userEvent.click(screen.getByRole('button', { name: 'Imports morgan' }));
    expect(open).toHaveBeenCalledWith('connections', morgan, morgan.pkg);
    view.rerender(<AskTools {...props} mode="connections" library={morgan} />);
    expect(screen.getByRole('button', { name: 'Imported by express' })).toBeVisible();
    view.rerender(<AskTools {...props} mode="connections" initial="goported.com/missing" />);
    expect(screen.getByText(/No matching package/)).toBeVisible();
  });

  it('asks for a library without defaulting to an unrelated example', async () => {
    render(<AskTools {...props} mode="examples" />);
    expect(screen.queryByLabelText('Go')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Express' }));
    expect(open).toHaveBeenCalledWith('examples', express);
  });

  it('retains library matches when package data is unavailable', () => {
    render(<AskTools {...props} mode="find" graph={null} initial="Express" />);
    expect(screen.getByRole('link', { name: 'Express' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Package data is unavailable');
  });

  it('links to the requested destination and library', () => {
    const view = render(<AskTools {...props} mode="navigate" initial="Open Git" library={express} />);
    expect(screen.getByRole('link', { name: 'Git' })).toHaveAttribute('href', '/git#repo-express');
    view.rerender(<AskTools {...props} mode="navigate" initial="Go to releases" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/releases');
  });

  it('links to the published report and can narrow to its library', async () => {
    render(<AskTools {...props} mode="security" records={[{
      id: 'sample', port: 'Express', library: 'express', summary: 'Published record', severity: 'medium',
      status: 'unknown', fixedIn: null, affectedVersions: 'v1', hasScopeNote: true,
    }]} />);
    expect(screen.getByText('Release status unverified')).toBeVisible();
    expect(screen.getByRole('link', { name: 'View recorded evidence' })).toHaveAttribute('href', '/security?library=express&finding=sample');
    await userEvent.click(screen.getByRole('button', { name: 'Only Express' }));
    expect(open).toHaveBeenCalledWith('security', express);
  });

  it('shows the selected quick start, supports follow-ups and respects disabled chat', async () => {
    const view = render(<AskTools {...props} mode="examples" library={express} />);
    expect(await screen.findByLabelText('Go')).toHaveTextContent('package main');
    expect(screen.getByRole('link', { name: 'Edit and run' })).toHaveAttribute('href', '/lib/express#examples');
    await userEvent.click(screen.getByRole('button', { name: 'Adapt this example' }));
    expect(open).toHaveBeenCalledWith('chat', express, expect.stringContaining('Express'));
    const cli = LIBS.find(lib => lib.id === 'reactcli')!;
    view.rerender(<AskTools {...props} mode="examples" library={cli} chat={false} />);
    expect(await screen.findByLabelText('Shell')).toHaveTextContent('reactcli new blog');
    expect(screen.queryByRole('button', { name: 'Adapt this example' })).toBeNull();
  });
});
