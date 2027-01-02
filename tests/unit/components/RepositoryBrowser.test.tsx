import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RepositoryBrowser from '../../../app/repository/RepositoryBrowser';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function start(id = '#modules', fetcher = vi.fn(async (url: string) => url === '/api/repository'
  ? Response.json({ modules: ['express', 'reactcli', 'registry-demo'] })
  : Response.json({ versions: ['v0.6.0', 'v0.5.0'], latest: 'v0.6.0' }))) {
  window.history.replaceState(null, '', '/repository' + (id.startsWith('#') ? id : id ? '#module-' + id : ''));
  vi.stubGlobal('fetch', fetcher);
  render(<RepositoryBrowser />);
  return fetcher;
}

describe('Go Repository browser', () => {
  it('opens the base route on Setup and puts Modules second', async () => {
    start('');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map(tab => tab.textContent)).toEqual(['Setup', 'Modules']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Setup' })).toBeVisible();
    expect(screen.getByRole('searchbox', { name: 'Find a module' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Try a download' })).toHaveAttribute('href', '#proxy-download');
    for (const name of ['Go gopher', 'CC BY 4.0']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await screen.findByText('3 of 3 modules');
  });

  it('fetches only the catalog and selected module, then pins the chosen version locally', async () => {
    const user = userEvent.setup();
    const fetcher = start();
    expect(await screen.findByText('3 of 3 modules')).toBeInTheDocument();
    expect(screen.queryByLabelText('Terminal')).not.toBeInTheDocument();
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository']);
    await user.click(screen.getByRole('button', { name: 'Show versions for Express' }));
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent(
      /^go get goported\.com\/express@v0\.6\.0$/);
    const entry = within(screen.getByRole('article', { name: 'Express' }));
    expect(entry.getByRole('link', { name: 'View Git source' })).toHaveAttribute('href', '/git#repo-express');
    expect(entry.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/lib/express');
    expect(screen.queryByRole('link', { name: /Module index/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Version' }));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByLabelText('Terminal')).toHaveTextContent('express@v0.5.0');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository', '/api/repository?module=express']);
  });

  it('groups by ecosystem, filters with the custom menu and collapses inline details', async () => {
    const user = userEvent.setup();
    start();
    expect(await screen.findByText('3 of 3 modules')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Node.js modules' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Original ecosystem' }));
    const go = screen.getByRole('option', { name: 'Go' });
    expect(go.querySelector('[data-ecosystem="golang"]')).toBeInTheDocument();
    await user.click(go);
    expect(screen.getByText('2 of 3 modules')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Node.js modules' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show versions for React CLI' }));
    expect(await screen.findByLabelText('Terminal')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Hide versions for React CLI' }));
    expect(screen.queryByLabelText('Terminal')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#modules');
  });

  it('resolves a direct CLI link and responds to browser history without requesting the default module', async () => {
    const fetcher = start('reactcli');
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go install goported.com/reactcli@v0.6.0');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository', '/api/repository?module=reactcli']);
    window.history.replaceState(null, '', '/repository#module-registry-demo');
    fireEvent.popState(window);
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go get goported.com/registry-demo@v0.6.0');
    const entry = within(screen.getByRole('article', { name: 'registry-demo' }));
    expect(entry.queryByRole('link', { name: 'Documentation' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Git metadata/ })).toHaveAttribute('href',
      'https://git.goported.com/v1/repositories/registry-demo');
    window.history.replaceState(null, '', '/repository');
    fireEvent.popState(window);
    expect(screen.getByRole('tab', { name: 'Setup', selected: true })).toBeVisible();
    expect(screen.queryByLabelText('Terminal')).not.toBeInTheDocument();
  });

  it('filters paths, clears empty searches and moves keyboard focus to the selected module', async () => {
    const user = userEvent.setup();
    start();
    const input = screen.getByRole('searchbox');
    await user.type(input, 'no matches');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(input).toHaveFocus();
    await user.type(input, 'goported.com/react{ArrowDown}{Enter}');
    expect(window.location.hash).toBe('#module-reactcli');
    expect(screen.getByRole('button', { name: 'Hide versions for React CLI' })).toHaveFocus();
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go install');
  });

  it('opens Setup from its URL and supports tab keyboard navigation', async () => {
    const user = userEvent.setup();
    const fetcher = start('#setup');
    const setup = await screen.findByRole('tab', { name: 'Setup', selected: true });
    expect(screen.getByRole('searchbox')).toBeVisible();
    expect(screen.getByRole('link', { name: /Module index/ })).toHaveAttribute('href',
      'https://repository.goported.com/v1/modules');
    expect(screen.getByLabelText('One command')).toHaveTextContent('GOPROXY=https://repository.goported.com go mod download');
    expect(screen.getByLabelText('Save and verify')).toHaveTextContent(
      'go env -w GOPROXY=https://repository.goported.com,https://proxy.golang.org,direct');
    expect(screen.getByLabelText('Remove the saved override')).toHaveTextContent('go env -u GOPROXY');
    setup.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Modules', selected: true })).toHaveFocus();
    expect(window.location.hash).toBe('#modules');
    expect(screen.queryByText(/GOPROXY/)).not.toBeInTheDocument();
    await user.keyboard('{Home}');
    expect(setup).toHaveFocus();
    expect(window.location.hash).toBe('#setup');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Modules', selected: true })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(setup).toHaveFocus();
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository']);
  });

  it('preserves filters, selected module and pinned version through Setup and browser history', async () => {
    const user = userEvent.setup();
    const fetcher = start();
    await user.type(screen.getByRole('searchbox'), 'react');
    await user.click(screen.getByRole('combobox', { name: 'Original ecosystem' }));
    await user.click(screen.getByRole('option', { name: 'Go' }));
    await user.click(screen.getByRole('button', { name: 'Show versions for React CLI' }));
    await user.click(await screen.findByRole('combobox', { name: 'Version' }));
    await user.click(screen.getByRole('option', { name: 'v0.5.0' }));
    await user.click(screen.getByRole('link', { name: 'Open Setup' }));
    expect(window.location.hash).toBe('#setup');
    expect(screen.getByRole('tab', { name: 'Setup', selected: true })).toHaveFocus();
    window.history.replaceState(null, '', '/repository#module-reactcli');
    fireEvent.popState(window);
    expect(screen.getByRole('searchbox')).toHaveValue('react');
    expect(screen.getByRole('combobox', { name: 'Original ecosystem' })).toHaveTextContent('Go');
    expect(screen.getByLabelText('Terminal')).toHaveTextContent(/^go install goported\.com\/reactcli@v0\.5\.0$/);
    window.history.replaceState(null, '', '/repository#setup');
    fireEvent.popState(window);
    expect(screen.getByRole('tab', { name: 'Setup', selected: true })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Modules' }));
    expect(screen.getByRole('tab', { name: 'Modules' })).toHaveFocus();
    expect(window.location.hash).toBe('#module-reactcli');
    expect(screen.getByRole('searchbox')).toHaveValue('react');
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/repository', '/api/repository?module=reactcli']);
  });

  it('opens import paths from Setup and copies them without a version suffix', async () => {
    const user = userEvent.setup();
    const fetcher = start('');
    await user.keyboard('/');
    const input = screen.getByRole('searchbox');
    expect(input).toHaveFocus();
    await user.type(input, 'goported.com/express');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go get goported.com/express@v0.6.0');
    expect(window.location.hash).toBe('#module-express');
    await user.click(screen.getByRole('button', { name: 'Copy module path goported.com/express' }));
    expect(await navigator.clipboard.readText()).toBe('goported.com/express');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('finds descriptions without fetching versions, and clears a stale selection and URL', async () => {
    const user = userEvent.setup();
    const fetcher = start('');
    const input = screen.getByRole('searchbox');
    await user.type(input, 'web framework{Enter}');
    expect(await screen.findByText('1 of 3 modules')).toBeVisible();
    expect(fetcher).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Show versions for Express' }));
    expect(await screen.findByLabelText('Terminal')).toBeVisible();
    await user.clear(input);
    await user.type(input, 'registry-demo');
    expect(window.location.hash).toBe('#modules');
    expect(screen.queryByLabelText('Terminal')).toBeNull();
    window.history.replaceState(null, '', '/repository#module-express');
    fireEvent.popState(window);
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go get goported.com/express');
    expect(input).toHaveValue('');
  });

  it('rejects an unknown symbol scope and makes clearing it easy', async () => {
    const user = userEvent.setup();
    start('');
    await user.type(screen.getByRole('searchbox'), 'missing #Listen{Enter}');
    expect(await screen.findByText(/No module matches/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(screen.getByText('3 of 3 modules')).toBeVisible();
  });

  it('keeps the local catalog usable offline, offers retry, and avoids inventing versions', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ versions: [], latest: null }));
    start('express', fetcher);
    expect(await screen.findByRole('button', { name: 'Reload modules' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide versions for Express' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No published versions yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Terminal')).not.toBeInTheDocument();
  });
});
