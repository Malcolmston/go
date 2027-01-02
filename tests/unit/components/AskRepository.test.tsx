import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AskRepository, RepositoryLookup } from '../../../src/components/AskRepository';
import { LIBS } from '../../../src/data';

afterEach(() => vi.unstubAllGlobals());
const express = LIBS.find(lib => lib.id === 'express')!;

describe('Ask repository cards', () => {
  it('renders local destinations, a copyable installation and expandable clone command', async () => {
    const user = userEvent.setup();
    render(<AskRepository output={{
      found: true, library: 'express', latest: 'v1.2.3', packageCount: 1, symbolCount: 2345,
      url: 'https://example.org', gitUrl: '#unknown', clone: 'private', install: 'something else',
    }} />);
    const card = screen.getByRole('article', { name: 'Express repository' });
    expect(card).toHaveTextContent('1 package');
    expect(card).toHaveTextContent('2,345 symbols');
    expect(card).toHaveTextContent('expressjs/express');
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', '/lib/express');
    expect(screen.getByRole('link', { name: 'Browse Git' })).toHaveAttribute('href', '/git#repo-express');
    expect(screen.getByRole('link', { name: 'Versions' })).toHaveAttribute('href', '/repository#module-express');
    expect(screen.getByLabelText('Add to project')).toHaveTextContent('go get goported.com/express@v1.2.3');
    expect(screen.getByRole('button', { name: 'Copy' })).toBeVisible();
    const clone = screen.getByRole('button', { name: 'Clone' });
    await user.click(clone);
    expect(clone).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Git')).toHaveTextContent('git clone https://git.goported.com/express.git');
    expect(card).not.toHaveTextContent(/private|something else/);
  });

  it('ignores malformed results, versions, and counts', () => {
    const view = render(<AskRepository output={null} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<AskRepository output={{ found: true, library: 'unknown' }} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<AskRepository output={{ found: true, library: 'express', latest: 'v1.0.0;extra', packageCount: -1 }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Latest version unavailable');
    expect(screen.queryByLabelText('Add to project')).toBeNull();
    expect(view.container).not.toHaveTextContent(/extra|-1/);
  });

  it('uses the public registry for direct lookups and never carries a version over to another module', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ latest: 'v0.4.0' }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetcher);
    const view = render(<RepositoryLookup library={LIBS.find(lib => lib.id === 'reactcli')!} graph={null} />);
    expect(await screen.findByLabelText('Install CLI')).toHaveTextContent('go install goported.com/reactcli@v0.4.0');
    expect(fetcher).toHaveBeenCalledWith('/api/repository?module=reactcli', expect.objectContaining({ signal: expect.anything() }));
    view.rerender(<RepositoryLookup library={express} graph={{
      libraries: [{ id: 'express', name: 'Express', packageCount: 2, symbolCount: 8, parityAfter: null }],
      generatedAt: '', edges: [], packages: [],
    }} />);
    expect(view.container).not.toHaveTextContent('v0.4.0');
    expect(view.container).toHaveTextContent('2 packages');
    expect(await screen.findByText('Latest version unavailable.')).toBeVisible();
  });
});
