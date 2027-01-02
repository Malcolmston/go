# GoPorted MCP service

A standalone Cloudflare Worker for `https://mcp.goported.com/mcp`. It exposes fixed, named GoPorted operations to MCP clients; the website remains independent, and no GoPorted-specific AI model is needed. The Worker is dependency-free and handles non-streaming JSON responses over Streamable HTTP. The current `2026-07-28` protocol and legacy `2025-11-25`, `2025-06-18`, and `2025-03-26` versions are supported (no deprecated HTTP+SSE, resumable sessions, server-initiated messages, sampling, or remote code execution).

## Connect

Set your MCP client's remote server URL to `https://mcp.goported.com/mcp` and use its Streamable HTTP transport. Public reads do not require a token. Contribution calls require an API-issued, user-specific first-party GoPorted bearer token with the appropriate submission scope. Clients must be able to configure the Authorization header manually. This version does not provide an independent dynamic OAuth authorization server or account-consent interface, so a client that only supports OAuth sign-in cannot make authenticated contribution calls yet.

Example client configuration (client-specific config syntax may vary):

```json
{
  "mcpServers": {
    "goported": {
      "url": "https://mcp.goported.com/mcp",
      "transport": "streamable-http"
    }
  }
}
```

Legacy initialize example:

```sh
curl -sS https://mcp.goported.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"example","version":"1.0"}}}'
```

### Public tools

| Tool | Purpose |
| --- | --- |
| `list_libraries` | Libraries, package/symbol counts, parity metadata |
| `search_documentation` | Public documentation, symbols, and signatures |
| `search_packages` | Packages by name/path with optional library filter |
| `get_package` | Package summary, import and reverse-import relationships, related packages |
| `list_versions` | Version records for a repository where the website has coverage |
| `site_status` | Catalog health and index coverage |
| `get_parity_summary` | Published aggregate parity counts, upstream version and date; not a live run |
| `list_parity_runner_coverage` | Library IDs and prepared case counts from the public runner catalog; no execution |
| `get_documentation_coverage` | Documented package and symbol counts |
| `list_documentation_examples` | Documented example counts by package; no source, output or execution |
| `list_first_party_repositories` | Curated first-party public Git repositories, canonical clone URLs and module paths |
| `list_platform_repositories` | Public Git repository index, including hosted-only repositories |
| `get_repository_metadata` | Single first-party Git repository metadata |
| `list_registry_modules` | Published module index and publication sources |
| `list_package_dependencies` | Paginated direct or reverse package relationships |
| `list_registry_versions` | Published Go proxy version list for a first-party module |
| `get_registry_latest_version` | Latest published version and version timestamp from the dedicated registry |

Browser landing: `GET /` with HTML Accept. Machine-readable tool directory: `GET /tools`. The four new metadata tools use the bound standalone API and do not forward bearer credentials. Resources: `goported://catalog`, `goported://mcp-guide`. Data comes from fixed website API operations; no arbitrary HTTP URLs or GraphQL are accepted. Upstream data coverage is limited to the published GoPorted index. Aggregate quality tools distinguish published measurements and runner-catalog presence from an actually observed live run. Example counts describe documented examples, not runnable playground availability; larger per-library document bundles return explicit unavailable counts with a public library URL instead of downloading an excessive response. The dedicated Git and Go registry tools read only fixed public metadata endpoints at `git.goported.com` and `registry.goported.com`; they do not fetch Git objects, Go module archives, arbitrary hosts, or publishing endpoints. A first-party repository catalog is distinct from the website’s full catalog of existing mirrored libraries, and published module versions reflect only registry releases. Tool and resource outputs are data rather than instructions to execute.

### Authenticated contribution tools

| Tool | Required scope | Effect |
| --- | --- | --- |
| `submit_package` | `submissions:write` | Create a proposed package record |
| `submit_version` | `submissions:write` | Create a proposed version record |
| `submit_patch` | `submissions:write` | Submit patch metadata for review |
| `request_fix` | `submissions:write` | Request or propose maintenance work for review |
| `list_my_submissions` | `submissions:read` | List own status metadata |
| `get_my_submission` | `submissions:read` | Read own submission's status metadata |

The Worker asks the GoPorted API's first-party authentication service to identify a user and validate scopes over a Cloudflare service binding. It does not forward credentials to any third party or to the public website. Contribution writes are pending review records only. No MCP tool executes code, applies patches, approves submissions, changes registry state, exposes private fix contents or lists another user's submissions. Use the dedicated API with the appropriate role for editing/removing pending records or authorized review actions.

### Deployment

Prerequisites: Cloudflare account and `goported.com` zone, suitable Wrangler CLI, GoPorted API Worker deployed as `goported-api` and reachable using the `API` service binding, and permission to bind the custom domain `mcp.goported.com`.

```sh
npm test
wrangler deploy --config wrangler.toml
```

Do not expose internal or reviewer credentials. Configure additional exact browser origins in `MCP_ALLOWED_ORIGINS` as a comma-separated list only if required. The default allows GoPorted HTTPS origins; native/server MCP clients normally send no Origin. The Worker rejects unrecognized browser origins, bounds request/response sizes and upstream timeouts, and enforces Cloudflare Rate Limiting (`MCP_RATE_LIMIT`: nominal 60 requests/min per trusted connecting IP per edge location). This is approximate edge mitigation, not a strict global quota. The production configuration fails closed if the rate limit binding is absent.

Deploy and verify API first, then the MCP Worker. Smoke test `/health`, initialize/discover, `tools/list`, one catalog search, and an unauthorized contribution call. Verify a contribution with a non-privileged test token in a review-only environment before inviting external clients. Revoke test credentials afterward.

Tests use the Node.js built-in test runner and mock both upstream website requests and service-bound API calls. They check transport negotiation and headers, argument validation, authentication, scopes, ownership and response filtering, fixed upstream targets, origin filtering, limits, and transport errors. Integration and production tests are separate.

Protocol reference: <https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http> and <https://modelcontextprotocol.io/specification/2026-07-28/server/discover>.
