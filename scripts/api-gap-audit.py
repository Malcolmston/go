#!/usr/bin/env python3
"""Inventory saved differential results and explicit API coverage, without equating them."""
import argparse
import json
import re
import subprocess
from pathlib import Path


def read_json(path):
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def gitlinks(root):
    links = {}
    manifest = read_json(root / "docs" / "monorepo-inventory.json")
    if manifest:
        for entry in manifest["libraries"]:
            subpath = entry["path"]
            name = "reactcli" if subpath == "react/reactcli" else subpath
            # Use the original commit identity only while its exact source tree
            # is still present. React differs only by the imported CLI tree.
            original = entry["sha"]
            if not (root / subpath / "go.mod").is_file():
                links[name] = (subpath, None)
                continue
            if subpath == "react":
                before = entry["sourceTreeEntries"]
                after = git(root, "ls-tree", "HEAD:react").splitlines()
                unchanged = ([x for x in before if not x.endswith("\treactcli")] ==
                             [x for x in after if not x.endswith("\treactcli")])
            else:
                unchanged = git(root, "rev-parse", "HEAD:"+subpath) == entry["sourceTree"]
            links[name] = (subpath, original if unchanged else git(root, "rev-parse", "HEAD"))
        return links
    for line in git(root, "ls-tree", "HEAD").splitlines():
        meta, name = line.split("\t", 1)
        mode, _, sha = meta.split()
        if mode == "160000":
            links[name] = (name, sha)
    # Only the explicitly supported React CLI nesting; never assume other
    # nested dependencies are separate portfolio libraries.
    if "reactcli" not in links and "react" in links:
        react = root / "react"
        if (react / ".git").exists():
            for line in git(react, "ls-tree", links["react"][1]).splitlines():
                meta, name = line.split("\t", 1)
                mode, _, sha = meta.split()
                if mode == "160000" and name == "reactcli":
                    links["reactcli"] = ("react/reactcli", sha)
        else:
            # A missing checkout must not silently remove a known portfolio entry.
            links["reactcli"] = ("react/reactcli", None)
    return links


def clean(cell):
    return cell.strip().replace("**", "").replace("`", "")


def inventory(text):
    counts = dict.fromkeys(("match", "differs", "missing", "untested", "extra"), 0)
    samples = {k: [] for k in ("missing", "differs", "untested")}
    seen = set()
    header = None
    for line in text.splitlines():
        if not line.lstrip().startswith("|"):
            header = None
            continue
        cells = [clean(c) for c in line.strip().strip("|").split("|")]
        low = [c.lower() for c in cells]
        if "status" in low:
            s = low.index("status")
            g = next((i for i, c in enumerate(low) if
                      re.search(r"\b(go|port|counterpart|equivalent)\b", c)), None)
            u = next((i for i, c in enumerate(low) if
                      re.search(r"upstream|gltf|spec|sql surface|syntax", c)), None)
            if u is None and g not in (None, 0) and s != 0:
                u = 0
            header = (s, g, u) if u is not None and s != u else None
            continue
        if header is None:
            continue
        s, g, u = header
        if max(i for i in header if i is not None) >= len(cells):
            continue
        raw = low[s]
        if "missing" in raw:
            status = "missing"
        elif re.search(r"differs?|partial", raw):
            status = "differs"
        elif "extra" in raw or "go-only" in raw:
            status = "extra"
        elif "untested" in raw or "not tested" in raw:
            status = "untested"
        elif re.search(r"\bmatch(?:es|ed)?\b", raw):
            status = "match"
        else:
            continue
        key = (cells[u], cells[g] if g is not None else "", status, tuple(cells))
        if key in seen:
            continue
        seen.add(key)
        counts[status] += 1
        if status in samples and len(samples[status]) < 25:
            samples[status].append(cells[u])
    return (counts if seen else None), samples


def count(report, *keys):
    for key in keys:
        v = report.get(key)
        if type(v) is int and v >= 0:
            return v
    return None


def row(root, name, subpath, pin, baseline):
    report = read_json(root / "parity" / name / "parity.json")
    coverage = root / "parity" / name / "COVERAGE.md"
    inv, samples = inventory(coverage.read_text(encoding="utf-8") if coverage.is_file() else "")
    r = report or {}
    cases = count(r, "total", "cases", "totalCases", "caseCount")
    matches = count(r, "match", "matches", "matched")
    mismatches = count(r, "mismatch", "mismatches", "differs", "differ")
    deviations = count(r, "deviations", "deviation", "deviationCount")
    flags = []
    if report is None:
        flags.append("no-case-report")
    if inv is None:
        flags.append("no-status-inventory")
    if all(x is not None for x in (cases, matches, mismatches, deviations)) and matches + mismatches + deviations != cases:
        flags.append("case-counts-do-not-reconcile")
    if name == "puppeteer":
        flags.append("indirect-oracle")
    if name == "reactcli":
        flags.append("no-direct-upstream")
    if report and "=>" not in str(r.get("goModule", "")):
        flags.append("check-port-pin")
    if name in baseline and pin != baseline[name].get("pin"):
        flags.append("pin-changed-since-baseline")
    if not (root / subpath / "go.mod").is_file():
        flags.append("submodule-not-initialized")
        has_deviations = None
    else:
        has_deviations = (root / subpath / "API-DEVIATIONS.md").is_file()
    priority = (0 if name in {"react", "reactcli", "puppeteer", "d3"} else
                1 if (inv or {}).get("missing", 0) >= 50 or (mismatches or 0) >= 25 else
                2 if inv is None or "case-counts-do-not-reconcile" in flags else 3)
    return dict(library=name, path=subpath, pin=pin, priority=priority,
                upstream=r.get("upstream"), reportedCases=cases, reportedMatches=matches,
                reportedMismatches=mismatches, reportedDeviations=deviations,
                inventoryRows=sum(inv.values()) if inv is not None else None,
                inventory=inv, flags=flags, examples=samples,
                hasDeviationDocument=has_deviations)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    root = args.root.resolve()
    baseline_data = read_json(root / "data" / "port-gap-audit.json") or {}
    baseline = {r["library"]: r for r in baseline_data.get("libraries", [])}
    rows = [row(root, name, path, pin, baseline) for name, (path, pin) in gitlinks(root).items()]
    if not rows:
        raise SystemExit("No library sources found")
    rows.sort(key=lambda r: (r["priority"], -(r["inventory"] or {}).get("missing", -1),
                            -(r["reportedMismatches"] if r["reportedMismatches"] is not None else -1),
                            r["library"]))
    output = args.output or root / "data" / "port-gap-current.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"schemaVersion": 1, "snapshot": git(root, "rev-parse", "HEAD"),
                                  "scope": "saved artifacts, not fresh original executions",
                                  "libraries": rows}, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} libraries to {output}")


if __name__ == "__main__":
    main()
