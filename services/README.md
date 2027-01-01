# GoPorted platform services

GoPorted's website and API services have independent deployments. The existing site, package documentation, graph and GitHub module discovery remain intact.

| Host | Component | Deployment |
| --- | --- | --- |
| `goported.com` | Existing website and Go vanity module discovery | Existing Cloudflare Worker |
| `api.goported.com` | Standalone contribution API and public catalog | Cloudflare Worker + D1 |
| `mcp.goported.com/mcp` | MCP Streamable HTTP gateway | Cloudflare Worker with first-party API service binding |
| `git.goported.com` | First-party reviewed Git snapshots; native Smart HTTP service available separately | Cloudflare Worker + private R2; write-enabled Native Git requires persistent POSIX origin |
| `registry.goported.com` | Go module registry and standard GOPROXY protocol | Cloudflare Worker + private R2 |
| `ai.goported.com` | Reserved for a future independent AI service | Deferred; not enabled |

## Contribution lifecycle

1. A verified contributor receives a short-lived token scoped to submissions. Package additions, versions, upgrades/patches and fixes are separate contribution kinds.
2. A contributor creates a pending submission and can retrieve, search, replace, update or withdraw it. Fixes carry optional GitHub issue references and MyCVE/CVE tags as metadata.
3. A distinct maintainer reviews it; neither the API nor the MCP service executes code, modifies repositories or publishes packages from user-submitted information.
4. An approved contribution is handed to a trusted release process. In first-party Git, independent operator tooling controls canonical branches and tags; releases are immutable.

A proposal is not a published package. Existing catalog reads are derived from GoPorted's published metadata and GitHub-backed packages retain their original routes. The main site feature flag `GOPORTED_FIRST_PARTY_GIT=true` enables additional vanity discovery only after the new Git service is reachable and trusted. It never overrides an existing GitHub-backed module mapping. Approved first-party modules advertise the standard `mod` discovery tag pointing to the dedicated module proxy; Git clone URLs remain in the repository catalog.

## Verification and deployment

- `cd services/api && npm test` (Node 22.13+ with SQLite support)
- `cd services/mcp && npm test`
- `cd services/git && GOWORK=off go test -race ./...`
- `cd services/git-edge && npm test`
- `node services/smoke-platform.mjs` verifies the deployed public endpoints and MCP catalog. Optional positional arguments are file paths to temporary contributor and independent reviewer tokens; never pass a raw token, and clean up QA data and credentials afterward.

The API, MCP, Git, and registry Workers can be deployed independently using the explicit service configs in their directories. The manual GitHub Actions production workflow is optional and requires a dedicated, narrowly scoped `CLOUDFLARE_PLATFORM_API_TOKEN` repository secret (Workers deployment/custom domains, the contribution D1 database, and R2 bucket bindings) plus `CLOUDFLARE_ACCOUNT_ID`. Do not reuse a broad account token or store credentials in source.

Self-service OAuth/onboarding, GitHub/MyCVE event synchronization, automatic package publication and the write-enabled first-party Git production origin are separate integrations that are not enabled by default. Use the detailed READMEs in each component for configuration, security boundaries and deployment steps.
