import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { GitMarkdown } from '../../../app/git/GitMarkdown';

function preview(text: string) {
  const linkFor = vi.fn((path: string, directory: boolean) =>
    '/git#repo-express?view=' + (directory ? 'tree' : 'file') + '&path=' + encodeURIComponent(path) + '&ref=main');
  render(<GitMarkdown text={text} path="docs/Guide.md" linkFor={linkFor} />);
  return linkFor;
}

describe('Git Markdown', () => {
  it('renders formatted headings, GFM lists, quotations, and scrollable tables', () => {
    preview('# **Go** basics\n\n## Install\n\n- [x] Ready\n- [ ] Next\n\n> Note\n\n| Type | Code |\n|---|---|\n| Greeting | `Hello` |');
    expect(screen.getByRole('heading', { level: 2, name: 'Go basics' })).toHaveAttribute('id', 'git-md-go-basics');
    expect(screen.getByRole('heading', { level: 3, name: 'Install' })).toBeVisible();
    expect(screen.getAllByRole('checkbox')[0]).toBeChecked();
    expect(screen.getAllByRole('checkbox')[1]).toBeDisabled();
    expect(screen.getByText('Note').closest('blockquote')).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Markdown table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(within(region).getByRole('cell', { name: 'Hello' })).toBeVisible();
  });

  it('resolves local files, folders and heading links within the Git route', () => {
    preview('[here](#install) [other](../README.md#quick-start) [subdir](./src/) [root](/go.mod) [space](A%20B.md)\n\n## Install\n## Install');
    const url = (label: string) => screen.getByRole('link', { name: label }).getAttribute('href');
    expect(url('here')).toBe('/git#repo-express?view=file&path=docs%2FGuide.md&ref=main&section=install');
    expect(url('other')).toContain('path=README.md&ref=main&section=quick-start');
    expect(url('subdir')).toContain('view=tree&path=docs%2Fsrc');
    expect(url('root')).toContain('view=file&path=go.mod');
    expect(url('space')).toContain('path=docs%2FA%20B.md');
    expect(screen.getAllByRole('heading').map(el => el.id)).toEqual(['git-md-install', 'git-md-install-1']);
  });

  it('focuses the target heading for direct links and fragment navigation', async () => {
    const original = window.location.href;
    try {
      window.history.replaceState(null, '', '/git#repo-express?view=file&path=docs%2FGuide.md&section=install');
      preview('## Install\n\n## Usage');
      await waitFor(() => expect(screen.getByText('Install')).toHaveFocus());
      window.history.replaceState(null, '', '/git#repo-express?view=file&path=docs%2FGuide.md&section=usage');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      await waitFor(() => expect(screen.getByText('Usage')).toHaveFocus());
    } finally {
      window.history.replaceState(null, '', original);
    }
  });

  it('does not fetch images or turn raw HTML, unsafe schemes or paths outside the repository into links', () => {
    const resolve = preview('<script>alert(1)</script>\n\n![build](https://example.org/tracker.svg)\n\n' +
      '[unsafe](javascript:alert) [offsite](//other.invalid) [escape](../../outside) [plain](http://example.org) [docs](https://go.dev/doc/)');
    expect(screen.getByText('build')).toBeVisible();
    expect(document.querySelector('img,script')).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://go.dev/doc/');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('provides copyable Go and plain-text fallback blocks', () => {
    const fence = '```';
    preview(fence + 'go\npackage main\n' + fence + '\n\n' + fence + 'custom\nvalue\n' + fence);
    expect(screen.getByLabelText('Go')).toHaveTextContent('package main');
    expect(screen.getByLabelText('custom')).toHaveTextContent('value');
    expect(screen.getAllByRole('button', { name: 'Copy' })).toHaveLength(2);
  });
});
