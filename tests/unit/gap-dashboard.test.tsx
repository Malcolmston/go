import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import GapDashboard, { type GapRow } from '../../app/parity/gaps/GapDashboard';
import audit from '../../data/port-gap-audit.json';

const rows: GapRow[] = audit.libraries.map(r => ({
  ...r,
  upstream: typeof r.upstream === 'string' ? r.upstream : r.upstream ? Object.values(r.upstream).join(' · ') : null,
  route: null,
  current: null,
}));
function dashboard() {
  render(<GapDashboard rows={rows} baseline={audit.baseline} generatedAt="" />);
}
describe('portfolio API gap dashboard', () => {
  it('lists every audited library and separates missing from unknown', () => {
    dashboard();
    expect(screen.getByRole('status')).toHaveTextContent('106 of 106 libraries');
    expect(document.querySelector('.gap-filters select')).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Inventory' }));
    fireEvent.click(screen.getByRole('option', { name: 'Not inventoried' }));
    expect(screen.getByRole('status')).toHaveTextContent('58 of 106 libraries');
    const cli = screen.getByRole('link', { name: 'reactcli' }).closest('tr')!;
    expect(within(cli).getByText('No classified API inventory')).toBeInTheDocument();
    expect(within(cli).getAllByText('—')).toHaveLength(3);
  });
  it('sorts by known missing rows and filters by API name', () => {
    dashboard();
    fireEvent.click(screen.getByRole('combobox', { name: 'Sort' }));
    fireEvent.click(screen.getByRole('option', { name: 'Most missing rows' }));
    expect(within(screen.getAllByRole('row')[1]).getByRole('link', { name: 'pandas' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pandas.DataFrame.add_prefix' } });
    expect(screen.getByRole('status')).toHaveTextContent('1 of 106 libraries');
    expect(screen.getByRole('link', { name: 'pandas' })).toBeInTheDocument();
  });
});
