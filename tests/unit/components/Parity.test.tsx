import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { caseScore } from '../../../src/components/ParityData';
import { Parity } from '../../../src/components/Parity';
import { parityFixture, summaryFixture } from './parityFixture';

const rows = summaryFixture();
const generatedAt = parityFixture().generatedAt;
const unaudited = [{ id: 'lucene', name: 'Lucene' }];

function renderPage() {
  return render(<Parity generatedAt={generatedAt} rows={rows} unaudited={unaudited} />);
}

function libTable(): HTMLElement {
  return screen.getByRole('group', { name: 'Measured libraries' }).querySelector('table') as HTMLElement;
}

describe('Parity (index)', () => {
  it('states the method and lists the stages of a run on the same page', () => {
    const { container } = renderPage();
    expect(container.querySelector('#view-parity')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: /How every parity score is calculated/ })).toBeInTheDocument();
    // The pipeline is no longer a separate tab: its stages are documented here.
    expect(screen.getByRole('heading', { name: 'The stages of a run' })).toBeInTheDocument();
    expect(screen.getByText(/Install the pinned upstream oracle/)).toBeInTheDocument();
    expect(screen.getByText(/Write parity.json and COVERAGE.md/)).toBeInTheDocument();
  });

  it('counts nested harnesses into the totals rather than hiding them', () => {
    renderPage();
    // 2 libraries + 1 nested port = 3 harnesses.
    expect(screen.getByText(/harnesses, including 1 nested package ports?/)).toBeInTheDocument();
    // 4 + 3 express/numpy cases + 2 nested = 9.
    expect(screen.getByText('9')).toBeInTheDocument();
  });

  it('weights original vs Go comparisons by case and keeps unscored cases separate', () => {
    renderPage();
    const score = screen.getByRole('region', { name: 'Original vs Go' });
    expect(score).toHaveTextContent('87.5%');
    expect(score).toHaveTextContent('7 of 8 comparable cases matched');
    expect(score).toHaveTextContent('1 unscored');
    expect(within(libTable()).getByText('66.7%')).toBeVisible();
    expect(within(libTable()).getByText('2 / 3 matched')).toBeVisible();
  });

  it('excludes runs with no comparable results when sorting and calculating the score', async () => {
    const empty = { ...rows[1], total: 10, match: 0, mismatch: 0, parityPercent: 99 };
    render(<Parity generatedAt="" rows={[rows[0], empty]} unaudited={[]} />);
    expect(screen.getByRole('region', { name: 'Original vs Go' })).toHaveTextContent('4 of 5 comparable cases');
    const sort = screen.getByRole('combobox', { name: 'Sort' });
    await userEvent.click(sort);
    await userEvent.click(screen.getByRole('option', { name: 'Lowest parity' }));
    expect(within(libTable()).getAllByRole('row')[1]).toHaveTextContent('Express');
    expect(within(libTable()).getByText('Unscored')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(sort).toHaveTextContent('By ecosystem');
  });

  it('counts each stated verdict once, including deviations already in mismatches', () => {
    expect(caseScore({ total: 184, match: 182, mismatch: 2 })).toMatchObject({ label: '98.9%', compared: 184, unscored: 0 });
    expect(caseScore({ total: 86, match: 0, mismatch: 8 })).toMatchObject({ label: '0.0%', compared: 8, unscored: 78 });
    expect(caseScore({ total: 1, match: 1, mismatch: 1 })).toMatchObject({ label: 'Unscored', compared: 0 });
  });

  it('links each library to its own parity record, naming the pinned oracle', () => {
    renderPage();
    const body = libTable();
    const link = within(body).getByRole('link', { name: 'Express' });
    expect(link).toHaveAttribute('href', '/parity/express');
    expect(within(body).getByText('express@4.19.2')).toBeInTheDocument();
    expect(within(body).getByText('numpy==2.0.1')).toBeInTheDocument();
  });

  it('filters by free text', async () => {
    renderPage();
    await userEvent.type(screen.getByLabelText('Find a library'), 'numpy');
    const body = libTable().querySelector('tbody') as HTMLElement;
    expect(within(body).getByRole('link', { name: 'NumPy' })).toBeInTheDocument();
    expect(within(body).queryByRole('link', { name: 'Express' })).toBeNull();
  });

  it('groups by origin with accessible headings and filters to recorded mismatches', async () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /Node.js/ })).toBeVisible();
    expect(screen.getByRole('heading', { name: /Python/ })).toBeVisible();
    expect(libTable().querySelectorAll('.comparison-origin .eco-icon')).toHaveLength(2);
    const toggle = screen.getByRole('button', { name: 'Mismatches only' });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('link', { name: 'NumPy' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Express' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Original vs Go' })).toHaveTextContent('87.5%');
  });

  it('previews each ecosystem and expands within it', async () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...rows[0], name: 'Port ' + i, slug: 'port' + i, nested: [] }));
    render(<Parity generatedAt="" rows={many} unaudited={[]} />);
    expect(screen.queryByRole('link', { name: 'Port 5' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show all 6 Node.js libraries' }));
    expect(screen.getByRole('link', { name: 'Port 5' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Show fewer Node.js libraries' }));
    expect(screen.queryByRole('link', { name: 'Port 5' })).toBeNull();
  });

  it('uses the catalog origin for groups and leaves the actual reference package visible', async () => {
    const gltf = { ...rows[0], slug: 'gltf', name: 'glTF', upstream: { ...rows[0].upstream, raw: '@gltf-transform/core' } };
    render(<Parity generatedAt="" origins={{ gltf: 'Khronos' }} rows={[gltf, rows[1]]} unaudited={[]} />);
    expect(screen.getByRole('heading', { name: /Khronos/ })).toBeVisible();
    await userEvent.click(screen.getByRole('combobox', { name: 'Ecosystem' }));
    await userEvent.click(screen.getByRole('option', { name: 'Khronos' }));
    expect(screen.getByText('Khronos · tested with Node.js')).toBeVisible();
    expect(screen.getByText('@gltf-transform/core')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'NumPy' })).toBeNull();
  });

  it('filters by upstream ecosystem', async () => {
    renderPage();
    expect(document.querySelector('#view-parity select')).toBeNull();
    await userEvent.click(screen.getByRole('combobox', { name: 'Ecosystem' }));
    await userEvent.click(screen.getByRole('option', { name: 'Python' }));
    const body = libTable().querySelector('tbody') as HTMLElement;
    expect(within(body).queryByRole('link', { name: 'Express' })).toBeNull();
    expect(within(body).getByRole('link', { name: 'NumPy' })).toBeInTheDocument();
  });

  it('reveals nested ports and the different upstream each one ports', async () => {
    renderPage();
    const toggle = screen.getByRole('button', { name: /show 1/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('qs@6.11.2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'qs' })).toHaveAttribute(
      'href',
      '/parity/express#express-nested-qs',
    );
  });

  it('accounts for libraries with no harness instead of dropping them', () => {
    renderPage();
    expect(screen.getByText(/1 library has no harness yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lucene' })).toHaveAttribute('href', '/lib/lucene');
  });

  it('says so plainly when the dataset is missing rather than showing zeros', () => {
    render(<Parity generatedAt="" rows={[]} unaudited={[]} />);
    expect(screen.getByText(/No parity dataset is available in this build/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Measured libraries' })).toBeNull();
  });
});
