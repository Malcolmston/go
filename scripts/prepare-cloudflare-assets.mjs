// Include the generated corpus in the Workers virtual filesystem (/bundle).
// OpenNext traces these files, but Wrangler must upload them as modules.
import { mkdir, copyFile } from 'node:fs/promises';
const target = new URL('../.open-next/api/_data/', import.meta.url);
await mkdir(target, { recursive: true });
for (const file of ['graph.json', 'symbols.json', 'search-version.json', 'parity.json', 'examples.json', 'security.json']) {
  await copyFile(new URL('../api/_data/' + file, import.meta.url), new URL(file, target));
}

await copyFile(new URL('./cloudflare-sentry-worker.mjs', import.meta.url), new URL('../.open-next/sentry-worker.mjs', import.meta.url));
