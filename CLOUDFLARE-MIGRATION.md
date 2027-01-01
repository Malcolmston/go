# Cloudflare migration — production website cutover

On 2027-01-01 the owner approved moving the public site to Cloudflare while native execution remains disabled. The existing Worker (internal name `goported-migration-preview`) now serves both the apex and www hostnames. The Vercel project is retained for rollback and the registration remains with Vercel. This is not full functional parity yet.

## Verified live

- The Cloudflare zone is active using `dante.ns.cloudflare.com` and `marge.ns.cloudflare.com`; the registry delegation and public TLS were verified. The original Vercel DNS records were copied before delegation. The apex and www use managed Worker records; the existing wildcard Vercel CNAME is retained temporarily. The existing CAA records are preserved.
- Public HTTPS returned 200 for both hosts before reinstating the original www-to-apex 307 redirect; the Cloudflare redirect preserves the path and query string. Always Use HTTPS is enabled.
- `pnpm cf:verify https://goported.com` passed against production: core APIs, all 106 library routes and all 106 Go vanity import paths. A direct Go CLI lookup also succeeded: goported.com/react returned v0.1.0 and v0.2.0.
- The assistant uses Workers AI and documentation tools. Live streaming and searchSymbols execution were verified against the production hostname (HTTP 200, streamed text, tool output, normal finish). A Python urllib probe was blocked by the zone’s browser-integrity protection with Cloudflare 1010; the Node fetch smoke test and direct Go CLI lookup succeeded. The assistant is limited to 2,048 output tokens, 3 requests/minute per IP and 20 requests/minute per Cloudflare location (approximate rate limits, not a hard global budget).
- Sentry browser DSN and a dedicated CI source-map token are configured. The Cloudflare-specific Next.js Sentry entrypoint was deployed (version ec34f6d2-4a71-4583-80e3-465bd8b46d88); Node, Edge and browser source maps uploaded successfully. Sentry received production server request, page view, page dwell, interaction and component dwell logs from an opted-in synthetic browser session. Sampled trace and error symbolication verification remains pending. Cloudflare observability is sampled to avoid excessive log charges.

## Build and deployment

Use Node 22+ and pnpm 10.33.0. Clone without recursive submodules (the project has a cyclic submodule graph).

```sh
pnpm install --frozen-lockfile
pnpm cf:build
pnpm cf:preview
# In a second terminal:
pnpm cf:verify http://127.0.0.1:8787
```

OpenNext serves the existing Next.js app and static assets on Workers; the build copies the corpus into Wrangler text modules for synchronous data loaders. The compressed Worker bundle is approximately 8.8 MiB, close to the 10 MiB Workers Paid limit. Monitor this as the corpus grows. The adapter requires Next 15.5.31 or later in the 15.5 series.

**The following command deploys the live site, not a disposable preview:**

```sh
pnpm cf:deploy
pnpm cf:verify https://goported.com
```

The production manual workflow is prepared, not yet run or merged. Repository secrets for Cloudflare account ID and Sentry DSN are set. Cloudflare rejected the creation of a per-Worker scoped deployment token through CLI OAuth; configure an account-owned token with Editor scoped to this Worker through Cloudflare, then set it as the GitHub encrypted secret. Do not grant account-wide Workers write access merely to work around the rejection. The workflow requires explicit production confirmation on main. The current deployment uses the production telemetry label.

## Remaining gates before Vercel removal

- Replace Vercel snapshot-based playground and live parity services with isolated, short-lived Cloudflare compute. Preserve no-secret/no-network isolation where required, file/output/time bounds, rate limits, cleanup and cost controls. Native Go binaries and other languages cannot execute directly inside Workers.
- Migrate the live-parity artifacts and test evidence and identity checks for each runner. Regenerate and verify example dependency caches for all 106 libraries without reusing Vercel snapshot IDs.
- Verify optional assistant isolated execution; native sandbox flags remain disabled.
- Sentry browser/server logs and source-map uploads verified; check sampled traces and error symbolication. Review other credentials for actual use.
- Finish and test GitHub deployment and transition off the Vercel pipeline.
- Remove the temporary wildcard Vercel DNS record once any remaining subdomain dependencies are ruled out. Remove only this project's Vercel deployment, credentials and associated sandbox resources following production feature parity; do not touch other Vercel projects or the domain registration before registrar transfer.

The domain was registered with Vercel on 2027-01-01. The 60-day registrar transfer restriction is separate from DNS hosting; check eligibility around 2027-03-02. Keep registration and renewal intact until transfer completes.
