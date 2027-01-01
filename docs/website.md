# Website development and operating costs

The Next.js site lives at the repository root. Use Node 22 and the pinned pnpm
version in package.json.

    pnpm install --frozen-lockfile
    pnpm dev
    pnpm typecheck
    pnpm typecheck:tests
    pnpm test
    pnpm build
    pnpm start

The developer server and production prebuild generate the local graph, symbol
and security data from the committed documentation and manifests. Local search
works without Cloudflare credentials. GitHub release history is fetched only when the visitor requests a particular repository, through the cached API. If the API is unavailable, the browser requests only that repository’s public releases directly from GitHub. The aggregate catalog no longer loads every release badge at once, so ordinary browsing requires no GitHub credential.

## Website services

- [Git](https://goported.com/git) opens the selected library in the site, for
  example [Express](https://goported.com/git#repo-express). Its read-only
  /api/git route uses the HOSTED_GIT binding to read public library files,
  tags, branches and commits. Local builds without that binding offer a link
  to the hosted browser. Clones still use git.goported.com.
  Activity covers up to 100 first-parent commits per selected revision.
  The CI/CD badge displays a run result only for an exact commit match.
  Otherwise it links to the revision’s PortCI definition if present. The
  sidebar labels other release runs separately and identifies dry runs. Stars and edited browser forks are local to this
  browser. Use Download patch to keep a copy outside the browser, then
  use the contributor dashboard to submit a change for review.
- [Setup](https://goported.com/repository#setup) covers one-off downloads,
  saving GOPROXY, checking it and removing the saved setting.
- [Go Repository](https://goported.com/repository) opens Setup first.
  [Modules](https://goported.com/repository#modules) browses modules and versions from
  [the Go proxy](https://repository.goported.com/v1/modules). Import paths remain
  `goported.com/<slug>`. The website server requests the catalog and only the selected module's versions.
- [Developers](https://goported.com/developers) links to the [REST API](https://api.goported.com/openapi.json),
  [contribution dashboard](https://api.goported.com/dashboard), and the Streamable HTTP
  endpoint at `https://mcp.goported.com/mcp`.

## Cloudflare D1 documentation search

The website search endpoint and Ask's symbol tool share the `DOCS_SEARCH`
binding to `goported-docs-search`. The index contains public symbol records.
FTS5 ranks names, packages, signatures and documentation with library and kind
filters applied before the limit. If D1 has no match or is unavailable, the
server uses the bundled BM25 ranker with typo tolerance. The browser also
carries a compact offline index.

Run `pnpm prebuild` followed by `pnpm search:sync` with Wrangler access to the
search database before deploying changed documentation. The sync skips a
complete index with the same content hash. It checks row count and a search
result after importing. Each Worker build reads its own versioned table, so
a previous deployment can continue to use its index. Retire unused tables
only after their associated Worker versions are no longer needed for rollback.
The website has no HTTP endpoint for database writes.

Run `node --test scripts/test-d1-search.mjs` to check the importer locally.
After deployment, `/api/health` should report `search: "d1"`.
The production verification script checks the backend and an Express method
query, plus the module catalog and published versions.

## Security data

The Security page displays 12 published advisories inline through
`/api/security/mycve`. They come from the shared MyCVE catalog. Go port
test findings remain separate with their own source and filters.

Store a service token scoped to `read group:cves op:listCves` in the runtime
secret `MYCVE_CATALOG_TOKEN`. The server requests the catalog from MyCVE's
`/api/v1/cves` endpoint. It discards workspace flags and caches public
fields at the edge for five minutes. If the API is unavailable the page shows
a dated snapshot. To refresh that backup with a signed-in MyCVE CLI, run
`node --experimental-strip-types scripts/refresh-mycve.ts` and commit the
generated `app/security/mycve-snapshot.json` with the next site update.

To publish severity totals for one approved project, set `MYCVE_PUBLIC_PROJECT_ID`
and `MYCVE_WORKSPACE_ID` on the server and provide a read-only `MYCVE_TOKEN` as
a runtime secret. Leave the public project ID unset to keep all project data private.
The route checks the project and workspace identity and only returns aggregate
open counts. Responses can be cached for five minutes.

## Optional AI and execution
Without CHAT_MODEL, /ask is documentation search, and /api/chat declines model
requests. To explicitly opt into hosted AI, set CHAT_MODEL (provider/model)
at **build and runtime** in your deployment. Provider usage may cost money.
CHAT_SANDBOX_ENABLED separately opts into isolated code execution; it can
incur sandbox compute charges. Do not expose a private local model server
directly to the internet; a self-hosted model would need a deliberately
configured and authenticated serving environment. No Q&A history is sent to
an external database.

## Retired services
Upstash Search, its reindex job and the private Font Awesome Pro kit are no
longer used by the website. After a successful production deploy and smoke
test, remove unused integration credentials and review/cancel the associated
Upstash subscription in the provider dashboard if it is not used elsewhere.
Removing source-code references alone does not terminate a subscription.
Hosting, domain registration, bandwidth and optional server functions may
still incur costs depending on plan and usage.

## Developer portal and examples

Every library has an editable quick start and a multi-file project. The full
project loads on demand from `public/example-projects`. The browser keeps
edits in memory while the example is open. Copy or download the edited files
to keep them. The Run button and Ctrl/Command + Enter submit source to
`/api/playground`. Opening a page does not start a sandbox.

The playground is independent of chat. Leaving `GO_PLAYGROUND_SNAPSHOT_ID`
unset disables execution while keeping the editor, API and downloads usable.
The Vercel Sandbox SDK uses the project's OIDC identity on Vercel. For local
development use a linked checkout and a fresh `vercel env pull .env.local`.
Keep local credentials out of source control. Sandbox CPU, memory and snapshot
storage can incur charges. The burst limits are best effort, not a spending cap.

### Refresh the Go environment

After changing a pinned dependency, build a new snapshot from a trusted clean
checkout with the same Vercel project selected. Use the following commands.

```sh
pnpm build:graph
node --env-file=.env.local scripts/prepare-playground.mjs
```

The builder downloads dependencies through the Go proxy, compiles every
project and removes the staging source. It prints a snapshot ID only when
all projects compile. Set `GO_PLAYGROUND_SNAPSHOT_ID` for preview, deploy
and verify. Use the same snapshot in production after the preview passes.
The snapshot has no expiration. Retire superseded snapshots after checking
that no retained deployments still need them.

Each run uses a fresh, nonpersistent VM with external networking disabled.
The server supplies the pinned module files. Programs run as an unprivileged
user with no inherited credentials, no interactive input, a 20-second deadline
and bounded text output. Loopback servers work. Generated files disappear
when the VM stops. Visitors should use sample data only.

### Verify a deployment

The following opt-in check launches two real sandbox runs per library. It
edits the default source through Ace, checks that the printed marker arrives,
verifies the exit status and displayed result, and resets the editor. Omit
the library IDs to test the entire catalog.

```sh
node --experimental-strip-types scripts/verify-playgrounds.mjs https://www.goported.com express socketio
```
