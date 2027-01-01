# Live React oracles

The React 19 live compatibility workflow runs the original npm releases; normal
Go tests continue to run independently without Node. This workflow never
accepts a missing or skipped oracle as a pass.

Use Node 22.22.0 and a clean checkout (no existing
`rsc/testdata/roundtrip/node_modules`):

```sh
bash .github/workflows/react-oracle-deps/run.sh
```

Two isolated npm installs are required because the Go comparators deliberately
pin different upstream releases:

| Release | Original packages | Live comparisons |
| --- | --- | --- |
| 19.2.7 | React, ReactDOM; jsdom 29.1.1 provides a DOM | Effect Events, effect commit ordering, all-ready streaming SSR |
| 19.2.8 | React, ReactDOM, react-test-renderer, react-server-dom-webpack | Children, class error boundaries, Flight round trips and model values |

Both installs use committed lockfiles with `npm ci --ignore-scripts`, including
transitive dependency versions and integrity hashes. The script installs them
under a temporary directory, exposes the relevant paths to the existing Go
oracle tests, and removes only the temporary install and the harness symlink
it created. The results verifier requires each named live suite to pass.

When updating an upstream pin, update the relevant Go/JS oracle and the
corresponding package.json together. Regenerate the lock in the same directory:

```sh
npm install --package-lock-only --ignore-scripts --no-audit --no-fund
```

Then run the live workflow locally before committing the new lockfile.
