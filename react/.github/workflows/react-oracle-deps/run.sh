#!/usr/bin/env bash
# Run the same upstream oracles in CI or in an isolated local checkout.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
deps=".github/workflows/react-oracle-deps"
harness="rsc/testdata/roundtrip/node_modules"
if [[ -e "$harness" || -L "$harness" ]]; then
  echo "Refusing to replace an existing $harness; use a clean checkout" >&2
  exit 1
fi

work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/react19-oracles.XXXXXX")"
linked=0
cleanup() {
  if [[ "$linked" == 1 && -L "$harness" && "$(readlink "$harness")" == "$work/19.2.9/node_modules" ]]; then
    rm -- "$harness"
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT

# Separate versions are intentional: SSR's all-ready byte oracle pins 19.2.7,
# while the boundary, Children and Flight comparators require 19.2.9.
for version in 19.2.7 19.2.9; do
  mkdir -p "$work/$version"
  cp "$deps/$version/package.json" "$deps/$version/package-lock.json" "$work/$version/"
  npm ci --prefix "$work/$version" --ignore-scripts --no-audit --no-fund
done

# The Flight comparator is an ESM script that resolves its actual dependencies
# relative to the harness. NODE_PATH alone does not affect ESM resolution.
ln -s "$work/19.2.9/node_modules" "$harness"
linked=1

export GOWORK=off
export NODE_ENV=development
export REACT_ORACLE_NODE_MODULES="$work/19.2.7/node_modules"
export REACT_SSR_ORACLE_DIR="$work/19.2.7"
export REACT_ERROR_BOUNDARY_ORACLE_DIR="$work/19.2.9"
export REACT_CHILDREN_ORACLE_DIR="$work/19.2.9"
export RSC_ROUNDTRIP=1

go test -race -count=1 -json   -run '^(TestReact19LiveHookOracle|TestSSRStreamReact19Live|TestLiveReact19ErrorBoundary|TestChildrenLiveReact|TestRoundTrip.*)$'   . ./rsc | tee "$work/results.jsonl"

# A green "go test" also permits skipped or missing cases. Verify that every
# named live oracle really ran and passed, and reject skipped selected tests.
node "$deps/verify-results.mjs" "$work/results.jsonl"
