# GoPorted Git & Go Registry edge

The Cloudflare Worker `goported-git-edge` serves a protected, publicly readable Git repository origin at `git.goported.com` and a standard Go module proxy at `repository.goported.com` (aliases: `registry.goported.com` and `repositry.goported.com`). It uses a **private** R2 bucket (`goported-git-registry`), with no public bucket access and no API for arbitrary uploads.

The initial snapshot is goported.com/registry-demo@v0.1.0. The frozen legacy-versions.json lists historical versions available via the public Go proxy. New first-party releases appear through [PortCI](../portci/README.md) after validation and explicit approval. Version lists and latest selection merge that history with the approved R2 index. Unapproved versions never fall through to upstream.

Use the standard proxy with the public Go proxy as a fallback for dependencies outside GoPorted:

```sh
GOPROXY=https://repository.goported.com,https://proxy.golang.org,direct go get goported.com/react@latest
```

`GET /v1/modules` lists first-party R2 publications and the currently supported public module paths with their respective sources. On the Git hostname, `/v1/repositories` includes hosted repositories and R2 snapshots; on registry hostnames it lists the R2 publications. The native writable origin in `../git` is a separate service for future durable POSIX storage. The 106 migrated library repositories are hosted in the Cloudflare Artifacts namespace `goported`, exposed by smart Git HTTP on `git.goported.com`. Clone/fetch requests mint short-lived repository-scoped read tokens. The public gateway denies every receive-pack request (even requests carrying credentials), and never forwards caller authorization to the backend. Maintainers use the private Artifacts control plane with separately provisioned short-lived repo-scoped write credentials. The existing R2 demo remains a separate read-only snapshot.

## Routes

- Both hostnames: `GET /health` (reports R2 catalog readiness and explicitly reports an empty/uninitialized catalog), `GET /v1/repositories`, `GET /v1/repositories/<name>`.
- Git: native clone through `https://git.goported.com/<name>.git`, with Git object/ref files exclusively selected from a published snapshot manifest; `GET /<name>?go-get=1` returns canonical module metadata.
- Registry: standard `GET /goported.com/<name>/@v/list`, `GET /goported.com/<name>/@latest`, `GET /goported.com/<name>/@v/<version>.info|.mod|.zip`. The Git host also exposes an equivalent `/go/` prefix.
- Unsupported or unpublished modules/repositories and unlisted Git files return 404. HEAD is supported for registry and snapshot routes; POST is allowed only for approved Git upload-pack reads; receive-pack is denied.

Git itself tries smart HTTP discovery first; approved `info/refs` responses intentionally use the standard dumb HTTP format so native Git falls back to reading packed objects. The snapshot includes actual repository history and objects created by native Git. No sensitive configuration or Git hooks are served.

The public catalog metadata contract matches the native service:

```json
{"repositories":[{"name":"registry-demo","description":"...","module":"goported.com/registry-demo","modules":["goported.com/registry-demo"],"gitUrl":"https://git.goported.com/registry-demo.git"}]}
```

## Build and verify the demonstration

Prerequisites: Node.js 20+, Git, Python 3, Go (for testing), a Cloudflare CLI authenticated to the correct account.

```sh
npm test
(cd demo && GOWORK=off go test ./...)
npm run stage:demo
```

The tests locally exercise actual `git ls-remote`, `git clone`, `git fsck` and Go module download against the same Worker handler using a private in-memory/filesystem R2 adapter. The generated `staged/objects` tree contains only reviewed demo source-derived artifacts. The staging script creates a deterministic commit and tag, packs the Git objects, creates the canonical version-prefixed module ZIP, and writes `staged/upload-plan.json` with SHA-256 and size for each object.

The manifest lives at `catalog/v1.json`. All Git object paths are scoped by repository + immutable content-derived snapshot identifier. A module version has fixed keys under `modules/<module>/<version>/release.{info,mod,zip}`. The Worker uses the manifest to whitelist every Git file and published Go release. Version metadata and R2 keys use canonical semantic versions; Go proxy artifact request filenames use the Go escape convention (e.g. `v1.0.0-!r!c.1.info` for `v1.0.0-RC.1`). Unlisted R2 objects cannot be read through it.

## Initial operator publication

1. Confirm the private R2 bucket exists and is empty for the **initial** demonstration; do not overwrite any existing catalog or versions.
2. Review `staged/upload-plan.json` and the source files in `demo/`. Upload each listed object at its exact key, in the listed order, with `catalog/v1.json` **last**. The guarded operator command checks the current catalog and every planned key, verifies staged hashes, rechecks every key before upload, reads each uploaded object back, and publishes the catalog last:
   ```sh
   node scripts/publish-initial.mjs staged --check-only
   GOPORTED_CONFIRM_INITIAL_PUBLISH=goported-git-registry node scripts/publish-initial.mjs staged --publish
   ```
   It defaults to the repository's installed Wrangler CLI; set `WRANGLER_BIN` only if needed. It refuses any existing version, snapshot object, or catalog even if identical. Wrangler does not provide an atomic conditional put, so use this initial-only command with exclusive operator access to the new bucket. If interrupted, the catalog is never activated until all artifact uploads have completed; recover manually after auditing any unreachable partial objects.
3. Deploy the Worker using `wrangler deploy` in this directory. The Wrangler config declares both custom domains. Do not enable a public R2 endpoint.
4. Verify native Git and registry endpoints using the public hostnames:
   ```sh
   git ls-remote https://git.goported.com/registry-demo.git
   git clone https://git.goported.com/registry-demo.git
   curl -fsS https://registry.goported.com/goported.com/registry-demo/@v/list
   GOPROXY=https://registry.goported.com go mod download -json goported.com/registry-demo@v0.1.0
   ```
   Public Go checksum verification should remain enabled for regular module consumers. A newly staged, local fixture is tested with checksum verification disabled only within that isolated local test environment (it is not yet publicly resolvable).

For normal `go get goported.com/registry-demo` without a custom GOPROXY, the apex GoPorted website must return correct `go-import` metadata for this new module and preserve existing GitHub mappings. The site should only consult this fixed Git metadata origin when a slug is not already known and validate exact module name and URL, then advertise the standard `mod https://registry.goported.com` Go discovery tag for first-party modules. Public checksum discovery depends on the real public vanity and Git origins being reachable.

### Tested macOS Git HTTP/2 compatibility issue

Public HTTPS Git object retrieval via both HTTP/1.1 and independent HTTP/2 curl requests was verified byte-for-byte. On the tested Mac, Apple Git 2.54.0 (Apple Git-157) encountered HTTP/2 stream protocol errors with mismatched response headers when cloning across multiple HTTP/2 requests. The worker prohibits intermediary transformations and serves fixed-length small artifacts, but this client/edge compatibility issue persisted. Native Git clone over command-scoped HTTP/1.1 was verified repeatedly, including complete repository object integrity checks:

```sh
git -c http.version=HTTP/1.1 clone https://git.goported.com/registry-demo.git
git -C registry-demo fsck --full
git -C registry-demo -c http.version=HTTP/1.1 fetch
```

This does not require changing the user's global Git configuration or Cloudflare's zone-wide protocol settings. The standard Go registry HTTP endpoints remain available independently of the Git clone transport.

## Subsequent approved releases

Use the [PortCI dashboard](https://git.goported.com/ci) to review releases from new hosted tags. Only the owner can approve the exact staged digest. PortCI writes immutable blobs and receipts and updates the discovery index. The Git edge remains a read-only consumer. Preserve the demonstration catalog and never rerun the initial single-repository upload against a nonempty bucket.

Tag updates, SSH, pull requests, remote Git pushes, server-side builds, and interactive Git administration are not implemented by this read-only edge. Preserve the native writable Git service for an eventual durable writable origin. The Worker enforces a Cloudflare rate-limit binding of 240 requests per minute per Cloudflare-provided client IP, fails closed if the binding/IP is missing, and explicitly rejects other methods. Use additional edge controls, Git pack size limits, cache rules for immutable artifacts, and protected bucket credentials as the catalog grows.

## Repository browser and protection

Visit https://git.goported.com/ in a browser to search and browse the hosted library repositories. Each page supports branch/tag selection, directory and text-file views, paginated references and first-parent commit history. The JSON root remains available to non-browser clients. Source is escaped, file previews are limited to 256 KiB, and repository reads are limited to the published allowlist. No client-side credentials or scripts are required.

Public users can clone and fetch, but cannot create, edit, push, force-push, or delete repositories or references through the public gateway. The separate contributor API at https://api.goported.com accepts authenticated, scoped, owner-specific pending submissions and independent review decisions. Approval never publishes a commit. Only trusted maintainers with administrative access to the private Artifacts backend should issue write credentials or publish reviewed code. Backend write tokens are repository-scoped, not branch-scoped: do not distribute them to contributors. Branch review and publication enforcement for private operator workflows remain an administrative responsibility.

### Repository insights and releases

Each hosted repository now includes Releases and Insights tabs. Contributions
are aggregated from up to 1,000 real first-parent commits on the selected
reference, by UTC author date, for the last 365 days. The UI explicitly labels
the history cap and does not attribute names to verified account identities.
Releases use the same immutable registry indexes as the Go proxy, distinguishing
historical public versions from approved R2 publications and linking exact
version artifacts. The public tree, Git smart HTTP, and registry remain read-only.

Account stars and private hosted forks are handled by the separate review
worker. See [review service](../review/README.md) for the authorization,
storage and credential restrictions.
