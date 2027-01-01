import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AI } from '../../../src/components/AI';

describe('AI', () => {
  it('renders the AI story sections', () => {
    const { container } = render(<AI />);
    expect(container.querySelector('#view-ai')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/AI story/);
    expect(screen.getByRole('heading', { name: 'How it was built' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Faithful behaviour' })).toBeInTheDocument();
  });

  it('connects a scored example to its test cases and highlighted Go signature', async () => {
    const { container } = render(<AI decimal={{ matched: 231, scored: 231, upstream: 'decimal.js@10.6.0' }} />);
    expect(screen.getByText('231 of 231')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inspect the test cases' })).toHaveAttribute('href', '/parity/decimal#decimal-cases');
    expect(screen.getByRole('link', { name: 'Read the Go API' })).toHaveAttribute(
      'href', '/lib/decimal#doc/goported.com%2Fdecimal/sym-Decimal.Div',
    );
    await waitFor(() => expect(container.querySelector('.lib-code .ace_keyword')).toBeInTheDocument());
  });
});
