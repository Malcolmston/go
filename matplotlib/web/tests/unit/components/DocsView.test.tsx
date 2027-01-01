import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DocsView } from '../../../src/components/DocsView';
import type { DocIndex } from 'go-ui';

// A minimal DocIndex the stubbed fetch returns for DocsApp's doc.json request.
const DOC_INDEX: DocIndex = {
  module: 'goported.com/matplotlib',
  packages: [
    {
      importPath: 'goported.com/matplotlib',
      name: 'matplotlib',
      synopsis: 'Package matplotlib is a standard-library-only plotting and charting library for Go.',
      doc: 'Package matplotlib is a standard-library-only plotting and charting library for Go.',
      consts: [],
      vars: [],
      types: [
        {
          name: 'Figure',
          signature: 'type Figure struct{}',
          doc: 'Figure is the top-level plotting canvas.',
          consts: [],
          vars: [],
          funcs: [],
          methods: [],
        },
      ],
      funcs: [{ name: 'NewFigure', signature: 'func NewFigure(width, height int) *Figure', doc: 'NewFigure creates a new figure.' }],
    },
  ],
};

describe('DocsView', () => {
  beforeEach(() => {
    // DocsApp fetches doc.json; return the small index.
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes('doc.json')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(DOC_INDEX) } as Response);
      }
      return new Promise<Response>(() => {});
    }) as unknown as typeof fetch;
  });

  it('renders the inline React API reference from the fetched doc.json', async () => {
    const { container } = render(<DocsView />);
    expect(container.querySelector('#view-docs')).not.toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: /API documentation/ }),
    ).toBeInTheDocument();

    // DocsApp fetches asynchronously, then renders the package view + symbols.
    expect(await screen.findByRole('heading', { name: /package matplotlib/ })).toBeInTheDocument();
    expect(container.querySelector('#sym-NewFigure'), 'func NewFigure symbol card').not.toBeNull();
    expect(container.querySelector('#sym-Figure'), 'type Figure symbol card').not.toBeNull();

    // The secondary link to the raw generated static HTML remains.
    expect(screen.getByRole('link', { name: /Open the raw generated HTML/ })).toHaveAttribute('href', './api/');
  });
});
