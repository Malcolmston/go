'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Layout } from 'go-ui';
import type { Tab } from 'go-ui';
import { pathForTab, tabForPath } from './nav';
import SiteTopbar from './SiteTopbar';
import { EcosystemIcon } from '../src/components/EcosystemIcon';
import './origins.css';
import Telemetry from './Telemetry';

const BRAND = { title: 'malcolmston', sub: '/go', initials: 'go', href: '/' };

const FOOTER: ReactNode = (
  <div>
    <span className="grad-text" style={{ fontWeight: 700 }}>malcolmston/go</span> — independent Go ports and developer documentation.
    <div className="small dim" style={{ marginTop: '.4rem' }}>MIT licensed · independent re-implementations</div>
    <Telemetry />
  </div>
);

// The shared go-ui shell wired to the Next router. It is a client component
// because the Layout is interactive (sidebar, theme toggle) and reads the
// router; the routed content it wraps comes from the individual page files.
export default function ClientRoot({ children, tabs }: { children: ReactNode; tabs: Tab[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = tabForPath(pathname);
  const mainRef = useRef<HTMLDivElement | null>(null);
  // Skip the focus move on first paint: focusing on load would steal focus from
  // whatever the browser restored and scroll past the hero.
  const firstRender = useRef(true);

  // Client-side navigation swaps the document content without moving focus,
  // which strands keyboard and screen-reader users at the previous position.
  // Move focus to the content container on every route change instead.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Layout
        brand={BRAND}
        tabs={tabs}
        renderOriginIcon={name => <EcosystemIcon name={name} />}
        active={active}
        onNav={(id) => router.push(pathForTab(id))}
        github="https://github.com/malcolmston/go"
        footer={FOOTER}
      >
        <SiteTopbar active={active} pathname={pathname} />
        <div id="main-content" ref={mainRef} tabIndex={-1} className="route-content">
          {children}
        </div>
      </Layout>
      {/* Announce the new route to assistive tech: a client-side navigation is
          otherwise silent because the document never reloads. */}
      <div className="sr-only" role="status" aria-live="polite">
        {tabs.find(t => t.id === active)?.label ?? active}
      </div>
      <style>{shellCss}</style>
    </>
  );
}

const shellCss = `
.skip-link {
  position: absolute; left: -9999px; top: 0; z-index: 200;
  padding: .6rem 1rem; border-radius: 0 0 10px 0;
  background: var(--glass-2); color: var(--fg);
  border: 1px solid var(--edge); font-weight: 600; text-decoration: none;
}
.skip-link:focus { left: 0; }
.route-content:focus { outline: none; }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
`;
