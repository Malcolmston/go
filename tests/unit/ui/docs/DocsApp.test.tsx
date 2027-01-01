import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocsApp } from 'go-ui';
import type { DocIndex } from 'go-ui';
import sampleJson from '../../../../ui/src/docs/sample.doc.json';

const sample = sampleJson as unknown as DocIndex;

afterEach(() => {
  window.location.hash = '';
});

describe('DocsApp', () => {
  it('renders the sidebar and the first package by default', () => {
    render(<DocsApp index={sample} />);
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /package express/ })).toBeInTheDocument();
  });

  it('selects a package from the hash route (#pkg/<importPath>)', async () => {
    window.location.hash = '#pkg/goported.com/express/middleware';
    render(<DocsApp index={sample} />);
    await act(async () => {
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: /package middleware/ })).toBeInTheDocument();
  });

  it('updates the hash when a package is chosen in the nav', async () => {
    render(<DocsApp index={sample} />);
    await userEvent.click(screen.getByText('middleware'));
    expect(window.location.hash).toBe('#pkg/goported.com/express/middleware');
    expect(screen.getByRole('heading', { level: 1, name: /package middleware/ })).toBeInTheDocument();
  });

  it('fetches doc.json from a url when no index is given', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => sample });
    vi.stubGlobal('fetch', fetchMock);
    render(<DocsApp url="/doc.json" />);
    expect(await screen.findByRole('heading', { level: 1, name: /package express/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/doc.json');
  });

  it('shows an error message when the fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    render(<DocsApp url="/missing.json" />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Failed to load/));
  });

  it('renders an empty state — not a spinner — when given neither index nor url', () => {
    render(<DocsApp />);
    expect(screen.getByText('No documentation available.')).toBeInTheDocument();
  });

  it('renders an empty state for a doc index with no packages', () => {
    render(<DocsApp index={{ module: 'github.com/x/y', packages: [] }} />);
    expect(screen.getAllByText('No packages.').length).toBeGreaterThan(0);
    expect(screen.getByText('github.com/x/y')).toBeInTheDocument();
  });

  it('does not crash on a malformed doc index (missing/!array packages)', () => {
    const bad = { module: 'github.com/x/y' } as unknown as DocIndex;
    expect(() => render(<DocsApp index={bad} />)).not.toThrow();
    expect(screen.getAllByText('No packages.').length).toBeGreaterThan(0);
  });

  it('errors rather than hanging when the fetched JSON is not an object', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => null }));
    render(<DocsApp url="/doc.json" />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/malformed/));
  });

  it('renders the sidebar "Packages" title exactly once', () => {
    render(<DocsApp index={sample} />);
    expect(screen.getAllByText('Packages')).toHaveLength(1);
  });

  it('toggles the Index panel from the header nav', async () => {
    render(<DocsApp index={sample} />);
    const indexLink = screen.getByRole('link', { name: 'Index' });
    expect(indexLink).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(indexLink);
    expect(indexLink).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('gd-index-panel')).toBeTruthy();
  });

  it('toggles the Help panel and closes the Index panel', async () => {
    render(<DocsApp index={sample} />);
    await userEvent.click(screen.getByRole('link', { name: 'Index' }));
    await userEvent.click(screen.getByRole('link', { name: 'Help' }));
    expect(document.getElementById('gd-index-panel')).toBeNull();
    expect(document.getElementById('gd-help-panel')).toBeTruthy();
  });

  it('exposes a labelled breadcrumb showing module › package', () => {
    render(<DocsApp index={sample} />);
    const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(crumb).toHaveTextContent(sample.module);
    expect(crumb).toHaveTextContent('express');
  });
});

describe('DocsApp inside a library tab', () => {
  const middleware = '#doc/' + encodeURIComponent(sample.packages[1].importPath);

  it('uses the host navigation and keeps the reference directly in the tab', () => {
    render(<DocsApp embedded index={sample} />);
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Search symbols and packages' })).toBeInTheDocument();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(document.querySelector('.gd-picker, .gd-package-name, .gd-tools select')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Package sections' })).toHaveTextContent('Functions');
    expect(screen.getByText('More package documentation')).toBeInTheDocument();
  });

  it('finds a package through the unified search and keeps links qualified by import path', async () => {
    const user = userEvent.setup();
    render(<DocsApp embedded index={sample} />);
    const field = screen.getByRole('combobox');
    await user.type(field, 'middle{Enter}');
    expect(await screen.findByRole('link', { name: 'Gzip' })).toHaveAttribute('href', middleware + '/sym-Gzip');
    expect(window.location.hash).toBe(middleware);
    expect(screen.getByRole('link', { name: 'Functions' })).toHaveAttribute('href', middleware + '/api-functions');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    await user.click(screen.getByRole('link', { name: 'Back to main package' }));
    expect(await screen.findByRole('link', { name: 'Static' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#api');
  });

  it('opens a symbol from search and restores the default package on #api', async () => {
    const user = userEvent.setup();
    render(<DocsApp embedded index={sample} />);
    await user.type(screen.getByRole('combobox'), 'Gzip{Enter}');
    expect(await screen.findByRole('heading', { name: 'func Gzip' })).toHaveAttribute('id', 'sym-Gzip');
    expect(window.location.hash).toBe(middleware + '/sym-Gzip');
    await act(async () => {
      window.location.hash = '#api';
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(screen.getByRole('link', { name: 'Static' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back to main package' })).toBeNull();
  });

  it('opens a nested symbol deep link and respects symbol filters when searching package names', async () => {
    const user = userEvent.setup();
    window.location.hash = middleware + '/sym-Gzip';
    render(<DocsApp embedded index={sample} />);
    expect(await screen.findByRole('heading', { name: 'func Gzip' })).toBeInTheDocument();
    await user.type(screen.getByRole('combobox'), 'middleware');
    expect(screen.getByLabelText('package')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /function/ }));
    expect(screen.queryByLabelText('package')).toBeNull();
    expect(screen.getByLabelText('function')).toBeVisible();
  });

  it('finds packages with no exports by exact path without a separate picker', async () => {
    const empty = { ...sample.packages[1], importPath: sample.module + '/nested/empty', name: '',
      synopsis: '', doc: '', funcs: [], types: [], vars: [], consts: [], examples: [] };
    render(<DocsApp embedded index={{ ...sample, packages: [...sample.packages, empty] }} />);
    await userEvent.type(screen.getByRole('combobox'), empty.importPath + '{Enter}');
    expect(await screen.findByText(/no documented exports/i)).toBeVisible();
    expect(window.location.hash).toBe('#doc/' + encodeURIComponent(empty.importPath));
  });

  it('retries a failed fetch and removes the package switcher for a single package', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...sample, packages: [sample.packages[0]] }) });
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(<DocsApp embedded url="/doc.json" />);
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not load');
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('link', { name: 'Static' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Package express/ })).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
