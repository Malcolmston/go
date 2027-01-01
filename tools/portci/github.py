"""Lower the checked PortCI plan to a GitHub Actions workflow."""

import yaml

from language import COMMANDS, EVENTS, STAGING, PUBLICATION


PINS = {
    "checkout": "3d3c42e5aac5ba805825da76410c181273ba90b1",
    "setup-go": "924ae3a1cded613372ab5595356fb5720e22ba16",
    "setup-python": "ece7cb06caefa5fff74198d8649806c4678c61a1",
    "setup-node": "a0853c24544627f65ddf259abe73b1d18a591444",
    "upload-artifact": "ea165f8d65b6e75b540449e92b4886f43607fa02",
    "download-artifact": "d3f86a106a0bac45b974a628896c90dbdf5c8093",
}

PUBLISHER = "services/release-publisher"
ARTIFACT = "goported-verified-release"
STAGED = "${{ runner.temp }}/staged"
ARGS = '"$RELEASE_MODULE" "$RELEASE_VERSION" "$RELEASE_COMMIT"'
MAIN = "github.ref == 'refs/heads/main'"
SOURCE = f'python3 {PUBLISHER}/source.py {ARGS} "$RUNNER_TEMP/source"'
GOPATH_ENV = {
    "GOWORK": "off", "GOTOOLCHAIN": "local", "GOPROXY": "https://proxy.golang.org",
    "GOSUMDB": "sum.golang.org", "GOPRIVATE": "",
}
INPUTS = {
    "module": "Canonical Go module (goported.com/name)",
    "version": "Exact reviewed Git semver tag",
    "commit": "Full approved Git commit SHA",
}


def action(tool, **params):
    return {"uses": f"actions/{tool}@{PINS[tool]}",
            "with": {k.replace("_", "-"): v for k, v in params.items()}}


def checkout():
    return action("checkout", submodules=False, persist_credentials=False)


def setup_go(version):
    return action("setup-go", go_version=version, cache=False)


def setup_python():
    return action("setup-python", python_version="3.12")


def verifier(go):
    return {
        "runs-on": "ubuntu-latest",
        "steps": [
            checkout(), setup_go(go), setup_python(),
            action("setup-node", node_version="24", package_manager_cache=False),
            {"name": "Check PortCI language and generated workflow",
             "run": "python3 -m pip install --disable-pip-version-check -r tools/portci/requirements.txt\n"
                    "python3 tools/portci/portci.py diff\n"
                    "python3 -m unittest discover -s tools/portci -v"},
            {"run": "python3 -m unittest -v test_publish", "working-directory": PUBLISHER},
            {"run": "GOWORK=off go test ./...", "working-directory": PUBLISHER + "/stage"},
            {"run": "npm test", "working-directory": "services/git-edge"},
        ],
    }


def checking_steps(steps, go):
    commands = [COMMANDS[op] for op in steps[1:]]
    return [
        checkout(), setup_go(go), setup_python(),
        {"name": "Verify hosted Git tag and main ancestry", "run": SOURCE},
        {"name": "Run " + ", ".join(steps[1:]),
         "working-directory": "${{ runner.temp }}/source",
         "env": GOPATH_ENV,
         "run": 'set -euo pipefail\ntest "$(go list -m)" = "$RELEASE_MODULE"\n' + "\n".join(commands)},
    ]


def staging_steps(go):
    return [
        checkout(), setup_go(go), setup_python(),
        {"name": "Independently fetch and verify source and Go checksum",
         "run": "set -euo pipefail\n" + SOURCE + "\n"
                f'GOWORK=off GOTOOLCHAIN=local go -C {PUBLISHER}/stage run . "$RUNNER_TEMP/source" '
                f'{ARGS} "$RUNNER_TEMP/staged"\n'
                r"""printf '### Release awaiting maintainer approval\n\nModule: %s\n\nVersion: %s\n\nCommit: %s\n' """
                + ARGS + ' >> "$GITHUB_STEP_SUMMARY"'},
        action("upload-artifact", name=ARTIFACT, path=STAGED, if_no_files_found="error", retention_days=7),
    ]


def publishing_steps(go):
    return [
        checkout(), setup_python(),
        {"run": f"python3 -m pip install --disable-pip-version-check -r {PUBLISHER}/requirements.txt"},
        action("download-artifact", name=ARTIFACT, path=STAGED),
        {"name": "Confirm registry understands the immutable release index",
         "run": "set -euo pipefail\n"
                "curl --fail --silent --show-error https://repository.goported.com/health | "
                """jq -e '.status=="ok" and .releaseIndexVersion==1' >/dev/null"""},
        {"name": "Publish content once and promote with conditional catalog update",
         "env": {"AWS_ACCESS_KEY_ID": "${{ secrets.R2_RELEASE_ACCESS_KEY_ID }}",
                 "AWS_SECRET_ACCESS_KEY": "${{ secrets.R2_RELEASE_SECRET_ACCESS_KEY }}"},
         "run": 'set -euo pipefail\ntest -n "$AWS_ACCESS_KEY_ID" && test -n "$AWS_SECRET_ACCESS_KEY"\n'
                f'python3 {PUBLISHER}/publish.py "$RUNNER_TEMP/staged" {ARGS}'},
        setup_go(go),
        {"name": "Verify first-party bytes and fresh Go download",
         "run": f'set -euo pipefail\npython3 {PUBLISHER}/verify_live.py "$RUNNER_TEMP/staged" "$RELEASE_MODULE" "$RELEASE_VERSION"'},
    ]


def workflow(pipeline):
    events = {"pull_request": {"paths": [
        ".goported/ci.yml", "tools/portci/**", ".github/workflows/registry-release.yml",
        "services/release-publisher/**", "services/git-edge/**",
    ]}}
    if "manual" in pipeline.triggers:
        events["workflow_dispatch"] = {"inputs": {
            key: {"description": description, "required": True, "type": "string"}
            for key, description in INPUTS.items()
        }}
    if "validated" in pipeline.triggers:
        events["repository_dispatch"] = {"types": ["goported-release-validated"]}
    allowed = " || ".join(f"github.event_name == '{EVENTS[t]}'" for t in pipeline.triggers)
    jobs = {"verifier": verifier(pipeline.go)}
    for stage in pipeline.stages:
        job = {
            "needs": stage.needs[0] if len(stage.needs) == 1 else list(stage.needs),
            "if": f"{MAIN} && ({allowed})",
            "runs-on": "ubuntu-latest", "timeout-minutes": stage.timeout,
        }
        if stage.steps == PUBLICATION:
            job["environment"] = "registry-release"
            job["concurrency"] = {"group": "goported-registry-publication", "cancel-in-progress": False}
            job["steps"] = publishing_steps(pipeline.go)
        elif stage.steps == STAGING:
            job["steps"] = staging_steps(pipeline.go)
        else:
            job["steps"] = checking_steps(stage.steps, pipeline.go)
        jobs[stage.id] = job
    return {
        "name": pipeline.name,
        "on": events,
        "permissions": {"contents": "read"},
        "env": {"RELEASE_" + k.upper(): "${{ inputs." + k + " || github.event.client_payload." + k + " }}"
                for k in INPUTS},
        "jobs": jobs,
    }


class WorkflowDumper(yaml.SafeDumper):
    def ignore_aliases(self, data):
        return True

    def increase_indent(self, flow=False, indentless=False):
        return super().increase_indent(flow, False)


def string(dumper, value):
    return dumper.represent_scalar("tag:yaml.org,2002:str", value,
                                   style="|" if "\n" in value else None)


WorkflowDumper.add_representer(str, string)


def render(pipeline):
    header = "# Generated by PortCI. Edit .goported/ci.yml, then run python3 tools/portci/portci.py build.\n"
    return header + yaml.dump(workflow(pipeline), Dumper=WorkflowDumper, sort_keys=False, width=4096)
