import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RepositoryBrowser from '../../../app/repository/RepositoryBrowser';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function start(id = '', fetcher = vi.fn(async (url: string) => url === '/api/repository'
  ? Response.json({ modules: ['express', 'reactcli', 'registry-demo'] })
  : Response.json({ versions: ['v0.6.0', 'v0.5.0'], latest: 'v0.6.0' }))) {
  window.history.replaceState(null, '', '/repository' + (id ? '#module-' + id : ''));
  vi.stubGlobal('fetch', fetcher);
  render(<RepositoryBrowser />);
  return fetcher;
}

describe('Go Repository browser', () => {
  it('fetches only the catalog and selected module, then pins the chosen version locally', async () => {
    const user = userEvent.setup();
    const fetcher = start();
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent(
      'GOPROXY=https://repository.goported.com,https://proxy.golang.org,direct go get goported.com/express@v0.6.0');
    expect(screen.getByRole('link', { name: 'View Git source' })).toHaveAttribute('href', 'https://git.goported.com/repo/express');
    expect(screen.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/lib/express');
    expect(screen.getByRole('link', { name: 'Version list' })).toHaveAttribute('href',
      'https://repository.goported.com/goported.com/express/@v/list');
    await user.click(screen.getByRole('combobox', { name: 'Version' }));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByLabelText('Terminal')).toHaveTextContent('express@v0.5.0');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository', '/api/repository?module=express']);
  });

  it('resolves a direct CLI link and responds to browser history without requesting the default module', async () => {
    const fetcher = start('reactcli');
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go install goported.com/reactcli@v0.6.0');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository', '/api/repository?module=reactcli']);
    window.history.replaceState(null, '', '/repository#module-registry-demo');
    fireEvent.popState(window);
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go get goported.com/registry-demo@v0.6.0');
    expect(screen.queryByRole('link', { name: 'Documentation' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Git metadata' })).toHaveAttribute('href',
      'https://git.goported.com/v1/repositories/registry-demo');
  });

  it('filters paths, clears empty searches and moves keyboard focus to the selected module', async () => {
    const user = userEvent.setup();
    start();
    const input = screen.getByRole('searchbox');
    await user.type(input, 'no matches');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveFocus();
    await user.type(input, 'goported.com/react{ArrowDown}{Enter}');
    expect(window.location.hash).toBe('#module-reactcli');
    expect(screen.getByRole('heading', { name: 'React CLI' })).toHaveFocus();
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go install');
  });

  it('keeps the local catalog usable offline, offers retry, and avoids inventing versions', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ versions: [], latest: null }));
    start('', fetcher);
    expect(await screen.findByRole('button', { name: 'Reload modules' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Express / })).toHaveAttribute('href', '/repository#module-express');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No published versions yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Terminal')).not.toBeInTheDocument();
  });
});
