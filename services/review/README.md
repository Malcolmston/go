# GoPorted Git reviews

The Git tab at https://goported.com/git embeds the review app on
`git.goported.com/review/<repo>/{issues,pulls,stacks}`. Public readers can
browse issues, discussions, branches and diffs. All changes require an
existing GoPorted credential. The review frame keeps it in memory and sends
the parent page only navigation, sizing and refresh notifications.

## Roles

- `submissions:write` opens issues and PRs and lets authors edit their own work.
- `submissions:review` approves another author's PR or requests changes.
- `submissions:publish` creates branches under `review/`, manages items and
  merges approved changes. Package release approval remains a separate PortCI step.

Any of those roles may comment. Discussions are public. Use the protected
maintainer workflow to push commits to a hosted branch before opening a PR.

## Merging a stack

Choose an open parent when proposing dependent changes. Each branch must
include its parent's exact commit. The chain must fast-forward from main.
Resolve divergence outside the review app, then sync from the bottom and
review again. Syncing commits and editing PR details reset approval.

Each open PR through the selected tip must be ready and independently
approved. D1 locks their revisions before a single conditional Git update
to main. Linked issues close after that update succeeds. If a request is
interrupted, retry from the same tip to reconcile the stored merge with Git.
When main has moved to an unexpected commit, inspect it before recovery.

Stacks support up to 12 open PRs. Ancestry walks inspect up to 256 commits.
The diff viewer flags truncated results and omits binary or oversized file
contents. Inspect the complete checkout before approving such changes.

## Verification

Use Node 24, Git and the site's installed jsdom dependency from the repository
root. The tests use local Git repositories, SQLite and fixture accounts.

```sh
node --test services/review/*.test.mjs services/git-edge/test/*.test.mjs
```

For a new environment, bind the reviewed Artifacts namespace and a dedicated
D1 database in wrangler.jsonc and apply schema.sql before deploying the Worker.
