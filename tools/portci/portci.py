#!/usr/bin/env python3
"""Check or preview a native git.goported.com PortCI pipeline locally."""

import argparse
from pathlib import Path
import sys

import yaml

from language import load, PortError, PUBLICATION

DEFINITION = Path(__file__).resolve().parents[2] / ".goported/ci.yml"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check", "plan"])
    parser.add_argument("--file", type=Path, default=DEFINITION, help="PortCI definition")
    parser.add_argument("--release", action="store_true", help="require a complete release pipeline")
    args = parser.parse_args()
    try:
        pipeline = load(args.file)
        release = pipeline.stages[-1].steps == PUBLICATION
        if args.release and not release:
            raise PortError("a release requires staging and owner-approved publication")
        kind = "release" if release else "checks only"
        if args.command == "check":
            print(f"Valid PortCI v1 pipeline ({kind}): {pipeline.name}")
            return 0
        print(f"{pipeline.name}  |  Go {pipeline.go}  |  {', '.join(pipeline.triggers)}  |  {kind}")
        print("verifier  |  validate PortCI definition")
        for job in pipeline.stages:
            print(f"{job.id}  |  needs {', '.join(job.needs)}  |  {job.timeout}m  |  " +
                  " -> ".join(job.steps))
        return 0
    except (ValueError, OSError, yaml.YAMLError) as exc:
        print(f"portci: {args.file}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
