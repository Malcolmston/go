import { test, expect, type Page } from '@playwright/test';
import { waitForHydration } from './hydrate';

// Interaction coverage: everything a user may actually touch — the theme
// toggle, the mobile hamburger menu, every nav tab (clicked, not just routed),
// Copy buttons, FAQ/release accordions, in-page jump links, and (where present)
// the API-docs package navigation, search, and symbol anchors. Runs across the
// full device matrix, so the desktop-inline vs phone-dropdown nav layouts are
// both exercised for real.
//
// Each navigation tab exposes its real App Router href. Direct navigation and
// link selection use the same paths (mirror of app/nav.ts pathForTab).

const IGNORED_HOSTS = ['kit.fontawesome.com', 'api.github.com'];
let pageErrors: string[] = [];

// The fixed, non-library top-level sections (everything else is a library under
// /lib/). Mirror of app/nav.ts.
const TOP_LEVEL = ['parity', 'security', 'explore', 'releases', 'howto', 'faq', 'ai', 'ask', 'git', 'repository', 'developers', 'about'];

/** Map a tab id to its route path. */
function pathForTab(id: string): string {
  if (id === 'home') return '/';
  if (TOP_LEVEL.includes(id)) return `/${id}`;
  return `/lib/${id}`;
}

function tabIdForHref(href: string): string {
  return href === '/' ? 'home' : href.startsWith('/lib/') ? decodeURIComponent(href.slice(5)) : href.slice(1);
}

/** A regex that matches when the browser URL ends at this tab's path. */
function urlForTab(id: string): RegExp {
  const p = pathForTab(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${p}$`);
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  // Fail network-blocked external requests fast (render-blocking font CSS +
  // api.github.com) so a stalled request can't delay first paint / hydration —
  // otherwise the heaviest views (e.g. /parity) render past their budget.
  await page.route(/(fonts\.googleapis\.com|fonts\.gstatic\.com|kit\.fontawesome\.com|ka-f\.fontawesome\.com|api\.github\.com)/, (r) => r.abort());

  pageErrors = [];
  page.on('pageerror', (err) => {
    const msg = `${err.name}: ${err.message}\n${err.stack ?? ''}`;
    // A bare Event (no name, "Event" message, no stack) is a failed subresource
    // (fontawesome kit / fonts, network-blocked in CI) surfacing as an error
    // event -- not a JS exception. Real errors carry a name + message + stack.
    const benign = (err.message === 'Event' || !err.message) && !err.stack;
    if (!benign && !IGNORED_HOSTS.some((h) => msg.includes(h))) pageErrors.push(msg);
  });
  // Reduced motion by default so the wormhole page transition resolves
  // instantly and deterministically; the wormhole test opts back into motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.afterEach(() => {
  expect(pageErrors, `unexpected page errors:\n${pageErrors.join('\n---\n')}`).toEqual([]);
});

// Load the home route and wait for the client-only shell to hydrate and paint
// (ssr:false), so the nav + active view are present before we assert on them.
async function gotoHome(page: Page) {
  // domcontentloaded, not 'load': external fonts/api.github.com are network-
  // blocked in CI and would hang the 'load' event; the client SPA paints after
  // DCL + hydration, which the visibility wait below covers.
  await page.goto('', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.view.active')).toBeVisible({ timeout: 15_000 });
  // The markup is server-rendered, so a visible view does not imply live event
  // handlers. Wait for hydration before anything clicks.
  await waitForHydration(page);
}

// Directly navigate to a tab's route and wait for its view to render.
async function gotoTab(page: Page, id: string) {
  await page.goto(pathForTab(id), { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.view.active')).toBeVisible({ timeout: 15_000 });
  await waitForHydration(page);
}

// Client-side switch to a tab (no full reload) and wait for its view to paint.
// A sweep across all ~42 tabs this way avoids re-initialising the client-only
// SPA per tab, so cumulative reload latency can't push a slow device past the
// per-navigation timeout.
async function switchTab(page: Page, id: string) {
  await page.locator(`nav.tabs a.tab[href="${pathForTab(id)}"]`).dispatchEvent('click');
  await expect(page.locator(`.view.active#view-${id}`)).toBeVisible({ timeout: 20_000 });
}

// Read real route hrefs from the DOM so the navigation sweep automatically
// covers newly added libraries and sections.
async function tabHrefs(page: Page): Promise<string[]> {
  return page.locator('nav.tabs a.tab').evaluateAll((els) =>
    els.map((e) => (e as HTMLAnchorElement).getAttribute('href') || '').filter(Boolean),
  );
}

// Click the hamburger. A genuine pointer click is preferred (it proves the
// button is actually tappable), but under the full device matrix the sticky
// header + dropdown transition can transiently intercept the point and the
// click never settles within the timeout — so fall back to dispatching the
// event, exactly as the tab-nav sweep does. A separate deterministic at-rest
// overlap guard (below) is what catches a genuine "button is covered" bug.
async function clickMenuBtn(page: Page) {
  const btn = page.locator('.menu-btn');
  try {
    await btn.click({ timeout: 5000 });
  } catch {
    await btn.dispatchEvent('click');
  }
}

// Open the mobile dropdown if the hamburger is showing (phones/narrow tablets),
// so a tab link inside it is actionable.
async function ensureMenuForTabs(page: Page) {
  const menuBtn = page.locator('.menu-btn');
  if (await menuBtn.isVisible()) {
    if (!(await page.locator('nav.tabs.open').count())) await clickMenuBtn(page);
  }
}

test('theme toggle flips data-theme, persists it, and flips back', async ({ page }) => {
  await gotoHome(page);
  await ensureMenuForTabs(page);
  const html = page.locator('html');
  const btn = page.locator('button.iconbtn[aria-label^="Toggle colour theme"]');
  await expect(btn).toBeVisible();

  // The toggle is a two-state light<->dark switch: it sets an explicit
  // data-theme (resolving an unset attribute to 'dark'), persisted under
  // 'mgo-theme'. It does not restore the "system/unset" state, so we assert the
  // pair of values flip against each other rather than reverting to the initial
  // (possibly null) attribute.
  await btn.dispatchEvent('click');
  const flipped = await html.getAttribute('data-theme');
  expect(['light', 'dark'], 'first toggle sets an explicit theme').toContain(flipped);
  expect(await page.evaluate(() => localStorage.getItem('mgo-theme'))).toBe(flipped);

  await btn.dispatchEvent('click');
  const flippedBack = await html.getAttribute('data-theme');
  expect(['light', 'dark'], 'second toggle sets the other explicit theme').toContain(flippedBack);
  expect(flippedBack, 'second toggle flips to the other theme').not.toBe(flipped);
  expect(await page.evaluate(() => localStorage.getItem('mgo-theme'))).toBe(flippedBack);
});

test('the Git tab opens in place and keeps the developer guide anchor separate', async ({ page }) => {
  await gotoTab(page, 'howto');
  await page.locator('a[href="/developers#git"]').click();
  await expect(page).toHaveURL(/\/developers#git$/);
  await expect(page.locator('#view-developers #git')).toBeVisible();

  await ensureMenuForTabs(page);
  const git = page.locator('nav.tabs a.tab[href="/git"]');
  await expect(git).not.toHaveAttribute('target');
  await git.click();
  await expect(page).toHaveURL(urlForTab('git'));
  await expect(page.locator('.view.active#view-git')).toBeVisible();
  await expect(git).toHaveAttribute('aria-current', 'page');
  const express = page.locator('#browse-express');
  await expect(express.getByText('Express', { exact: true })).toBeVisible();
  await expect(express.locator('code')).toBeVisible();
  // The path can sit below the name or beside it with a visible gap.
  await expect.poll(() => express.evaluate(link => {
    const path = link.querySelector('code')!;
    const nameBox = path.previousElementSibling!.getBoundingClientRect();
    const pathBox = path.getBoundingClientRect();
    return pathBox.top >= nameBox.bottom || pathBox.left >= nameBox.right + 4;
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const heading = document.querySelector('#view-git h1')!.getBoundingClientRect();
    return heading.top >= document.querySelector('.portal-topbar')!.getBoundingClientRect().bottom;
  })).toBe(true);
  await expect(page.locator('nav.tabs.open')).toHaveCount(0);
});

test('Repository search opens an exact Go symbol from Setup', async ({ page }) => {
  await gotoTab(page, 'repository');
  const search = page.getByRole('searchbox', { name: 'Find a module' });
  await page.waitForFunction(() => Object.keys(document.querySelector('.repo-search input') ?? {})
    .some(key => key.startsWith('__reactProps$')));
  await page.getByRole('button', { name: 'express #Listen', exact: true }).click();
  await expect(search).toHaveValue('express #Listen');
  await expect(search).toBeFocused();
  await expect(page).toHaveURL(/\/repository#modules$/);
  const result = page.locator('.repo-symbols').getByRole('link', { name: 'Application.Listen', exact: true });
  await expect(result).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress/sym-Application.Listen', { timeout: 20000 });
  await result.click();
  await expect(page.locator('[id="sym-Application.Listen"]')).toBeVisible({ timeout: 20000 });
});

test('Enter opens a module once and Setup preserves its pinned version', async ({ page }) => {
  await page.route('**/api/repository*', route => route.fulfill({
    json: new URL(route.request().url()).searchParams.has('module')
      ? { versions: ['v0.6.0', 'v0.5.0'], latest: 'v0.6.0' } : { modules: ['express', 'reactcli'] },
  }));
  await gotoTab(page, 'repository');
  const tabs = page.getByRole('tablist', { name: 'Go Repository sections' }).getByRole('tab');
  await expect(tabs).toHaveText(['Setup', 'Modules']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.last().click();
  await expect(page).toHaveURL(/\/repository#modules$/);
  const search = page.getByRole('searchbox', { name: 'Find a module' });
  await search.fill('express');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/repository#module-express$/);
  const command = page.locator('.repo-detail pre');
  await expect(command).toHaveText('go get goported.com/express@v0.6.0');
  await page.getByRole('combobox', { name: 'Version' }).click();
  await page.getByRole('option', { name: 'v0.5.0' }).click();
  await page.getByRole('link', { name: 'Open Setup' }).click();
  await expect(page).toHaveURL(/\/repository#setup$/);
  await expect(page.locator('#repository-setup')).toContainText('go env -w GOPROXY=');
  await page.goBack();
  await expect(search).toHaveValue('express');
  await expect(command).toHaveText('go get goported.com/express@v0.5.0');
});

test('global search opens the native Git browser in the current tab', async ({ page }) => {
  await gotoHome(page);
  // The server-rendered navigation can hydrate before the search listener.
  await expect(page.getByRole('button', { name: 'Search documentation' }))
    .toHaveAttribute('aria-keyshortcuts', 'Meta+k Control+k');
  await page.keyboard.press('Meta+k');
  const modal = page.getByRole('dialog', { name: 'Search the collection' });
  const git = modal.getByRole('link', { name: 'Git', exact: true });
  await expect(git).toHaveAttribute('href', '/git');
  await git.click();
  await expect(page).toHaveURL(urlForTab('git'));
  await expect(page.locator('.view.active#view-git')).toBeVisible();
  await expect(modal).toHaveCount(0);
});

test('every nav tab is clickable and activates its view (menu opens on mobile)', async ({ page }) => {
  // The nav lists home + 33 libraries + 8 sections, so clicking through every
  // tab is a long sweep; give it the slow budget.
  test.slow();
  await gotoHome(page);
  const hrefs = await tabHrefs(page);
  expect(hrefs.length, 'nav should expose tabs').toBeGreaterThan(0);

  for (const href of hrefs) {
    const id = tabIdForHref(href);
    await ensureMenuForTabs(page);
    const link = page.locator(`nav.tabs a.tab[href="${href}"]`);
    // Prefer a genuine pointer click; fall back to dispatch if the layout makes
    // the target non-actionable (e.g. an overlapped sticky header edge case).
    try {
      await link.click({ timeout: 3000 });
    } catch {
      await link.dispatchEvent('click');
    }
    // The heaviest views (e.g. /parity's pipeline graph) mount a beat
    // after the route change, so give the active-view swap a real budget rather
    // than the default 5s.
    await expect(page.locator('.view.active')).toHaveAttribute('id', `view-${id}`, { timeout: 15_000 });
    await expect(page).toHaveURL(urlForTab(id));
  }
});

test('brand logo returns to the first tab', async ({ page }) => {
  await gotoHome(page);
  const hrefs = await tabHrefs(page);
  const firstId = tabIdForHref(hrefs[0]);
  const other = hrefs.map(tabIdForHref).find((id) => id !== firstId);
  test.skip(!other, 'need at least two tabs');
  if (!other) return;
  // Go somewhere else, then click the brand — it must route back to the first tab.
  await page.locator(`nav.tabs a.tab[href="${pathForTab(other)}"]`).dispatchEvent('click');
  await expect(page.locator('.view.active')).toHaveAttribute('id', `view-${other}`);
  await page.locator('a.brand').dispatchEvent('click');
  await expect(page.locator('.view.active')).toHaveAttribute('id', `view-${firstId}`);
});

test('mobile header controls do not overlap (hamburger is tappable)', async ({ page }) => {
  await gotoHome(page);
  const menuBtn = page.locator('.menu-btn');
  test.skip(!(await menuBtn.isVisible()), 'desktop layout: no hamburger menu');

  // Deterministic, animation-free guard: at rest, the element at the centre of
  // the hamburger must BE the hamburger — not an overlapping header control
  // (theme toggle / GitHub link). This is the real "can a user tap it" check.
  const covered = await page.evaluate(() => {
    const btn = document.querySelector('.menu-btn')!.getBoundingClientRect();
    const el = document.elementFromPoint(btn.x + btn.width / 2, btn.y + btn.height / 2);
    return !(el && (el as Element).closest('.menu-btn'));
  });
  expect(covered, 'hamburger button is covered by another header control').toBe(false);
});

test('mobile hamburger menu opens and closes', async ({ page }) => {
  await gotoHome(page);
  const menuBtn = page.locator('.menu-btn');
  test.skip(!(await menuBtn.isVisible()), 'desktop layout: no hamburger menu');

  await clickMenuBtn(page);
  await expect(page.locator('nav.tabs')).toHaveClass(/open/);
  // Selecting a tab closes the dropdown. Dispatch the click (rather than a
  // coordinate tap) because the dropdown slides in with a transition and the
  // sticky header overlays its top edge mid-animation — the same reason the
  // tab-nav sweep dispatches. This still fires the real React onClick handler.
  await page.locator('nav.tabs.open a.tab').first().dispatchEvent('click');
  await expect(page.locator('nav.tabs')).not.toHaveClass(/open/);
});

test('Copy buttons respond on every page that has them', async ({ page }) => {
  // This test clicks every Copy button on every page, so on the slowest
  // emulated viewports under 4-way sharding the cumulative toPass retries can
  // approach the default per-test cap. Mark it slow (triples the timeout) so a
  // laggy Copied re-render on one device can never exhaust the budget.
  test.slow();
  await gotoHome(page);
  const hrefs = await tabHrefs(page);
  let clickedAny = false;

  for (const href of hrefs) {
    await switchTab(page, tabIdForHref(href));
    const copies = page.locator('button.copy');
    const n = await copies.count();
    for (let i = 0; i < n; i++) {
      const btn = copies.nth(i);
      await btn.scrollIntoViewIfNeeded();
      // The button flips to "Copied" for ~1.4s on success. Under heavy CI
      // parallelism a single click's re-render can be missed, so retry the whole
      // click+assert until it lands (toPass) instead of flaking.
      await expect(async () => {
        await btn.dispatchEvent('click');
        await expect(btn).toHaveText(/Copied/, { timeout: 2500 });
      }).toPass({ timeout: 20_000 });
      clickedAny = true;
    }
  }
  expect(clickedAny, 'the site should expose at least one Copy button').toBeTruthy();
});

test('every accordion (FAQ / releases / doc examples) toggles open and closed', async ({ page }) => {
  // Sweeps every route, so give it the slow budget under the large nav.
  test.slow();
  await gotoHome(page);
  const hrefs = await tabHrefs(page);

  for (const href of hrefs) {
    await switchTab(page, tabIdForHref(href));
    const summaries = page.locator('.view.active details > summary');
    const n = await summaries.count();
    for (let i = 0; i < n; i++) {
      const summary = summaries.nth(i);
      const details = summary.locator('xpath=..');
      const openBefore = await details.evaluate((d) => (d as HTMLDetailsElement).open);
      await summary.scrollIntoViewIfNeeded();
      // dispatchEvent, not click(), for the same reason the tab sweep and the
      // Copy-button sweep use it (see clickMenuBtn): a real tap is resolved to
      // coordinates, and under the full 8-project run a phone-viewport summary
      // can shift between the actionability check and the tap landing, so the
      // tap misses and the panel never toggles — with no Playwright error, since
      // the click itself "succeeded". That showed up as exactly one failing
      // project per full run (moving between Pixel 7 and iPhone 15), never
      // reproducible with that project on its own, and unaffected by longer
      // waits or by re-tapping. A synthetic click on a <summary> still runs the
      // element's native activation behaviour, so this exercises the same toggle
      // without depending on layout having settled.
      await summary.dispatchEvent('click');
      await expect
        .poll(() => details.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 15_000 })
        .toBe(!openBefore);
    }
  }
});

test('in-page jump links scroll to an existing target', async ({ page }) => {
  // Sweeps every route, so give it the slow budget under the large nav.
  test.slow();
  await gotoHome(page);
  const hrefs = await tabHrefs(page);
  const tabIds = hrefs.map(tabIdForHref);

  for (const href of hrefs) {
    const tabId = tabIdForHref(href);
    await switchTab(page, tabId);
    // Links that point at an in-page id (not another tab): e.g. the "on this
    // page" jump links inside a section view.
    const jumps = page.locator('.view.active a[href^="#"]');
    const targets = (await jumps.evaluateAll((els) =>
      els.map((e) => (e as HTMLAnchorElement).getAttribute('href') || ''),
    ))
      .map((h) => h.slice(1))
      .filter((t) => t && !tabIds.includes(t) && !t.startsWith('pkg/'));

    for (const target of targets) {
      await page.locator(`.view.active a[href="#${target}"]`).first().dispatchEvent('click');
      // The target section exists AND — crucially — following an in-page anchor
      // must NOT navigate away from the current route (the go-ui click
      // interceptor only routes tab-id hashes; a section anchor falls through).
      await expect(page.locator(`[id="${target}"]`)).toHaveCount(1);
      await expect(page.locator('.view.active')).toHaveAttribute('id', `view-${tabId}`);
    }
  }
});

async function openConversation(page: Page) {
  await gotoTab(page, 'ask');
  const ask = page.locator('#view-ask');
  await page.waitForFunction(() => Object.keys(document.querySelector('#view-ask textarea') ?? {})
    .some(key => key.startsWith('__reactProps$')));
  await expect(ask.locator('[role=tab],[role=tablist],.ask-modes')).toHaveCount(0);
  await expect(ask.getByRole('textbox')).toHaveCount(1);
  return ask;
}

test('Ask keeps examples and navigation in a single conversation', async ({ page }) => {
  const ask = await openConversation(page);
  const composer = ask.getByRole('textbox');
  const first = ask.locator('.ask-suggestion').first();
  const question = (await first.innerText()).trim();
  await first.click();
  await expect(composer).toHaveValue(question);
  await expect(ask.getByRole('log')).toBeEmpty();
  await composer.fill('Show Express examples');
  await composer.press('Enter');
  const example = ask.getByRole('link', { name: 'Edit and run' });
  await expect(example).toHaveAttribute('href', '/lib/express#examples');
  await composer.fill('Go to releases');
  await composer.press('Enter');
  await expect(ask.getByRole('link', { name: 'Releases' })).toHaveAttribute('href', '/releases');
  await expect(example).toBeVisible();
  await expect(composer).toHaveCount(1);
  await ask.getByRole('button', { name: 'New chat' }).click();
  await expect(ask.getByRole('log')).toBeEmpty();
  await expect(first).toBeVisible();
  await expect(composer).toHaveValue('');
});

test('Ask shows charts, package paths and repositories together without a model call', async ({ page }) => {
  let modelCalls = 0;
  await page.route('**/api/chat*', route => {
    modelCalls++;
    return route.abort();
  });
  await page.route('**/api/repository?module=express', route => route.fulfill({
    json: { latest: 'v0.6.0', versions: ['v0.6.0'] },
  }));
  const ask = await openConversation(page);
  const thread = ask.getByRole('log');
  const composer = ask.getByRole('textbox');

  await composer.fill('/chart libraries by ecosystem');
  await composer.press('Enter');
  const chart = thread.getByRole('table', { name: 'Libraries by ecosystem' });
  await expect(chart.getByRole('rowheader', { name: 'Node.js' })).toBeVisible({ timeout: 20000 });
  await expect(thread.getByRole('link', { name: 'GoPorted package index' })).toHaveAttribute('href', '/explore');

  await composer.fill('/graph express -> morgan');
  await composer.press('Enter');
  const target = thread.getByRole('link', { name: /shared upstream owner.*morgan/i });
  await expect(target).toHaveAttribute('href', '/lib/morgan#doc/goported.com%2Fmorgan');
  await expect(thread.getByRole('link', { name: 'Open in Explore' }))
    .toHaveAttribute('href', '/explore?package=goported.com%2Fexpress');

  await composer.fill('/repo express');
  await composer.press('Enter');
  const repo = thread.getByRole('article', { name: 'Express repository' });
  await expect(repo).toContainText('go get goported.com/express@v0.6.0');
  await expect(repo.getByRole('link', { name: 'Browse Git' })).toHaveAttribute('href', '/git#repo-express');
  await expect(repo.getByRole('link', { name: 'Versions' })).toHaveAttribute('href', '/repository#module-express');
  await repo.getByRole('button', { name: 'Clone' }).click();
  await expect(repo).toContainText('git clone https://git.goported.com/express.git');
  await expect(chart).toBeVisible();
  await expect(target).toBeVisible();
  await expect(composer).toHaveCount(1);
  expect(modelCalls).toBe(0);
});

test('documentation search navigates to the API tab and exact symbol', async ({ page }) => {
  const ask = await openConversation(page);
  const composer = ask.getByRole('textbox');
  await composer.fill('Find docs for Listen');
  await composer.press('Enter');
  const hit = page.locator('.doc-hit-title a[href*="/sym-"]').first();
  await expect(hit).toBeVisible({ timeout: 20000 });
  const anchor = decodeURIComponent((await hit.getAttribute('href'))!.split('/').pop()!);
  await hit.click();
  await expect(page.getByRole('tab', { name: 'API', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[id="' + anchor + '"]')).toBeVisible({ timeout: 20000 });
});

test('release history loads only the selected repository', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/versions**', async (route) => {
    requests.push(new URL(route.request().url()).search);
    await route.fulfill({ json: {
      repo: 'express', tag: 'v1.2.3', releases: [{
        id: 1, tag_name: 'v1.2.3', published_at: '2026-01-01T00:00:00Z',
        html_url: 'https://github.com/malcolmston/express/releases/tag/v1.2.3', body: 'Test release',
      }],
    } });
  });
  await gotoHome(page);
  expect(requests).toEqual([]);
  await gotoTab(page, 'releases');
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: 'Load release history for Express' }).click();
  await expect(page.getByText('v1.2.3', { exact: true })).toBeVisible();
  expect(requests).toEqual(['?repo=express']);
});

test('sidebar filter keeps section navigation available', async ({ page }) => {
  await gotoHome(page);
  await ensureMenuForTabs(page);
  const filter = page.getByRole('searchbox', { name: 'Filter navigation libraries' });
  await filter.fill('axios');
  await expect(page.locator('nav.tabs a[href="/lib/axios"]')).toBeVisible();
  await expect(page.locator('nav.tabs a[href="/lib/express"]')).toHaveCount(0);
  await expect(page.locator('nav.tabs a[href="/explore"]')).toBeVisible();
});

test('navigation does not mount an opaque animation canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await gotoHome(page);
  await switchTab(page, 'howto');
  await expect(page).toHaveURL(/\/howto$/);
  await expect(page.locator('canvas.wormhole')).toHaveCount(0);
});

test('global search opens exact symbol documentation', async ({ page }) => {
  await gotoHome(page);
  await page.getByRole('button', { name: 'Search documentation' }).click();
  const modal = page.getByRole('dialog', { name: 'Search the collection' });
  await expect(modal).toBeVisible();
  await modal.getByRole('searchbox').fill('ReadFile');
  const hit = modal.locator('a[href*="#doc/"]').first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page.getByRole('tab', { name: 'API' })).toHaveAttribute('aria-selected', 'true');
  await expect(modal).toHaveCount(0);
});

test('every library has a real example project with pinned dependencies', async ({ page }) => {
  test.slow();
  await gotoHome(page);
  const hrefs = (await tabHrefs(page)).filter(href => href.startsWith('/lib/'));
  for (const href of hrefs) {
    // Follow the real library navigation, preserving the application shell.
    // Direct page loads and hydration are covered independently in site.spec.
    await switchTab(page, tabIdForHref(href));
    await page.getByRole('tab', { name: 'Examples' }).click();
    const project = page.getByRole('region', { name: 'Runnable example project' });
    await expect(project).toBeVisible();
    await expect(project.getByRole('button', { name: 'main.go', exact: true })).toBeVisible();
    await project.getByRole('button', { name: 'go.mod', exact: true }).click();
    await expect(project.locator('.portal-example-code pre').first()).toContainText('module ');
    await expect(project.getByRole('link', { name: 'Download project' })).toHaveAttribute('href', /example-projects\/[\w.-]+\.zip$/);
    await expect(project.getByRole('link', { name: 'View source' })).toHaveAttribute('href', /github.com\/Malcolmston\/go\/tree\/main\/examples\//);
  }
});

test('individual library sections share the page and preserve highlighted, copyable code', async ({ page }) => {
  await gotoTab(page, 'express');
  const panel = page.getByRole('tabpanel');
  await expect(panel.locator('.lib-intro')).toContainText('Node.js');
  await expect(panel.locator('.lib-code .ace_string').first()).toBeAttached();
  await panel.getByRole('button', { name: 'Open example project' }).click();
  await expect(page).toHaveURL(/#examples$/);
  const project = panel.locator('.portal-example-code');
  await expect(project.locator('.ace_keyword, .ace_storage').first()).toBeAttached();
  const jump = project.getByRole('combobox', { name: 'Jump to function' });
  await expect(project.locator('select')).toHaveCount(0);
  await jump.click();
  await page.getByRole('listbox', { name: 'Jump to function' }).getByRole('option').nth(1).click();
  await expect.poll(() => project.locator('.ace_scrollbar-v').first().evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await project.getByRole('button', { name: 'Wrap lines' }).click();
  await panel.getByRole('button', { name: 'go.mod', exact: true }).click();
  await project.getByRole('button', { name: 'Copy' }).click();
  await expect(project.getByText('Copied', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'API', exact: true }).click();
  await expect(panel.locator('.gd-embedded .gd-search-input')).toBeVisible();
  await expect(panel.locator('.gd-topbar, .gd-sidebar, .gd-picker, .gd-package-name')).toHaveCount(0);
  await panel.locator('.gd-example-fold summary').first().click();
  await expect(panel.locator('.gd-example-fold[open] .lib-code .ace_string').first()).toBeAttached();
  await page.getByRole('tab', { name: 'Parity' }).click();
  await expect(panel.getByRole('link', { name: 'Full parity report' })).toHaveAttribute('href', '/parity/express');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('tab', { name: 'Parity' })).toHaveAttribute('aria-selected', 'true');
});

test('edits an Ace example, runs the draft, displays output and resets it', async ({ page }) => {
  // Local CI never provisions VMs. scripts/verify-playgrounds.mjs checks the deployed runner.
  const submissions: string[] = [];
  await page.route('**/api/playground', async route => {
    const body = route.request().postDataJSON();
    submissions.push(body.files['main.go']);
    await route.fulfill({ json: { exitCode: 0, stdout: 'sample output', stderr: '', timedOut: false, durationMs: 85 } });
  });
  await gotoTab(page, 'express');
  for (const section of ['.gp-quick', '.portal-example-code']) {
    if (section === '.portal-example-code') {
      const tab = page.getByRole('tab', { name: 'Examples' });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
    }
    const editor = page.locator(section);
    // Click the visible editor as a user would. Programmatic focus on Ace's
    // tiny hidden textarea can be lost as a newly selected tab scrolls into view.
    const surface = editor.locator('.gp-editor[data-state=ready] .ace_content');
    const input = editor.locator('.gp-editor[data-state=ready] textarea.ace_text-input');
    await expect(surface).toBeVisible();
    await surface.click({ position: { x: 10, y: 10 } });
    await expect(input).toBeFocused();
    await page.keyboard.insertText('// browser edit\n');
    await expect(editor.locator('.gp-status')).toHaveText('Edited');
    if (section === '.gp-quick') await page.keyboard.press('Control+Enter');
    else await editor.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(editor.getByLabel('Standard output')).toHaveText('sample output');
    expect(submissions.at(-1)).toContain('// browser edit');
    await editor.getByRole('button', { name: 'Reset' }).click();
    await expect(editor.locator('.gp-output')).toHaveCount(0);
    await expect(editor.getByRole('button', { name: 'Reset' })).toBeDisabled();
  }
  expect(submissions).toHaveLength(2);
});

test('Ask renders dependency answers and their graph follow-ups inside the same conversation', async ({ page }) => {
  let modelCalls = 0;
  await page.route('**/api/chat*', route => { modelCalls++; return route.abort(); });
  const ask = await openConversation(page);
  const log = ask.getByRole('log');
  const composer = ask.getByRole('textbox', { name: /Ask the go assistant/i });
  await composer.fill('what librarys dose express use');
  await composer.press('Enter');
  await expect(log.locator('table[aria-label="Imported packages"] tbody tr')).toHaveCount(4, { timeout: 20000 });
  await composer.fill('so me a graph');
  await composer.press('Enter');
  const figure = log.locator('figure').last();
  await expect(figure.getByRole('button', { name: 'Imports 4' })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['encodeurl', 'etag', 'httperrors', 'statuses']) {
    await expect(figure.getByRole('button', { name: 'Imports express/' + name })).toBeVisible();
  }
  await expect(figure).not.toContainText('morgan');
  await figure.getByRole('button', { name: /^Imported by [0-9]+$/ }).click();
  await figure.getByRole('searchbox').fill('accesslog');
  await expect(figure.getByRole('button', { name: 'Imported by express/middleware/accesslog' })).toBeVisible();
  await figure.getByRole('button', { name: /^Related [0-9]+$/ }).click();
  await expect(figure.getByRole('button', { name: /Shared upstream owner morgan/i })).toBeVisible();
  await expect(figure).toContainText('ownership only');
  expect(modelCalls).toBe(0);
});
