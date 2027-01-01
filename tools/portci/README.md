# PortCI v1

Edit [the release definition](../../.goported/ci.yml) to change GoPorted's CI
for verified Git tags. The compiler converts the definition to a
[GitHub Actions workflow](../../.github/workflows/registry-release.yml).
GitHub runs the jobs and enforces the environment approval. Running the
compiler locally never contacts the registry or executes package code.

## Edit and verify a pipeline

From the repository root with Python 3.12, run the following commands.

```sh
python3 -m venv tools/portci/.venv
. tools/portci/.venv/bin/activate
python3 -m pip install -r tools/portci/requirements.txt

python3 tools/portci/portci.py check
python3 tools/portci/portci.py plan
python3 tools/portci/portci.py build
python3 tools/portci/portci.py diff
python3 -m unittest discover -s tools/portci -v
```

Commit the definition and generated workflow together. The verifier on pull
requests checks that the generated file matches the definition byte for byte.
An invalid definition leaves the last generated file intact. The schema
directive in the YAML enables completion in editors supporting YAML Language
Server. Cross-stage checks run in the compiler.

## Example release

```yaml
api: goported/v1
name: GoPorted verified release publishing
triggers: [manual, validated]
go: '1.25.2'
stages:
  - id: validate
    steps: [git.checkout, go.verify, go.build, go.test]
  - id: quality
    timeout: 40
    steps: [git.checkout, go.vet, go.race]
  - id: stage
    steps: [git.checkout, go.stage]
  - id: publish
    steps: [approval.owner, r2.publish, registry.verify]
```

Here `validate` and `quality` run on separate runners in parallel after
`verifier`. Both must pass before `stage` starts. The repository's default
definition omits the optional `quality` job. For checks alone, omit the last
two jobs. Try the [checks-only example](verify-only.yml) without touching
the release workflow.

```sh
python3 tools/portci/portci.py plan --file tools/portci/verify-only.yml
python3 tools/portci/portci.py build --file tools/portci/verify-only.yml --output /tmp/portci-checks.yml
```

## Language reference

Each file defines one pipeline. Use a single YAML document up to 64 KiB.
All top-level fields are required. Unknown keys, duplicate keys, anchors,
aliases, tags, raw shell instructions and custom expressions are rejected.

| Field | Meaning |
|---|---|
| `api` | The language version, currently `goported/v1`. |
| `name` | Workflow display name up to 80 characters. Start with a letter. |
| `triggers` | Select `manual`, `validated`, or both. Pull request checks are always included. |
| `go` | Exact Go version including patch number. |
| `stages` | One to twelve jobs. Each has a unique `id`, ordered `steps` and optional `timeout` in minutes. |

Start IDs with a lowercase letter and use lowercase letters, digits and hyphens
up to 32 characters. The compiler reserves `verifier`. A timeout must be an
integer from 1 to 60. It defaults to 25 minutes for checks and staging, 15 for
publication. Quote names or IDs that YAML would otherwise read as booleans.

| Operation | What the generated job does |
|---|---|
| `git.checkout` | Checks the hosted repository allowlist, the tag's exact commit, main ancestry, module file and license filename. |
| `go.verify` | Runs `go mod verify`. |
| `go.build` | Runs `go build ./...`. |
| `go.test` | Runs `go test ./...`. |
| `go.vet` | Runs `go vet ./...`. |
| `go.race` | Runs `go test -race ./...`. |
| `go.stage` | Compares the tagged tree to the canonical Go module and checksum database, then stores verified files for seven days. |
| `approval.owner` | Places the publish job in the `registry-release` environment. Its required reviewer and main-only rule are configured in GitHub. |
| `r2.publish` | Checks registry readiness, writes immutable content and a receipt, then updates the discovery index conditionally. |
| `registry.verify` | Checks the first-party response, artifact hashes and a fresh Go download. |

Every check job begins with `git.checkout` and contains one or more Go
checks. A release requires one job with `go.verify`, `go.build` and `go.test`
in that order. The last two jobs of a release must use the exact staging
and publishing sequences in the example. The stage job fetches fresh source.
Only the publishing step references R2 environment secrets. The compiler
cannot create the GitHub environment or enforce reviewer settings by itself.

## Run a release after deployment

On `main`, manual dispatch takes `module`, `version` and `commit`. Supply a
canonical GoPorted path, its semver tag and the full 40-character commit SHA.
The `validated` trigger accepts the same fields in the `client_payload` of a
`goported-release-validated` repository dispatch. An authenticated upstream
caller must send this event. Both paths run the same checks. The registry
must already support release index v1, and the version must be available
through the public Go proxy and checksum database for staging.

See the [publisher runbook](../../services/release-publisher/README.md) for
storage, credential and recovery details. Verify the required reviewer and
branch policy before enabling a release in another repository.
