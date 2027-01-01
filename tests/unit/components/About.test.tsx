import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { About } from '../../../src/components/About';
import userEvent from '@testing-library/user-event';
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
    const body = screen.getByRole('table').querySelector('tbody');
    expect(body).not.toBeNull();
    // one row per library
    expect(within(body as HTMLElement).getAllByRole('row').length).toBe(LIBS.length);
    const names = within(body as HTMLElement).getAllByRole('rowheader').map(header => header.textContent);
    expect(names).toEqual(LIBS.map(lib => lib.name));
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
    await user.selectOptions(screen.getByLabelText('Filter by ecosystem'), 'Python');
    const search = screen.getByRole('searchbox', { name: 'Filter modules' });
    await user.type(search, 'numpy');
    expect(screen.getByRole('rowheader', { name: 'numpy' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 of ' + LIBS.length);
    await user.selectOptions(screen.getByLabelText('Filter by ecosystem'), 'Java');
    expect(screen.getByText(/No modules match/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByRole('status')).toHaveTextContent(LIBS.length + ' of ' + LIBS.length);
  });

  it('copies the published module path', async () => {
    const user = userEvent.setup();
    render(<About />);
    const express = LIBS.find(lib => lib.id === 'express')!;
    await user.click(screen.getByRole('button', { name: 'Copy ' + express.pkg }));
    expect(await navigator.clipboard.readText()).toBe(express.pkg);
  });
});
