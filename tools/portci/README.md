# PortCI v1

PortCI reads `.goported/ci.yml` directly from a Git tag on
`git.goported.com`. Commit the definition to the package repository before
tagging a release. The native runner checks that the tagged definition
matches the approved release policy. A local check cannot grant approval,
run package code, or publish a version.

## Validate a definition locally

From the repository root, use Python 3.12 and run these commands.

```sh
python3 -m venv tools/portci/.venv
. tools/portci/.venv/bin/activate
python3 -m pip install -r tools/portci/requirements.txt
python3 tools/portci/portci.py check --release
python3 tools/portci/portci.py plan --release
python3 -m unittest discover -s tools/portci -v
```

`check` validates the YAML and stage dependencies. `plan` prints the
trigger, toolchain, dependencies, timeouts and ordered steps. Both commands
are read-only and accept `--file PATH`. The optional `--release` flag
requires the complete validation, staging and publication sequence.

For a local preview of checks alone, run
`python3 tools/portci/portci.py plan --file tools/portci/verify-only.yml`.
The release runner requires a complete pipeline.

## Release definition

Use [the checked-in definition](../../.goported/ci.yml) as the source of
truth. The following example illustrates the required order.

```yaml
api: goported/v1
name: GoPorted verified release publishing
triggers: [tag]
go: '1.25.2'
stages:
  - id: validate
    steps: [git.checkout, go.verify, go.build, go.test]
  - id: stage
    steps: [git.checkout, go.stage]
  - id: publish
    steps: [approval.owner, r2.publish, registry.verify]
```

A tag starts validation for an eligible repository. The runner verifies the
tagged commit, its ancestry on main, the release definition and the module
before publication. Staging waits for every check to pass. Owner approval
is required before writing immutable artifacts to R2. The last step verifies
the published release through the registry.

## Language rules

Use one UTF-8 YAML document of up to 64 KiB. All five top-level fields are
required. Unknown fields, duplicate keys, YAML anchors, aliases, explicit
types and shell commands are rejected. [The JSON schema](ci.schema.json)
supports editor completion. Run `check` to validate cross-stage constraints.

| Field | Meaning |
|---|---|
| `api` | The literal version `goported/v1`. |
| `name` | Up to 80 characters starting with a letter. |
| `triggers` | Exactly `[tag]`. |
| `go` | Exact toolchain version, including the patch number. |
| `stages` | One to twelve stages with unique `id`, ordered `steps` and optional `timeout` in minutes. |

Start each ID with a lowercase letter and use lowercase letters, digits and
hyphens up to 32 characters. PortCI reserves `verifier` for configuration
checks. A timeout must be an integer from 1 to 60. It defaults to 25 minutes
for checks and staging, and 15 minutes for publication.

Every check stage starts with `git.checkout` followed by one or more of
`go.verify`, `go.build`, `go.test`, `go.vet` or `go.race`. A release
needs one stage containing the first three Go operations in that order.
The final two stages must use the exact step sequences shown above.
The [checks-only example](verify-only.yml) includes optional vet and race checks.
