import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DocumentationAsk } from '../../../src/components/DocumentationAsk';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('../../../src/api/graph', () => ({ search: lookup }));

describe('DocumentationAsk', () => {
  it('searches without a model and links to the exact package and symbol', async () => {
    lookup.mockResolvedValue({ backend: 'memory', hits: [{
      id: 's1', library: 'express', kind: 'func', name: 'Listen',
      packageImportPath: 'goported.com/express/router',
      signature: 'func Listen()', doc: 'Starts a server.', anchor: 'sym-Listen', score: 1,
    }] });
    render(<DocumentationAsk />);
    await userEvent.type(screen.getByRole('searchbox'), 'listen');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(lookup).toHaveBeenCalledWith('listen', 12);
    expect(await screen.findByRole('link', { name: 'Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress%2Frouter/sym-Listen',
    );
    expect(screen.getByText('Starts a server.')).toBeInTheDocument();
  });
  it('shows a useful empty state', async () => {
    lookup.mockResolvedValue({ backend: 'memory', hits: [] });
    render(<DocumentationAsk />);
    await userEvent.click(screen.getByRole('button', { name: 'WebSocket' }));
    expect(await screen.findByText('No matching symbols')).toBeInTheDocument();
  });

  it('filters by symbol kind, expands descriptions and clears results', async () => {
    const user = userEvent.setup();
    const common = { library: 'express', packageImportPath: 'goported.com/express', score: 1 };
    lookup.mockResolvedValueOnce({ backend: 'memory', hits: [
      { ...common, id: 'a', name: 'Handler', kind: 'type', anchor: 'sym-Handler', doc: 'Details. '.repeat(45) + 'End.' },
      { ...common, id: 'b', name: 'New', kind: 'func', anchor: 'sym-New', signature: 'func New() *Application' },
    ] });
    const { container } = render(<DocumentationAsk />);
    await user.type(screen.getByRole('searchbox'), 'express{Enter}');
    await waitFor(() => expect(container.querySelector('.answer-hit .ace_keyword')).toBeInTheDocument());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter results by kind' }), 'type');
    expect(screen.queryByRole('link', { name: 'New' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Read more' }));
    expect(screen.getByText(/End\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'Handler' })).not.toBeInTheDocument();
  });

  it('retries a failed request without losing the submitted query', async () => {
    lookup.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ backend: 'memory', hits: [] });
    render(<DocumentationAsk />);
    await userEvent.click(screen.getByRole('button', { name: 'WebSocket' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(lookup).toHaveBeenLastCalledWith('WebSocket', 12);
    expect(await screen.findByText('No matching symbols')).toBeInTheDocument();
  });
});
