import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SymbolResults from '../../../app/repository/SymbolResults';
import { search, type SearchResult } from '../../../src/api/graph';

vi.mock('../../../src/api/graph', () => ({ search: vi.fn() }));
const lookup = vi.mocked(search);
const hit = {
  id: 'goported.com/express#sym-Application.Listen', name: 'Application.Listen', kind: 'method',
  library: 'express', packageImportPath: 'goported.com/express', anchor: 'sym-Application.Listen',
  signature: '', doc: 'Listen starts the server.\n\nDetails on timeouts.', score: 1,
} as const;

describe('Repository symbol search', () => {
  beforeEach(() => { lookup.mockReset(); });

  it('links directly to the API declaration and shows one paragraph without a second form', async () => {
    lookup.mockResolvedValue({ backend: 'd1', hits: [hit] });
    const { container } = render(<SymbolResults query=" Listen " />);
    expect(screen.getByRole('status')).toHaveTextContent('Searching');
    expect(await screen.findByRole('link', { name: 'Application.Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress/sym-Application.Listen',
    );
    expect(lookup).toHaveBeenCalledExactlyOnceWith('Listen', 12);
    expect(screen.getByRole('article')).toHaveTextContent('Listen starts the server.');
    expect(screen.getByRole('article')).toHaveTextContent('Method');
    expect(screen.queryByText(/Details on timeouts/)).toBeNull();
    expect(container.querySelector('form, input, [role="tab"]')).toBeNull();
  });

  it('uses the repository key for the index and the library slug for package links', async () => {
    lookup.mockResolvedValue({ backend: 'fallback', hits: [{
      ...hit, name: 'adapter', kind: 'package', library: 'socket.io',
      packageImportPath: 'goported.com/socketio/adapter', anchor: '', doc: '',
    }] });
    render(<SymbolResults query="adapter" library="socketio" />);
    expect(await screen.findByRole('link', { name: 'adapter' })).toHaveAttribute(
      'href', '/lib/socketio#doc/goported.com%2Fsocketio%2Fadapter',
    );
    expect(lookup).toHaveBeenCalledExactlyOnceWith('adapter', 12, 'socket.io');
    expect(screen.getByRole('status')).toHaveTextContent('live index is unavailable');
    expect(screen.getByRole('article')).toHaveTextContent('Package');
  });

  it('skips blank and superseded queries and ignores late responses', async () => {
    let finish!: (data: SearchResult) => void;
    lookup.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ backend: 'memory', hits: [] });
    const view = render(<SymbolResults query=" " />);
    view.rerender(<SymbolResults query="Lis" />);
    view.rerender(<SymbolResults query="Listen" />);
    await waitFor(() => expect(lookup).toHaveBeenCalledExactlyOnceWith('Listen', 12));
    view.rerender(<SymbolResults query="missing" />);
    expect(await screen.findByText(/No matching symbols/)).toBeVisible();
    await act(async () => finish({ backend: 'd1', hits: [hit] }));
    expect(screen.queryByRole('article')).toBeNull();
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('allows retrying the same scoped query after a failed request', async () => {
    lookup.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ backend: 'd1', hits: [hit] });
    render(<SymbolResults query="Listen" library="express" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Application.Listen' })).toBeVisible();
    expect(lookup).toHaveBeenLastCalledWith('Listen', 12, 'express');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
