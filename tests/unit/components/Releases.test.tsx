import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Releases } from '../../../src/components/Releases';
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
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/versions?repo=express', undefined);
  });

  it('renders the heading and a release block for every separately released library plus the meta repo', () => {
    const { container } = render(<Releases />);
    expect(screen.getByRole('heading', { level: 2, name: /Releases/ })).toBeInTheDocument();
    // One LibReleases block per library, plus the aggregate malcolmston/go entry.
    expect(container.querySelectorAll('.rel-lib').length).toBe(LIBS.filter((l) => !l.inRepo).length + 1);
    expect(screen.getByRole('heading', { name: 'malcolmston/go' })).toBeInTheDocument();
  });
});
