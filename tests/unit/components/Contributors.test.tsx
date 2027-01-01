import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Contributors, type Activity } from '../../../app/git/Contributors';

const activity: Activity = {
  sampleSize: 10, uniqueAuthors: 4,
  authors: [
    { name: 'Omar', count: 1 }, { name: 'Kai Parks', count: 4 },
    { name: 'Sam Kent', count: 2 }, { name: 'Ivy Chen', count: 3 },
  ],
  dates: [{ date: '2027-01-05', count: 2 }, { date: '2027-01-01', count: 8 }],
  latest: null, ciPath: null,
};

describe('Git contributors', () => {
  it('keeps the sidebar to three ranked contributors with the size of the sample', () => {
    render(<Contributors activity={activity} compact />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Kai Parks');
    expect(rows[0]).toHaveTextContent('4 commits');
    expect(rows[1]).toHaveTextContent('Ivy Chen');
    expect(rows[2]).toHaveTextContent('Sam Kent');
    expect(screen.getByText('KP')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText(/latest 10 commits/)).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows sampled shares and chronological daily totals without filling inactive dates', async () => {
    const user = userEvent.setup();
    render(<Contributors activity={activity} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByText('40%')).toBeVisible();
    expect(within(rows[3]).getByText('10%')).toBeVisible();
    expect(screen.getByRole('img', { name: /Jan 1, 2027 to Jan 5, 2027/ })).toBeVisible();
    await user.click(screen.getByText('Daily totals (UTC)'));
    expect(screen.getAllByRole('definition').map(item => item.textContent)).toEqual(['8 commits', '2 commits']);
  });

  it('renders a clear empty state without a chart or calculated shares', () => {
    render(<Contributors activity={{ ...activity, sampleSize: 0, uniqueAuthors: 0, authors: [], dates: [] }} />);
    expect(screen.getByText('No commits on this ref.')).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
