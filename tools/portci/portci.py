#!/usr/bin/env python3
"""Compile a GoPorted pipeline to a reviewable GitHub Actions workflow."""

import argparse
import difflib
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

import yaml

from github import render
from language import load, PortError

ROOT = Path(__file__).resolve().parents[2]
DEFINITION = ROOT / ".goported/ci.yml"
WORKFLOW = ROOT / ".github/workflows/registry-release.yml"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check", "plan", "build", "diff"])
    parser.add_argument("--file", type=Path, default=DEFINITION, help="PortCI definition")
    parser.add_argument("--output", type=Path, help="workflow to write or compare")
    args = parser.parse_args()
    try:
        pipeline = load(args.file)
        if args.command == "check":
            print(f"Valid PortCI v1 pipeline: {pipeline.name}")
            return 0
        if args.command == "plan":
            print(f"{pipeline.name}  |  Go {pipeline.go}  |  {', '.join(pipeline.triggers)} on main")
            print("verifier  |  compiler, workflow drift, publisher and registry tests")
            for job in pipeline.stages:
                print(f"{job.id}  |  needs {', '.join(job.needs)}  |  {job.timeout}m  |  " +
                      " -> ".join(job.steps))
            return 0

        if not args.output and args.file.resolve() != DEFINITION.resolve():
            raise PortError("supply --output when building or comparing an alternate pipeline")
        output = args.output or WORKFLOW
        if output.resolve() == args.file.resolve():
            raise PortError("output must differ from the source definition")
        expected = render(pipeline)
        if args.command == "diff":
            actual = output.read_bytes().decode("utf-8")
            if actual != expected:
                sys.stderr.writelines(difflib.unified_diff(
                    actual.splitlines(True), expected.splitlines(True),
                    fromfile=str(output), tofile="regenerated workflow"))
                raise PortError("workflow differs from PortCI source. Run the build command")
            print("Workflow matches the PortCI definition.")
            return 0

        output.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
            tmp.write(expected.encode("utf-8"))
        try:
            os.chmod(tmp.name, 0o644)
            os.replace(tmp.name, output)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
        print(f"Wrote {output}")
        return 0
    except (ValueError, OSError, yaml.YAMLError) as exc:
        print(f"portci: {args.file}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
