# GoPorted Git and Go module origin

This is a separate, native Go service for `git.goported.com`. It uses the installed Git Smart HTTP backend rather than simulating the Git protocol. Existing GitHub-hosted GoPorted libraries remain unchanged. Only expressly registered, provisioned first-party repositories are discoverable here.

## Interfaces

| Route | Behavior |
| --- | --- |
| `GET /health` | Process health |
| `GET /v1/repositories` | Sorted, public repository registry |
| `GET /v1/repositories/<name>` | Public name, description, canonical module, allowed major paths, Git URL |
| `GET /<name>?go-get=1` | Go vanity metadata with canonical `goported.com/<name>` prefix |
| `GET /<name>.git/info/refs?service=git-upload-pack` and `POST /<name>.git/git-upload-pack` | Public standard Git clone/fetch |
| `GET /<name>.git/info/refs?service=git-receive-pack` and `POST /<name>.git/git-receive-pack` | Token-authenticated standard Git push to proposal branches only |
| `GET /go/<module>/@v/list` | Published tags |
| `GET /go/<module>/@latest` | Latest stable published release, or latest pre-release |
| `GET /go/<module>/@v/<version>.{info,mod,zip}` | Immutable module release artifacts |

Example metadata (once an operator registers and provisions this illustrative repository):

```json
{
  "name": "example",
  "description": "A reviewed GoPorted module",
  "module": "goported.com/example",
  "modules": ["goported.com/example", "goported.com/example/v2"],
  "gitUrl": "https://git.goported.com/example.git"
}
```

The apex website should use this registry for vanity resolution only when its existing GitHub module mapping did not match the import path. It must validate the exact name, module, URL and origin, then emit the `go-import` tag, and keep existing mappings intact. API and MCP catalog integrations may consume this public metadata; neither service has direct publish or Git-admin capabilities.

## Local development

Prerequisites: Go 1.22+, Git with the native `git-http-backend` program, persistent local storage.

```sh
cp registry.example.json registry.local.json
mkdir -p data
# Edit registry.local.json to contain only approved first-party names.
export GIT_REGISTRY_FILE="$PWD/registry.local.json"
GOWORK=off go test -race ./...
GOWORK=off go build -o git-host .
./git-host
```

Environment: `GIT_DATA_DIR` (defaults to `./data`), `GIT_REGISTRY_FILE` (defaults to the data directory's `registry.json`), `GIT_LISTEN` (defaults to loopback port 8080); optional `GIT_BIN`, `GIT_HTTP_BACKEND`, and `GO_BIN` program overrides. The default registry is empty and fails closed for all package/repository operations.

## Provisioning and contributions

Use a registry record such as:

```json
{"repositories":[{"name":"example","description":"Example module","majorPaths":["v2"]}]}
```

Repository names are restricted to lowercase ASCII slugs; major paths (v2 and higher) must be explicitly registered. Restart the service after editing registry configuration. Provision the empty repository with the operator-only command:

```sh
./git-host init-repo example
```

The operator can import an approved initial commit from a trusted local repository using native Git's local filesystem transport:

```sh
git --git-dir="$PWD/data/repos/example.git" fetch /path/to/reviewed/repository main:refs/heads/main
```

The public clone URL is `https://git.goported.com/example.git`. To allow authenticated proposal pushes, add `writeTokenSHA256` to that repository's registry record with the hexadecimal SHA-256 digest of a cryptographically random, high-entropy credential generated and stored by the operator. Store the secret in a secure credential manager; never put the raw token in the registry, repo, URL, or logs. Omit the field to disable all HTTPS pushes for that repo. Use Basic Auth username `git` and the token as the password via a trusted Git credential manager. Repository-specific credentials must be rotated when ownership changes; the registry should be kept private to the origin and its public endpoints redact the digest.

Example contributor flow (using an already configured credential manager):

```sh
git clone https://git.goported.com/example.git
cd example
git switch -c proposals/topic
# Make and commit a reviewed proposal locally.
git push origin HEAD:refs/heads/proposals/topic
```

The installed server-side pre-receive hook rejects updates to main, other protected branches, and **all tags** over HTTP. Git's receive safeguards deny non-fast-forward updates and deletion. A missing or changed hook disables authenticated pushes. The operator must review proposals, not automatically merge them. Package and fix requests live in the contribution API; they are not instructions to execute code or release anything. Only trusted maintainers using the private origin tooling update canonical branches/tags after review. The public Git service does not run builds or package code.

## Publishing Go modules

Published module artifacts are never replaced or deleted through the HTTP service. Issue a new version rather than rewriting a tag or release. The initial implementation supports canonical tagged semantic versions (not arbitrary pseudoversions) and known lowercase module paths. It accepts normal prerelease tags and explicit v2+ module paths.

After an approved merge, create an immutable release tag on the private origin using Git's local maintainer tooling. For example, after reviewing and promoting a commit to main:

```sh
git --git-dir="$PWD/data/repos/example.git" tag v1.0.0 refs/heads/main
```

Obtain the official Go module download artifacts for that exact tag with `go mod download -json goported.com/example@v1.0.0` after Git/vanity access is live, or from a trusted release pipeline that generates canonical Go module ZIPs. During bootstrap, a release operator can use scoped `GOPROXY=direct GONOSUMDB=goported.com/example` for the operator's single command to retrieve owned module artifacts directly; do not globally disable the checksum database. Copy the returned Info, GoMod and Zip files into a release staging directory as `v1.0.0.info`, `v1.0.0.mod` and `v1.0.0.zip`. For uppercase prereleases, use the Go-escaped filenames (e.g. `v1.0.0-!r!c.1.info` for tag `v1.0.0-RC.1`) while passing the canonical tag to the publish command.

```sh
./git-host publish goported.com/example v1.0.0 /path/to/approved-artifacts
```

The publish command exclusively locks that version, checks the approved Git tag, compares go.mod and all supplied archive files against the corresponding tagged Git tree, invokes Go's module tooling against a local temporary file proxy to validate the module ZIP and checksum format, and atomically installs the completed directory into the persistent release store. The trusted release pipeline remains responsible for generating a **complete canonical archive** from the reviewed tag. No compilation, tests, or package execution are performed by this HTTP service or publish command. Duplicate publications are rejected. Published release URLs are cacheable and immutable.

Clients need no special settings when using standard Go vanity discovery via the apex domain. A client wanting the first-party proxy can use a command-scoped override with fallback:

```sh
GOPROXY=https://git.goported.com/go,https://proxy.golang.org,direct go mod download goported.com/example@v1.0.0
```

Keep Go's default checksum verification enabled for publicly released modules. The proxy does not proxy third-party packages and returns a normal 404 for unowned modules.

## Production hosting and Cloudflare

A plain Cloudflare Worker, R2 object store, or disposable container alone is **not** an appropriate writable Git repository filesystem. Native Git needs durable POSIX storage and atomic filesystem operations. Deploy the supplied Docker Compose setup on a persistent Linux origin with a backed-up named volume, then map `git.goported.com` to the origin through a Cloudflare Tunnel or authenticated HTTPS reverse proxy. The compose port is loopback-only, so the origin is not opened to the internet directly. Configure TLS on the public hostname, no token material in logs, and bypass caching for Git requests; cache immutable Go artifact responses only. Apply request/concurrency/resource limits at the edge and keep Git and Go patched. Ensure the host has a stable service lifecycle, backup/restore testing, disk monitoring, and restricted operator access.

The Docker image includes Git and Go for the operator CLI and runs as a non-root service account. Initial deployment uses an empty registry and no write credentials. Avoid public registration of arbitrary repository names. Contributions are reviewed before administrator promotion. The service currently does not implement user accounts, distributed Git storage, SSH hosting, web-based code navigation, a background CI runner, or a managed certificate/Tunnel setup. Those require separate configuration. Do not make a DNS change until the durable origin is running and clone, proposal-push, tag protection, proxy download, and health checks pass on that deployment.
