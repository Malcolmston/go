import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HowTo } from '../../../src/components/HowTo';

describe('HowTo', () => {
  it('renders the getting-started sections', () => {
    const { container } = render(<HowTo />);
    expect(container.querySelector('#view-howto')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Getting started' })).toBeInTheDocument();
    expect(container.querySelector('#view-howto.developer-platform')).not.toBeNull();
    expect(container.querySelectorAll('.developer-services')).toHaveLength(2);
    expect(container.querySelector('#howto-install')).toBeInTheDocument();
    expect(container.querySelector('#howto-run')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set up GOPROXY' })).toHaveAttribute('href', '/repository#setup');
    expect(screen.getByRole('link', { name: 'Try the browser example' })).toHaveAttribute('href', '/lib/express#examples');
    expect(screen.getByRole('heading', { name: 'Install a Go module' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /A minimal web server/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Math & data/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Where to go next/ })).toBeInTheDocument();
  });
});
