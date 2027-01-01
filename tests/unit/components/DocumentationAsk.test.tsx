import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DocumentationAsk } from '../../../src/components/DocumentationAsk';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('../../../src/api/graph', () => ({ search: lookup }));

describe('DocumentationAsk', () => {
  it('searches without a model and links to the exact package and symbol', async () => {
    lookup.mockResolvedValue({ backend: 'memory', hits: [{
      id: 's1', library: 'express', kind: 'func', name: 'Listen',
      packageImportPath: 'github.com/malcolmston/express/router',
      signature: 'func Listen()', doc: 'Starts a server.', anchor: 'sym-Listen', score: 1,
    }] });
    render(<DocumentationAsk />);
    await userEvent.type(screen.getByRole('searchbox'), 'listen');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(lookup).toHaveBeenCalledWith('listen', 12);
    expect(await screen.findByRole('link', { name: 'Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/github.com%2Fmalcolmston%2Fexpress%2Frouter/sym-Listen',
    );
    expect(screen.getByText('Starts a server.')).toBeInTheDocument();
  });
  it('shows a useful empty state', async () => {
    lookup.mockResolvedValue({ backend: 'memory', hits: [] });
    render(<DocumentationAsk />);
    await userEvent.click(screen.getByRole('button', { name: 'WebSocket' }));
    expect(await screen.findByText('No matching symbols')).toBeInTheDocument();
  });
});
