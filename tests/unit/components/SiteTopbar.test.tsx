import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import SiteTopbar from '../../../app/SiteTopbar';
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('../../../src/api/graph', () => ({ search: lookup }));
describe('SiteTopbar', () => {
  it('keeps a search open during hydration and closes it on a route change', async () => {
    const { rerender } = render(<SiteTopbar active="home" pathname={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Search documentation' }));
    rerender(<SiteTopbar active="home" pathname="/" />);
    const dialog = screen.getByRole('dialog');
    const git = within(dialog).getByRole('link', { name: 'Git' });
    expect(git).toHaveAttribute('href', '/git');
    expect(git).not.toHaveAttribute('target');
    rerender(<SiteTopbar active="git" pathname="/git" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Git')).toHaveAttribute('aria-current', 'page');
  });

  it('opens the search dialog, finds libraries and exact symbols, and restores focus', async () => {
    lookup.mockResolvedValue({ hits: [{ id:'symbol',name:'New',library:'express',kind:'func',packageImportPath:'goported.com/express',anchor:'sym-New' }] });
    render(<SiteTopbar active="home" pathname="/" />);
    const trigger = screen.getByRole('button', { name: 'Search documentation' });
    await userEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'Go Repository' })).toHaveAttribute('href', '/repository');
    const input = within(dialog).getByRole('searchbox');
    expect(input).toHaveFocus();
    await userEvent.type(input, 'express');
    expect(await within(dialog).findByRole('link',{name:/New/})).toHaveAttribute('href','/lib/express#doc/goported.com%2Fexpress/sym-New');
    expect(within(dialog).getByRole('link',{name:/^Express/})).toHaveAttribute('href','/lib/express');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
