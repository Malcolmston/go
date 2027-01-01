import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Home } from '../../../src/components/Home';
import { LIBS } from '../../../src/data';
import { ecosystemOf } from '../../../src/components/EcosystemIcon';

describe('Home', () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}));
  });

  it('renders the hero heading and one card per library', () => {
    const { container } = render(<Home go={() => {}} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/reimagined/i);
    expect(screen.getByRole('heading', { name: 'Pick a library' })).toBeInTheDocument();
    expect(container.querySelectorAll('.card.lib').length).toBe(LIBS.length);
  });

  it('links to the how-to route from the get-started CTA', () => {
    // The CTA is now a Next <Link> (App Router) rather than a go() callback, so
    // assert it points at the /howto route instead of a hash-tab navigation.
    render(<Home go={() => {}} />);
    expect(screen.getByRole('link', { name: /Get started/ })).toHaveAttribute('href', '/howto');
  });

  it('opens a library when its card is clicked', async () => {
    const go = vi.fn();
    const { container } = render(<Home go={go} />);
    await userEvent.click(container.querySelector('.card.lib') as HTMLElement);
    expect(go).toHaveBeenCalledWith(LIBS[0].id);
  });

  it('reports the real library count in the stat bento', () => {
    // The count used to be hard-coded (33) and drifted from LIBS (38).
    const { container } = render(<Home go={() => {}} />);
    const stat = Array.from(container.querySelectorAll('.stat')).find((s) =>
      s.textContent?.includes('Go libraries'),
    );
    expect(stat).toBeDefined();
    expect(stat!.querySelector('b')?.textContent).toBe(String(LIBS.length));
    expect(container.querySelectorAll('.card.lib').length).toBe(LIBS.length);
  });

  it('uses measured catalog totals rather than hard-coded claims', () => {
    render(<Home go={() => {}} stats={{ packages: 670, symbols: 33121, parityReports: 54 }} />);
    expect(screen.getByText('670')).toBeInTheDocument();
    expect(screen.getByText('33,121')).toBeInTheDocument();
    expect(screen.getByText('54')).toBeInTheDocument();
  });

  it('includes the four previously missing modules', () => {
    expect(LIBS.map((lib) => lib.id)).toEqual(expect.arrayContaining(['sequelize', 'd3', 'react', 'reactcli']));
  });

  it('filters the catalog by library name and resets when cleared', async () => {
    const { container } = render(<Home go={() => {}} />);
    const search = screen.getByRole('searchbox', { name: 'Search libraries' });
    await userEvent.type(search, 'Sequelize');
    expect(container.querySelectorAll('.card.lib')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Sequelize/ })).toBeInTheDocument();
    await userEvent.clear(search);
    expect(container.querySelectorAll('.card.lib')).toHaveLength(LIBS.length);
  });

  it('filters by the upstream ecosystem without altering the catalog', async () => {
    const { container } = render(<Home go={() => {}} />);
    const python = screen.getByRole('button', { name: 'Python' });
    expect(python.querySelector('.fa-python')).not.toBeNull();
    await userEvent.click(python);
    expect(container.querySelectorAll('.card.lib')).toHaveLength(LIBS.filter(l => ecosystemOf(l) === 'Python').length);
    await userEvent.click(screen.getByRole('button', { name: 'All ecosystems' }));
    expect(container.querySelectorAll('.card.lib')).toHaveLength(LIBS.length);
  });

  it('makes every library card keyboard-reachable', () => {
    render(<Home go={() => {}} />);
    // Real links support keyboard navigation and opening in a new tab.
    expect(screen.getAllByRole('link').filter(link => link.classList.contains('lib'))).toHaveLength(LIBS.length);
  });
});
