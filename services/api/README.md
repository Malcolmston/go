# GoPorted contribution API

Standalone Cloudflare Worker for `api.goported.com`. The website's existing routes and production package catalog are separate. This service stores contribution submissions in D1 and never downloads, executes, or automatically publishes submitted material.

## Routes

All contribution routes require a bearer token. Public routes include the catalog endpoints below plus `GET /`, `GET /health` (includes database readiness), and `GET /openapi.json`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | /v1/auth/me | Token principal and permitted scopes |
| GET | /v1/{kind} | List caller's submissions |
| GET | /v1/{kind}/search?q=... | Search caller's submissions |
| POST | /v1/{kind} | Create a pending contribution |
| GET | /v1/{kind}/{id} | Retrieve a contribution |
| PUT | /v1/{kind}/{id} | Replace all pending content |
| PATCH | /v1/{kind}/{id} | Partially update pending content |
| DELETE | /v1/{kind}/{id} | Withdraw pending contribution (audited, not permanently deleted) |
| POST | /v1/{kind}/{id}/review | Record independent reviewer approval/rejection |

Public catalog routes (no authentication; same edge rate limit):
- `GET /v1/catalog/libraries`: library summaries and package/symbol counts.
- `GET /v1/catalog/packages?q=...&library=...&limit=...`: package metadata, limits 1–100.
- `GET /v1/catalog/package?id=...`: exact package import path and public metadata.
- `GET /v1/catalog/docs?q=...&limit=...`: public documentation symbol summaries and snippets, limits 1–50.

These use fixed GraphQL operations with validated variables against the public GoPorted website catalog. They do not accept caller-supplied GraphQL, arbitrary URLs, or forward credentials. List totals refer to returned records, not an exhaustive count. Catalog access never returns private submission records, source code, or private security advisories.

Kinds: `packages`, `versions`, `patches`, `fixes`. All lists paginate with `limit` (1–100), `offset` (0–10000), optional `state` and `q`; reviewers can explicitly add `review=1` to list/get across owners. Default lists omit withdrawn submissions. Approved, rejected, and withdrawn states are terminal. Items carry revision and ETag (send If-Match on mutations to protect against stale edits). Concurrent server-side updates are checked with conditional updates. Reviews are decisions only: a separate maintainer publication process is still required.

Required input: title, package (import path), summary. Versions require version; other kinds may provide it. Optional HTTPS sourceURL, patchURL, GitHub issueURL. Fixes additionally support cveTags (MyCVE or CVE issue-tag identifiers) and mode (request or propose, the latter requiring patchURL). These reference fields are review metadata, not synchronized with external services. No arbitrary raw diff, exploit content processing, code execution, repository write, or dependency publication route exists.

All responses from contribution routes are private, owner-scoped, no-store. Fix submissions are likewise private, including after review; a reviewer may access them explicitly. Audit triggers record create, edit, and review/withdraw events without storing duplicate sensitive content in the audit trail.

## Deployment

1. Install a current Wrangler CLI (or use the project's existing one). Requires Node 22+; tests use built-in SQLite.
2. Create or select the D1 database `goported-platform-api`.
3. Copy `wrangler.example.jsonc` to `wrangler.jsonc` and replace the D1 ID. Verify the two rate-limit namespace IDs are unused in the account and unique to this service. The binding names are DB, API_RATE_LIMIT, and API_MUTATION_LIMIT. Missing bindings fail closed.
4. `wrangler d1 migrations apply DB --remote`.
5. `wrangler deploy` (Cloudflare automatically manages the custom domain; confirm the domain and D1 target).
6. Verify `https://api.goported.com/health`, OpenAPI, unauthorized 401, and a scoped authenticated CRUD lifecycle.
7. For production, review retention and access policies before inviting contributors. Cloudflare rate limits are per location, not a global billing or usage ceiling. Default edge limits are approximately 120 requests/min per client IP and 20 mutations/min per principal. Requests lacking a trusted client IP share one bucket. Consider additional Cloudflare WAF and usage controls.

## Authentication and provisioning

A trusted operator provisions a short-lived opaque 256-bit random credential only after identifying the contributor. No public signup, identity federation, GitHub OAuth application, or automatic token issuance has been enabled. Use independent contributor and reviewer identities. Never share the reviewer token with an agent or expose any token through frontend source, repository commits, public terminal transcripts, URLs, or analytics. Store tokens in a credential manager.

Example issuing a contributor token locally (use an operator-controlled private directory outside the repository):

```sh
umask 077
node scripts/issue-token.mjs --principal contributor-123 --days 30 \
  --scopes submissions:read,submissions:write \
  --token-file /private/path/contributor.token --sql-file /private/path/contributor.sql
wrangler d1 execute DB --remote --file /private/path/contributor.sql
rm /private/path/contributor.sql
```

The SQL includes only the SHA-256 token hash, principal, scopes, and expiration. Deliver the credential through a private credential store, not chat. Reviewer provisioning uses submissions:read,submissions:review. Revocation can be performed by an operator using `UPDATE api_tokens SET revoked_at=datetime('now') WHERE token_hash = ?` with the verified credential hash. Rotation uses a new token and revokes the old one.

A future self-service deployment should integrate an established identity provider using authorization code + PKCE or short-lived first-party OAuth access tokens. Existing site/GitHub/third-party identity must be verified server-side; don't trust usernames or scope strings submitted by clients.

## Tests

Run `npm test` from this directory. Integration tests run the migration against actual SQLite and verify API request/response behavior using a D1-compatible prepared-statement adapter; rate bindings are mocked. Production deployment still needs a live smoke test.

## Example authenticated submission

```sh
curl -sS https://api.goported.com/v1/packages \
  -H "Authorization: Bearer $GOPORTED_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Propose formatting library","package":"goported.com/example","summary":"A library for formatting text"}'
```

The result remains pending; it does not publish a Go module. Use /openapi.json for the complete API contract.
