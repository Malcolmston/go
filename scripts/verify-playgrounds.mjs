// Explicit, billable smoke test. Never part of the normal build or test suite.
// node --experimental-strip-types scripts/verify-playgrounds.mjs https://www.goported.com [library ...]
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { LIBS } from '../src/data.ts';

const [, , url, ...requested] = process.argv;
if (!url) throw new Error('Pass a deployment URL. This starts two real sandboxes per selected library.');
const base = new URL(url).origin;
const ids = LIBS.map(lib => lib.id);
const queue = requested.length ? requested : ids;
assert(queue.every(id => ids.includes(id)), 'Unknown library');
const total = queue.length;
const failures = [];
let passed = 0;
let nextStart = 0;
const browser = await chromium.launch();

async function check(page, id, variant) {
  if (variant === 'project') await page.locator('#' + id + '-tab-examples:enabled').click();
  const box = page.locator(variant === 'quick' ? '.gp-quick' : '.portal-example-code');
  await box.locator('.gp-editor[data-state="ready"] .ace_editor').waitFor();
  // Ace renders only the visible rows. On phones a project introduction
  // can fill the entire editor before the package declaration.
  await box.locator('.ace_keyword, .ace_storage, .ace_comment, .ace_string').first().waitFor({ state: 'attached' });
  const field = box.locator('textarea.ace_text-input');
  const marker = 'verified-' + id + '-' + variant;
  // Use the final page origin after a domain redirect, e.g. www to apex.
  const endpoint = new URL('/api/playground', page.url()).href;
  // Wait for layout and navigation to settle before typing into Ace.
  await box.locator('.ace_scroller').click({ position: { x: 16, y: 13 } });
  await field.focus();
  const mac = await page.evaluate(() => /Mac/.test(navigator.platform));
  await page.keyboard.press(mac ? 'Meta+End' : 'Control+End');
  await page.keyboard.insertText('\nfunc init() { println("' + marker + '") }\n');
  await box.getByText('Edited', { exact: true }).waitFor();

  for (let attempt = 0; attempt < 2; attempt++) {
    const start = Math.max(Date.now(), nextStart);
    nextStart = start + 1060;
    await delay(start - Date.now());
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'POST',
        { timeout: 46000 }),
      box.locator('.gp-run').click(),
    ]);
    assert(response.request().postDataJSON().files['main.go'].includes(marker));
    if (response.status() === 429 && !attempt) {
      nextStart = Math.max(nextStart, Date.now() + 16000);
      continue;
    }
    const result = await response.json();
    assert.equal(response.status(), 200, result.error);
    assert.equal(result.exitCode, 0, result.stderr.slice(0, 350));
    assert(result.stderr.includes(marker), 'Edited source did not execute');
    await box.locator('.gp-output .gp-success').waitFor();
    await box.locator('.gp-stderr').filter({ hasText: marker }).waitFor();
    await box.getByRole('button', { name: 'Reset' }).click();
    await box.locator('.gp-output').waitFor({ state: 'detached' });
    ++passed;
    console.log('PASS', id, variant, result.durationMs, 'ms');
    return;
  }
}

async function worker(width, theme) {
  const page = await browser.newPage({ viewport: { width, height: 880 }, colorScheme: theme, reducedMotion: 'reduce' });
  page.setDefaultTimeout(18000);
  page.on('pageerror', e => failures.push([page.url(), e.message.slice(0, 140)]));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.locator('.view.active').first().waitFor();
  while (queue.length) {
    const id = queue.shift();
    try {
      await page.locator('nav.tabs a.tab[href="/lib/' + id + '"]').first().dispatchEvent('click');
      await page.locator('#' + id + '-tab-overview:enabled').waitFor();
    } catch (error) {
      console.error('FAIL routing', id, error.message.slice(0, 250));
      failures.push([id, 'routing']);
      continue;
    }
    for (const variant of ['quick', 'project']) {
      try {
        await check(page, id, variant);
      } catch (error) {
        console.error('FAIL', id, variant, error.message.slice(0, 450));
        failures.push([id, variant]);
      }
    }
  }
  await page.close();
}

try {
  await Promise.all([worker(1360, 'light'), worker(390, 'dark'), worker(1160, 'dark')]);
  console.log('Verified', passed, 'of', total * 2, 'runs at', base, 'Failures', JSON.stringify(failures));
  if (failures.length || passed !== total * 2) process.exitCode = 1;
} finally {
  await browser.close();
}
