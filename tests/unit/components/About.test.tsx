import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { About } from '../../../src/components/About';
import userEvent from '@testing-library/user-event';
import { ecosystemOf } from '../../../src/libraryOrigins';
import { LIBS } from '../../../src/data';

describe('About', () => {
  it('renders the about heading and the library summary table', () => {
    const { container } = render(<About />);
    expect(container.querySelector('#view-about')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'About' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Library' })).toBeInTheDocument();
    // Each library is a row header (th scope="row") linking to its page.
    expect(screen.getByRole('rowheader', { name: 'Express' })).toBeInTheDocument();
  });

  it('lists every library, not just a hand-picked few', () => {
    render(<About />);
    const groups = screen.getByRole('table').querySelectorAll('tbody');
    expect(groups.length).toBe(new Set(LIBS.map(ecosystemOf)).size);
    expect(screen.getAllByRole('rowheader')).toHaveLength(LIBS.length);
    for (const body of groups) {
      const names = within(body).getAllByRole('rowheader').map(header => header.textContent);
      expect(names).toEqual(LIBS.filter(lib => ecosystemOf(lib) === body.dataset.origin).map(lib => lib.name));
    }
  });

  it('links each library row to its route', () => {
    render(<About />);
    for (const lib of LIBS.slice(0, 5)) {
      expect(screen.getByRole('link', { name: lib.name })).toHaveAttribute('href', `/lib/${lib.id}`);
    }
  });

  it('marks chalk as a library with a third-party dependency', () => {
    render(<About />);
    const rows = screen.getAllByRole('row');
    const chalkRow = rows.find((r) => within(r).queryByRole('rowheader', { name: 'chalk' }));
    expect(chalkRow).toBeDefined();
    expect(within(chalkRow as HTMLElement).getByText('x/term')).toBeInTheDocument();
  });

  it('labels each library with the ecosystem it ports from', () => {
    render(<About />);
    const rows = screen.getAllByRole('row');
    const streamlit = rows.find((r) => within(r).queryByRole('rowheader', { name: 'Streamlit' }));
    expect(streamlit).toBeDefined();
    expect(within(streamlit as HTMLElement).getByText('Python')).toBeInTheDocument();
  });

  it('combines ecosystem and module filters and resets an empty result', async () => {
    const user = userEvent.setup();
    render(<About />);
    const menu = screen.getByRole('combobox', { name: 'Filter by ecosystem' });
    await user.click(menu);
    await user.click(screen.getByRole('option', { name: 'Python' }));
    expect(menu).toHaveFocus();
    const search = screen.getByRole('searchbox', { name: 'Filter modules' });
    await user.type(search, 'numpy');
    expect(screen.getByRole('rowheader', { name: 'numpy' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 of ' + LIBS.length);
    await user.click(menu);
    expect(screen.getByRole('option', { name: 'Python' })).toHaveTextContent('Python1');
    const java = screen.getByRole('option', { name: 'Java' });
    expect(java).toHaveTextContent('Java0');
    await user.click(java);
    expect(screen.getByText(/No modules match/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByRole('status')).toHaveTextContent(LIBS.length + ' of ' + LIBS.length);
  });

  it('uses a custom ecosystem menu with typeahead, cancellation and outside dismissal', async () => {
    const user = userEvent.setup();
    const { container } = render(<About />);
    expect(container.querySelector('select, option')).toBeNull();
    const menu = screen.getByRole('combobox', { name: 'Filter by ecosystem' });
    menu.focus();
    await user.keyboard('py');
    const python = screen.getByRole('option', { name: 'Python' });
    expect(menu).toHaveAttribute('aria-activedescendant', python.id);
    await user.keyboard('{Enter}');
    expect(menu).toHaveTextContent('Python');
    expect(screen.queryByRole('rowheader', { name: 'Express' })).toBeNull();
    await user.keyboard('{Home}{Escape}');
    expect(menu).toHaveTextContent('Python');
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await user.click(menu);
    await user.click(screen.getByRole('searchbox'));
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(menu).toHaveTextContent('All ecosystems');
  });

  it('copies the published module path', async () => {
    const user = userEvent.setup();
    render(<About />);
    const express = LIBS.find(lib => lib.id === 'express')!;
    await user.click(screen.getByRole('button', { name: 'Copy ' + express.pkg }));
    expect(await navigator.clipboard.readText()).toBe(express.pkg);
  });
});
