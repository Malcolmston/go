"""PortCI v1 syntax, validation and execution plan."""

from dataclasses import dataclass
from pathlib import Path
import re

import yaml


class PortError(ValueError):
    """A configuration error suitable for display by the CLI."""


class StrictLoader(yaml.SafeLoader):
    """Small, unambiguous subset of YAML for checked-in CI definitions."""

    depth = 0

    def compose_node(self, parent, index):
        event = self.peek_event()
        if getattr(event, "anchor", None) is not None or getattr(event, "tag", None):
            raise PortError(f"line {event.start_mark.line + 1}: anchors, aliases and tags are disabled")
        if self.depth >= 12:
            raise PortError("document is too deeply nested")
        self.depth += 1
        node = super().compose_node(parent, index)
        self.depth -= 1
        if node.tag.endswith(":int") and not re.fullmatch(r"0|[1-9][0-9]*", node.value):
            raise PortError(f"line {node.start_mark.line + 1}: expected a decimal integer")
        return node

    def construct_mapping(self, node, deep=False):
        result = {}
        for key, value in node.value:
            if not isinstance(key, yaml.ScalarNode) or key.tag != "tag:yaml.org,2002:str":
                raise PortError(f"line {key.start_mark.line + 1}: expected a string key")
            if key.value in result:
                raise PortError(f"line {key.start_mark.line + 1}: duplicate key {key.value!r}")
            result[key.value] = self.construct_object(value, deep=deep)
        return result


COMMANDS = {
    "go.verify": "go mod verify",
    "go.build": "go build ./...",
    "go.test": "go test ./...",
    "go.vet": "go vet ./...",
    "go.race": "go test -race ./...",
}
STAGING = ("git.checkout", "go.stage")
PUBLICATION = ("approval.owner", "r2.publish", "registry.verify")
REQUIRED_CHECKS = ("go.verify", "go.build", "go.test")
EVENTS = {"manual": "workflow_dispatch", "validated": "repository_dispatch"}


@dataclass(frozen=True)
class Stage:
    id: str
    steps: tuple[str, ...]
    timeout: int
    needs: tuple[str, ...]


@dataclass(frozen=True)
class Pipeline:
    name: str
    triggers: tuple[str, ...]
    go: str
    stages: tuple[Stage, ...]


def fields(value, path, required, optional=()):
    if type(value) is not dict:
        raise PortError(f"{path}: expected a mapping")
    extra = set(value).difference(required, optional)
    missing = set(required).difference(value)
    if extra:
        raise PortError(f"{path}: unknown field {min(extra)!r}")
    if missing:
        raise PortError(f"{path}: missing field {min(missing)!r}")


def strings(value, path, choices):
    if type(value) is not list or not value:
        raise PortError(f"{path}: expected a nonempty list")
    for item in value:
        if type(item) is not str or item not in choices:
            raise PortError(f"{path}: expected one of {', '.join(sorted(choices))}, got {item!r}")
    if len(set(value)) != len(value):
        raise PortError(f"{path}: duplicate entries")
    return tuple(value)


def parse(raw):
    fields(raw, "pipeline", ("api", "name", "triggers", "go", "stages"))
    if raw["api"] != "goported/v1":
        raise PortError("api: expected goported/v1")
    if type(raw["name"]) is not str or not re.fullmatch(r"[A-Za-z][A-Za-z0-9 ._-]{0,79}", raw["name"]):
        raise PortError("name: start with a letter and use up to 80 letters, digits, spaces, dots, _ or -")
    if type(raw["go"]) is not str or not re.fullmatch(r"1\.[1-9][0-9]{1,2}\.(0|[1-9][0-9]{0,3})", raw["go"]):
        raise PortError("go: pin an exact version, e.g. '1.25.2'")
    triggers = strings(raw["triggers"], "triggers", EVENTS)
    if type(raw["stages"]) is not list or not 1 <= len(raw["stages"]) <= 12:
        raise PortError("stages: expected 1 to 12 stages")

    names = {"verifier"}
    checks, stages = [], []
    staged = None
    full_validation = False
    operations = set(COMMANDS).union(STAGING, PUBLICATION)
    for i, spec in enumerate(raw["stages"]):
        path = f"stages[{i}]"
        fields(spec, path, ("id", "steps"), ("timeout",))
        name = spec["id"]
        if type(name) is not str or not re.fullmatch(r"[a-z][a-z0-9-]{0,31}", name):
            raise PortError(f"{path}.id: expected a lowercase job ID, e.g. unit-tests")
        if name in names:
            raise PortError(f"{path}.id: duplicate or reserved ID {name!r}")
        names.add(name)
        steps = strings(spec["steps"], f"{path}.steps", operations)
        timeout = spec.get("timeout", 15 if steps == PUBLICATION else 25)
        if type(timeout) is not int or not 1 <= timeout <= 60:
            raise PortError(f"{path}.timeout: expected an integer from 1 to 60 minutes")

        if steps == PUBLICATION:
            if not staged or i != len(raw["stages"]) - 1:
                raise PortError(f"{path}: publication must be last and follow go.stage")
            needs = (staged,)
        elif steps == STAGING:
            if staged or not full_validation:
                raise PortError(f"{path}: go.stage requires one prior job with go.verify, go.build, go.test in order")
            staged = name
            needs = tuple(checks)
        else:
            if staged:
                raise PortError(f"{path}: after staging use [approval.owner, r2.publish, registry.verify]")
            if len(steps) < 2 or steps[0] != "git.checkout" or any(x not in COMMANDS for x in steps[1:]):
                raise PortError(f"{path}: expected git.checkout followed by Go checks, or a complete release stage")
            essential = tuple(x for x in steps if x in REQUIRED_CHECKS)
            if essential != tuple(x for x in REQUIRED_CHECKS if x in steps):
                raise PortError(f"{path}: run go.verify before go.build and go.test")
            full_validation |= essential == REQUIRED_CHECKS
            needs = ("verifier",)
            checks.append(name)
        stages.append(Stage(name, steps, timeout, needs))
    if staged and stages[-1].steps != PUBLICATION:
        raise PortError("go.stage must be followed by [approval.owner, r2.publish, registry.verify]")
    return Pipeline(raw["name"], triggers, raw["go"], tuple(stages))


def load(path: Path):
    with path.open("rb") as stream:
        data = stream.read(65537)
    if len(data) > 65536:
        raise PortError("definition exceeds 64 KiB")
    return parse(yaml.load(data.decode("utf-8"), Loader=StrictLoader))
