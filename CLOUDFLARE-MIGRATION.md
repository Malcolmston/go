# Cloudflare migration (staging)

This branch adds a separate Cloudflare Workers preview for the existing Next.js app. It must not replace production until functional parity is verified. The Vercel workflow and registrar settings remain unchanged during staging.

## Build and preview

Use Node 22+ and pnpm 10.33.0. Clone without recursive submodules (the project has a cyclic submodule graph).

```sh
pnpm install --frozen-lockfile
pnpm cf:build
pnpm cf:preview
# In a second terminal, using the preview URL:
pnpm cf:verify http://127.0.0.1:8787
```

The preview uses OpenNext and static asset hosting on Workers. The build additionally copies the generated corpus into Wrangler text modules so the existing synchronous data loaders can read it from the Workers virtual filesystem. The read-only smoke test passed locally and on the deployed Cloudflare preview for the core APIs, all 106 library routes and all 106 Go vanity imports. Preview: https://goported-migration-preview.malcolmstone11.workers.dev (deployment version 2c5ff7e1-3279-4942-a63f-22d241f3e385). Native sandbox and parity execution, assistant, and Sentry production settings are not migrated yet. The preview bundle was 8.75 MiB compressed, so monitor the 10 MiB Workers Paid bundle limit as the corpus grows. The preview config has no custom domain and does not request access to Vercel snapshots or credentials. Cloudflare observability is sampled to avoid excessive log charges. The adapter requires Next 15.5.31 or later in the 15.5 series.

To deploy the preview from an already authorized Cloudflare CLI:

```sh
pnpm cf:deploy:preview
```

## Production gates

- Test all library pages, documentation, Go vanity import discovery (`?go-get=1`), search, GraphQL, release and security pages, and static assets on the actual Workers runtime.
- Replace Vercel snapshot-based playground and sandbox parity services with isolated, short-lived Cloudflare compute. Preserve no-secret/no-network isolation where required, file/output/time bounds, rate limits, cleanup and cost controls. Native Go binaries and other language processes cannot execute directly inside Workers.
- Migrate the prepared live-parity artifacts and test the existing evidence and identity checks for each runner. Regenerate and verify the example dependency cache for all 106 libraries; do not reuse Vercel snapshot IDs.
- Migrate the assistant's model provider from Vercel AI Gateway to an approved Cloudflare-compatible provider; verify streaming, grounding, and optional isolated execution.
- Configure Sentry runtime, browser DSN and build-time source-map upload through encrypted secrets, not committed files. Review any remaining Upstash or other credentials for actual usage.
- Set up GitHub deployment to Cloudflare, retaining nonrecursive checkout and the existing checks. Do not run the Vercel and Cloudflare production pipelines in parallel indefinitely.
- Copy DNS records into the Cloudflare zone before changing authoritative nameservers. Attach both apex and www hostnames, preserve redirects and TLS, and verify Go module resolution.
- Remove only this project's Vercel deployment, credentials, and associated sandbox resources after production health/feature verification; do not touch other Vercel projects or the domain registration before the registrar transfer completes.

The domain was registered with Vercel on 2027-01-01. Vercel's 60-day transfer restriction applies separately from DNS hosting; check registrar eligibility around 2027-03-02. Keep the domain registered and renewed until transfer completes.
