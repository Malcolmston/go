import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Layout } from 'go-ui';
import type { Tab, Brand } from 'go-ui';

const brand: Brand = { title: 'malcolmston', sub: '/go', initials: 'go', href: '#home' };
const tabs: Tab[] = [
  { id: 'home', label: 'Home' },
  { id: 'express', label: 'Express', dot: '#00add8' },
  { id: 'about', label: 'About' },
];

describe('Layout', () => {
  it('groups by upstream origin and keeps search independent of collapsed groups', async () => {
    const user = userEvent.setup();
    render(<Layout brand={brand} active="home" onNav={() => {}} tabs={[
      { id: 'home', label: 'Home' },
      { id: 'express', label: 'Express', dot: '#abc', icon: 'fa-solid fa-route', origin: 'Node.js' },
      { id: 'numpy', label: 'NumPy', dot: '#abc', origin: 'Python' },
    ]} />);
    expect(screen.getByRole('link', { name: 'Express' }).querySelector('.fa-route')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Collapse all ecosystems' }));
    expect(screen.queryByRole('link', { name: 'NumPy' })).toBeNull();
    const search = screen.getByRole('searchbox');
    await user.type(search, 'python');
    expect(screen.getByRole('link', { name: 'NumPy' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Express' })).toBeNull();
    await user.clear(search);
    await user.click(screen.getByRole('button', { name: /Node.js/ }));
    expect(screen.getByRole('link', { name: 'Express' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'NumPy' })).toBeNull();
  });
  it('offers real paths and filters only the library links', async () => {
    render(<Layout brand={brand} active="home" onNav={() => {}} tabs={[
      { id: 'home', label: 'Home', href: '/' },
      { id: 'express', label: 'Express', dot: '#00add8', href: '/lib/express' },
      { id: 'axios', label: 'Axios', dot: '#00add8', href: '/lib/axios' },
    ]} />);
    expect(screen.getByRole('link', { name: 'Express' })).toHaveAttribute('href', '/lib/express');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter navigation libraries' }), 'axios');
    expect(screen.queryByRole('link', { name: 'Express' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Axios' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('renders brand, tabs, theme toggle and github link', () => {
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={() => {}} github="https://github.com/malcolmston" footer={<span>footer text</span>}>
        <div>page body</div>
      </Layout>,
    );
    expect(screen.getByText('malcolmston')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Express' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Toggle colour theme/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/malcolmston');
    expect(screen.getByText('page body')).toBeInTheDocument();
    expect(screen.getByText('footer text')).toBeInTheDocument();
  });

  it('marks the active tab and calls onNav when a tab is clicked', async () => {
    const onNav = vi.fn();
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={onNav}>
        <div />
      </Layout>,
    );
    expect(screen.getByRole('link', { name: 'Home' }).className).toContain('active');
    await userEvent.click(screen.getByRole('link', { name: 'About' }));
    expect(onNav).toHaveBeenCalledWith('about');
  });

  it('toggles the mobile menu open and closed', async () => {
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={() => {}}>
        <div />
      </Layout>,
    );
    const menuBtn = screen.getByRole('button', { name: 'Menu' });
    const navEl = document.querySelector('nav.tabs') as HTMLElement;
    expect(navEl.className).not.toContain('open');
    await userEvent.click(menuBtn);
    expect(navEl.className).toContain('open');
  });

  it('marks the active tab with aria-current and labels the tab nav', () => {
    render(
      <Layout brand={brand} tabs={tabs} active="express" onNav={() => {}}>
        <div />
      </Layout>,
    );
    expect(screen.getByRole('link', { name: 'Express' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
  });

  it('wires the menu button to the sidebar it controls', () => {
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={() => {}}>
        <div />
      </Layout>,
    );
    const menuBtn = screen.getByRole('button', { name: 'Menu' });
    expect(menuBtn).toHaveAttribute('type', 'button');
    expect(menuBtn).toHaveAttribute('aria-controls', 'site-sidebar');
    expect(document.getElementById('site-sidebar')).toBeTruthy();
  });

  it('closes the mobile menu on Escape', async () => {
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={() => {}}>
        <div />
      </Layout>,
    );
    const navEl = document.querySelector('nav.tabs') as HTMLElement;
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(navEl.className).toContain('open');
    await userEvent.keyboard('{Escape}');
    expect(navEl.className).not.toContain('open');
  });

  it('renders with no tabs without crashing on the brand link', () => {
    // Regression: the brand click handler used to index tabs[0] unguarded.
    const onNav = vi.fn();
    expect(() =>
      render(
        <Layout brand={brand} tabs={[]} active="" onNav={onNav}>
          <div />
        </Layout>,
      ),
    ).not.toThrow();
    expect(screen.getByText('malcolmston')).toBeInTheDocument();
  });

  it('opens the GitHub link safely in a new tab', () => {
    render(
      <Layout brand={brand} tabs={tabs} active="home" onNav={() => {}} github="https://github.com/malcolmston">
        <div />
      </Layout>,
    );
    const link = screen.getByRole('link', { name: /GitHub/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
