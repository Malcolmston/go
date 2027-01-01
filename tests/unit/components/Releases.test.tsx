import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Releases } from '../../../src/components/Releases';
import { ReleaseMenu } from '../../../src/components/ReleaseMenu';
import { LIBS } from '../../../src/data';

describe('Releases', () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve([]) });
  });

  it('loads only the selected repository and distinguishes unavailable data from no releases', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ releases: [], unavailable: true }) });
    global.fetch = fetchMock;
    render(<Releases />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Load release history for Express' }));
    expect(await screen.findByText(/Couldn't load releases/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/versions?repo=express', undefined);
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://api.github.com/repos/malcolmston/express/releases?per_page=8', expect.anything());
  });

  it('recovers an unavailable history using the selected public GitHub repository', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ releases: [], unavailable: true }))
      .mockResolvedValueOnce(Response.json([{ id: 1, tag_name: 'v1', body: 'Public release notes' }]));
    global.fetch = fetchMock;
    render(<Releases />);
    fireEvent.click(screen.getByRole('button', { name: 'Load release history for Express' }));
    expect(await screen.findByText('Public release notes')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders the heading and a release block for every separately released library plus the meta repo', () => {
    const { container } = render(<Releases />);
    expect(screen.getByRole('heading', { level: 2, name: /Releases/ })).toBeInTheDocument();
    // One LibReleases block per library, plus the aggregate malcolmston/go entry.
    expect(container.querySelectorAll('.rel-lib').length).toBe(LIBS.filter((l) => !l.inRepo).length + 1);
    expect(screen.getByRole('heading', { name: 'malcolmston/go' })).toBeInTheDocument();
  });

  it('filters by ecosystem with custom options, dismisses outside and resets both menus', () => {
    const { container } = render(<Releases />);
    expect(container.querySelector('select, option')).toBeNull();
    const ecosystem = screen.getByRole('combobox', { name: 'Original ecosystem' });
    const sort = screen.getByRole('combobox', { name: 'Sort' });
    fireEvent.click(ecosystem);
    expect(screen.getByRole('listbox')).toHaveAttribute('id', ecosystem.getAttribute('aria-controls'));
    fireEvent.click(screen.getByRole('option', { name: 'Collection' }));
    expect(container.querySelectorAll('.rel-lib')).toHaveLength(1);
    expect(ecosystem).toHaveFocus();
    fireEvent.click(sort);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.click(sort);
    fireEvent.click(screen.getByRole('option', { name: 'Name A–Z' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(ecosystem).toHaveTextContent('All ecosystems');
    expect(sort).toHaveTextContent('Collection order');
    expect(container.querySelectorAll('.rel-lib')).toHaveLength(LIBS.filter(l => !l.inRepo).length + 1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows a distinct ecosystem mark in every option and on the selected trigger', () => {
    render(<Releases />);
    const eco = screen.getByRole('combobox', { name: 'Original ecosystem' });
    fireEvent.click(eco);
    const icons = screen.getAllByRole('option').map(row => row.querySelector('[data-ecosystem]')?.getAttribute('data-ecosystem'));
    expect(icons).not.toContain(undefined);
    expect(new Set(icons).size).toBe(icons.length);
    expect(icons).toEqual(expect.arrayContaining(['node-js', 'python', 'golang', 'c', 'rust', 'ruby', 'java', 'elixir', 'collection', 'khronos']));
    fireEvent.click(screen.getByRole('option', { name: 'Python' }));
    expect(eco.querySelector('[data-ecosystem="python"]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('heading', { name: 'numpy' })).toBeInTheDocument();
  });

  it('supports a disabled action menu with no preselected option', () => {
    const change = vi.fn();
    const props = { label: 'Jump', placeholder: 'Jump to function', options: [{ value: '2', label: 'main' }], value: '', onChange: change };
    const { rerender } = render(<ReleaseMenu {...props} disabled hideLabel />);
    const trigger = screen.getByRole('combobox', { name: 'Jump' });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent('Jump to function');
    rerender(<ReleaseMenu {...props} hideLabel />);
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(change).toHaveBeenCalledWith('2');
    expect(trigger).toHaveTextContent('Jump to function');
  });

  it('previews a keyboard choice, commits on Enter, and cancels on Escape or Tab', () => {
    const { container } = render(<Releases />);
    const sort = screen.getByRole('combobox', { name: 'Sort' });
    const press = (key: string) => fireEvent.keyDown(sort, { key });
    sort.focus();
    press('n');
    expect(screen.getByRole('option', { name: 'Name A–Z' })).toHaveAttribute('id', sort.getAttribute('aria-activedescendant'));
    press('ArrowDown');
    press('Enter');
    expect(sort).toHaveTextContent('Name Z–A');
    const names = Array.from(container.querySelectorAll('.rel-line h3'), item => item.textContent || '');
    expect(names).toEqual([...names].sort((a, b) => b.localeCompare(a, 'en')));
    for (const key of ['Escape', 'Tab']) {
      press(' ');
      press('Home');
      press(key);
      expect(sort).toHaveAttribute('aria-expanded', 'false');
      expect(sort).toHaveTextContent('Name Z–A');
    }
  });

  it('uses custom release toggles and retains the loaded notes when reopening history', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ releases: [
      { id: 2, tag_name: 'v2', body: 'Second release' },
      { id: 1, tag_name: 'v1', body: 'First release' },
    ] }) });
    const { container } = render(<Releases />);
    const history = screen.getByRole('button', { name: 'Load release history for Express' });
    fireEvent.click(history);
    expect(await screen.findByText('Second release')).toBeVisible();
    expect(container.querySelector('details, summary')).toBeNull();
    const older = screen.getByRole('button', { name: 'v1' });
    expect(older).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(older);
    expect(screen.getByText('First release')).toBeVisible();
    fireEvent.click(history);
    expect(screen.getByText('First release')).not.toBeVisible();
    fireEvent.click(history);
    expect(screen.getByText('First release')).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
