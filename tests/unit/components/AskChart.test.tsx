import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { summarizeCatalog } from '../../../src/askStats';
import { AskChart } from '../../../src/components/AskChart';

const libraries = [
  { id: 'express', packageCount: 50, symbolCount: 1234 },
  { id: 'axios', packageCount: 10, symbolCount: 0 },
  { id: 'numpy', packageCount: 30, symbolCount: 100 },
];
const query = { groupBy: 'library', metric: 'symbols' } as const;
const result = summarizeCatalog({ ...query, libraries: ['express', 'numpy', 'axios'], limit: 2 }, libraries);

describe('Inline catalog chart', () => {
  it('exposes ranked values as a table with local library links and full-scope totals', () => {
    render(<AskChart output={result} />);
    const table = screen.getByRole('table', { name: 'API symbols by library' });
    expect(within(table).getAllByRole('rowheader')).toHaveLength(2);
    expect(within(table).getByRole('link', { name: 'Express' })).toHaveAttribute('href', '/lib/express');
    expect(within(table).getByRole('cell', { name: '1,234' })).toBeVisible();
    expect(screen.getByText(/Top 2 of 3 · 1,334 API symbols across 3 libraries/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'GoPorted package index' })).toHaveAttribute('href', '/explore');
  });

  it('shows original ecosystem icons, counts and missing-data notices', () => {
    const output = summarizeCatalog({ metric: 'packages', groupBy: 'ecosystem',
      libraries: ['axios', 'numpy', 'd3', 'unknown'] }, libraries);
    render(<AskChart output={output} />);
    const python = screen.getByRole('rowheader', { name: 'Python' });
    expect(python.querySelector('[data-ecosystem="python"]')).toBeInTheDocument();
    expect(screen.getByText(/Missing counts for 1 library/)).toBeVisible();
    expect(screen.getByText(/Unmatched names/)).toBeVisible();
  });

  it('distinguishes empty data from a measured zero', () => {
    const { rerender } = render(<AskChart output={summarizeCatalog({ ...query, libraries: ['axios'] }, [])} />);
    expect(screen.getByRole('status')).toHaveTextContent(/unavailable/);
    rerender(<AskChart output={summarizeCatalog({ ...query, libraries: ['axios'] }, libraries)} />);
    expect(screen.getByRole('cell', { name: '0' })).toBeVisible();
  });

  it('rejects malformed or unrecognized chart data', () => {
    const { container, rerender } = render(<AskChart output={null} />);
    for (const output of [
      {}, { ...result, metric: 'raw' }, { ...result, total: 1 }, { ...result, rows: [null] },
      { ...result, rows: [{ id: '../../file', label: 'Express', value: 1 }] },
      { ...result, rows: [{ ...result.rows[0], label: 'Unknown' }] },
      { ...result, rows: [{ ...result.rows[0], value: -1 }] },
    ]) {
      rerender(<AskChart output={output} />);
      expect(container).toBeEmptyDOMElement();
    }
  });
});
