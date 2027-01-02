import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { search, type SearchResult } from '../../../src/api/graph';
import { InlineDocs } from '../../../src/components/InlineDocs';

vi.mock('../../../src/api/graph', () => ({ search: vi.fn() }));
const lookup = vi.mocked(search);
const listen = {
  id: 'goported.com/express#sym-Application.Listen', library: 'express', kind: 'method',
  packageImportPath: 'goported.com/express', name: 'Application.Listen',
  signature: 'func (app *Application) Listen(addr string) error',
  doc: 'Listen binds to the given address.\n\nLonger details.', anchor: 'sym-Application.Listen', score: 1,
} as const;

describe('InlineDocs', () => {
  beforeEach(() => { lookup.mockReset(); });

  it('returns scoped API links and Ace signatures inline without another search form', async () => {
    lookup.mockResolvedValue({ backend: 'd1', hits: [listen] });
    const { container } = render(<InlineDocs query="  Listen " library="express" />);
    expect(screen.getByRole('status')).toHaveTextContent('Searching');
    expect(await screen.findByRole('link', { name: 'Application.Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress/sym-Application.Listen',
    );
    expect(lookup).toHaveBeenCalledWith('Listen', 6, 'express');
    expect(screen.getByText('Listen binds to the given address.')).toBeVisible();
    expect(screen.queryByText(/Longer details/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Read more' }));
    expect(screen.getByText(/Longer details/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText(/Longer details/)).toBeNull();
    expect(screen.getByLabelText('Go signature')).toHaveTextContent(listen.signature);
    await waitFor(() => expect(container.querySelector('.ace_keyword')).toBeInTheDocument());
    expect(container.querySelector('form, input, [role="tab"]')).toBeNull();
  });

  it('discloses a long paragraph independently and leaves short descriptions compact', async () => {
    const user = userEvent.setup();
    const doc = 'Listen accepts a server address. '.repeat(10) + 'The port is required.';
    lookup.mockResolvedValue({ backend: 'd1', hits: [
      { ...listen, doc },
      { ...listen, id: 'short', name: 'Close', doc: 'Close stops the server.' },
    ] });
    render(<InlineDocs query="server" />);
    const button = await screen.findByRole('button', { name: 'Read more' });
    const text = document.getElementById(button.getAttribute('aria-controls')!);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(text).toHaveTextContent(/…$/);
    expect(screen.getByText('Close stops the server.')).toBeVisible();
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(text).toHaveTextContent(doc);
    await user.keyboard('{Enter}');
    expect(button).toHaveTextContent('Read more');
    expect(text).not.toHaveTextContent('The port is required.');
  });

  it('links to nested packages without a trailing symbol and preserves the socket.io slug', async () => {
    lookup.mockResolvedValue({ backend: 'd1', hits: [{
      ...listen, kind: 'package', name: 'adapter', library: 'socket.io',
      packageImportPath: 'goported.com/socket.io/adapter', doc: '', signature: '', anchor: '',
    }] });
    render(<InlineDocs query="adapter" />);
    expect(await screen.findByRole('link', { name: 'adapter' })).toHaveAttribute(
      'href', '/lib/socketio#doc/goported.com%2Fsocket.io%2Fadapter',
    );
    expect(lookup).toHaveBeenCalledWith('adapter', 6);
    expect(screen.queryByLabelText('Go signature')).toBeNull();
  });

  it('limits the initial answer and keeps long declarations available', async () => {
    const user = userEvent.setup();
    const hits = [1, 2, 3, 4].map(i => ({ ...listen, id: String(i), name: 'Listen' + i, signature: 'type T struct {\n' + '\tValue string\n'.repeat(7) + '}' }));
    lookup.mockResolvedValue({ backend: 'memory', hits });
    render(<InlineDocs query="Listen" />);
    const more = await screen.findByRole('button', { name: 'Show 1 more match' });
    expect(screen.getAllByRole('article')).toHaveLength(3);
    await user.click(more);
    expect(screen.getAllByRole('article')).toHaveLength(4);
    expect(screen.getAllByLabelText('Go signature')[3]).not.toBeVisible();
    await user.click(screen.getAllByText('Show full declaration')[3]);
    expect(screen.getAllByLabelText('Go signature')[3]).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Show fewer matches' }));
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('gives an actionable empty answer and skips whitespace lookups', async () => {
    lookup.mockResolvedValue({ backend: 'd1', hits: [] });
    const view = render(<InlineDocs query="   " />);
    expect(lookup).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(/function, type or package/);
    view.rerender(<InlineDocs query="missing" library="socket.io" />);
    expect(await screen.findByRole('link', { name: 'Browse the API' })).toHaveAttribute('href', '/lib/socketio#api');
    expect(screen.getByRole('status')).toHaveTextContent('No matching symbols in socket.io');
  });

  it('retries a failed lookup with its original query and scope', async () => {
    lookup.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ backend: 'd1', hits: [listen] });
    render(<InlineDocs query="Listen" library="express" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: listen.name })).toBeVisible();
    expect(lookup).toHaveBeenNthCalledWith(2, 'Listen', 6, 'express');
  });

  it('ignores slow responses after a scope change and keeps the same result during streaming renders', async () => {
    let finish!: (result: SearchResult) => void;
    lookup.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ backend: 'fallback', hits: [] });
    const view = render(<InlineDocs query="Listen" library="express" />);
    view.rerender(<InlineDocs query="Listen" library="decimal" />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
    await act(async () => finish({ backend: 'd1', hits: [listen] }));
    view.rerender(<InlineDocs query="Listen" library="decimal" />);
    expect(screen.queryByRole('link', { name: listen.name })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('No matching symbols in decimal');
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
