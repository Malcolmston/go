# PortCI on GoPorted Git

[PortCI](https://git.goported.com/ci) watches the 156 hosted repositories
in Cloudflare Artifacts. The scheduler, approval API and publisher run in
the goported-portci Worker. There are no GitHub Actions or GitHub webhooks
in this path. Public Git pushes remain disabled.

## Explore a pipeline

Choose a recent run on the [PortCI dashboard](https://git.goported.com/ci)
or open the CI/CD view for a module in [Git](https://goported.com/git).
Replay highlights the recorded inputs and controller milestones in order.
It runs locally in the browser, with no retry, approval or publication.
Select a node or numbered row for the recorded command lines, elapsed times,
exit codes and merged stdout/stderr. Elapsed time sums the measured operations
in that node. It excludes queue time and waiting for approval. A timeout has
no exit code. Worker operations have an event log instead of a shell command.
Older runs retain their original error and have no retroactive command logs.

The command supervisor reads a rolling 16 KiB tail, strips terminal controls
and redacts likely credentials before returning up to 2,048 characters per
command. It prioritizes the failed command when fitting the 56 KiB payload.
All retained logs are public. Keep sensitive information out of test output.
Paths under the temporary working directory appear as `$WORK`.

The module view also previews the plan from `.goported/ci.yml` at the selected
commit. **Preview plan** shows configured stages, including the approval gate
when present. **View pipeline JSON** exposes the nodes, edges and states behind
either diagram. Drag cards to rearrange them or pan on the background. Use
the wheel or zoom controls, arrow keys to pan and 0 to fit the diagram.

## Releasing a package

1. Commit the [release definition](../../.goported/ci.yml), matching root
   go.mod and a reviewed LICENSE, LICENCE or COPYING file to hosted main.
   Above v1, include the major suffix in the module path. Use the private Git
   maintainer path to tag a reviewed commit with a new version such as v1.2.3.
   Ordinary commits do not grant a release. Never move or reuse a tag.
2. Each minute, the Worker scans one fifth of the catalog and claims one job,
   prioritizing approved releases. A fresh container verifies the tag, main
   ancestry, YAML, root license filename, module, build, tests and Go checksums.
   It compares the tagged source against the public Go proxy under sum.golang.org.
   Delayed upstream visibility can require a validation retry.
3. When a run shows **Awaiting approval**, review the linked source, license,
   version, SHA and receipt digest. In a trusted terminal with GOPORTED_TOKEN
   set to the existing owner token, use the command in the pending row.
   Never put this credential in a repository, package job or browser form.
   The Worker checks api.goported.com/v1/auth/me for the configured owner
   and submissions:publish scope. Contribution reviews and package approvals
   are separate. A license filename does not establish the right to publish.
4. The scheduler rechecks the approval, tag and exact staged bytes. It writes
   content-addressed R2 blobs, creates the immutable version receipt, updates
   the discovery index conditionally, and verifies .info, .mod and .zip
   through repository.goported.com before marking a run **Published**.

## Operations

- GET /ci/health shows scan times in epoch milliseconds. GET /ci/repos shows
  YAML presence and main-branch blockers. GET /ci/runs lists up to 150 runs
  with pending releases first. A configured repository still needs to pass
  validation and approval on its release tag.
- GET /ci/runs/{id}/trace returns the public pipeline model for one run.
  D1 stores the current validation and publication attempts in run_traces.
  New attempts supersede earlier logs for that phase. The list only returns
  a presence flag so loading history doesn't download every command log.
- POST /ci/runs/{id}/approve accepts `{"commit":"<sha>","digest":"<digest>"}`.
  POST /ci/runs/{id}/retry accepts the same payload for a publication failure
  or just the commit for a failed validation. Both require the owner's bearer
  token. A dry run cannot be approved, retried or promoted via HTTP.
- D1 stores leases, runs and the approval log. A 10-minute lease permits
  recovery after interruption. A read-back failure may leave a version visible
  after the successful catalog update. Retry the approved digest only.
- Validation uses disposable Linux containers running Go 1.25.2. The overall
  deadline is 240 seconds. Package checks run with a different non-root UID
  and an offline syscall filter. Dependency downloads and Go checksum checks
  require outbound access. The container has no R2 credentials. The runner
  accepts a maximum combined artifact size of 14 MiB.
- legacy-tags.json and ../git-edge/legacy-versions.json record the cutover.
  Do not regenerate them as part of routine deployments. Doing so could
  silently admit unreviewed versions. The gate controls the first-party proxy.
  Other proxies and direct Git may independently resolve public tags.
- ../go-discovery serves go-get=1 on hosted import paths. Ordinary site
  requests pass through to the existing custom domain. Regenerate its routes
  via `node services/go-discovery/configure.mjs` if the allowlist changes.

## Tests

Use Node 24, Python 3.12 with PyYAML, Git and Go 1.25.2 from the site root.

```sh
python3 tools/portci/portci.py check --release
python3 -m unittest discover -s tools/portci
node --test services/shared/portci-model.test.mjs services/portci/*.test.mjs services/go-discovery/*.test.mjs services/git-edge/test/*.test.mjs
python3 services/portci/rollout.py --file .goported/ci.yml --verify --jobs 4
node services/portci/replay-e2e.mjs
```

Run the opt-in replay on a trusted test host. It downloads the pinned
historical uuid v0.2.0 source, runs the Go build, tests and stager, and
exercises approval and publication with fixture credentials, Git metadata,
SQLite and memory storage. An empty consumer cache downloads through a
loopback proxy and checks bytes and Go checksums. It makes no remote writes.

The rollout CLI inventories by default. Install missing definitions with
`--repo NAME --apply` or `--apply-all` using authenticated Wrangler. The tool
checks the previous main tip, refuses conflicting definitions, adds only the
YAML, and verifies the public remote.

## Deploy

Use authorized Wrangler from the site root. Apply the idempotent D1 schema before
deploying the trace reader, including on existing installations. The
`PortCI runner image` workflow builds and tests the runner on native Linux,
then exports an OCI artifact with a one-day retention period. Verify its
checksums, upload the tested image to the managed registry and confirm the
manifest digest before pinning it in the Worker configuration.

```sh
wrangler d1 execute goported-portci --remote --file services/portci/schema.sql
wrangler deploy -c services/go-discovery/wrangler.jsonc
wrangler deploy -c services/git-edge/wrangler.toml
wrangler deploy -c services/portci/wrangler.jsonc
```

For runner changes build from the site root, exercise isolation on native
Linux amd64, push to the managed registry, then pin the returned image digest
in wrangler.jsonc before deploying.

```sh
docker build --platform linux/amd64 --provenance=false -f services/portci/runner/Dockerfile -t goported-portci:$TAG .
docker run --rm --platform linux/amd64 goported-portci:$TAG python3 -m unittest -v test_runner
wrangler containers push goported-portci:$TAG
```
