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

## Repository stars and hosted forks

On a Git repository's Code page, connect with a GoPorted account token. Stars are
idempotent per account and repository; the public API exposes only aggregate
counts. The token is kept in page memory and never stored by the client.

Contributors with `submissions:write` or `submissions:publish` may create one
private fork per original repository, up to five per account. Forks are actual
Artifacts repositories containing the default branch history. The service
reserves an owner-specific name in D1 before requesting the fork. Unconfirmed
creation remains reserved for operator reconciliation rather than blindly
retrying. A fork owner can request a short-lived (15 minute) write credential
for that exact fork; it cannot be used against the original. Forks are not
added to the public repository list or PortCI publication allowlist.

The additive D1 schema is in `social-schema.sql` (also included in
`schema.sql` for new instances). Apply it to the review database before
deploying this revision. Existing review tables, branch protections, and
publication approvals are unchanged.

- `GET /review/api/<repo>/social`: public aggregate verified counts; with
  a valid Authorization bearer token, includes the caller's star and fork.
- `POST /review/api/<repo>/social`: authenticated JSON action `star`,
  `unstar`, `fork`, or `fork-token`. The server determines the owner and
  repository. A fork token is never persisted or returned to another owner.

Hosted fork deletion, public fork discovery, and automatic cross-fork PR
import are not enabled; changes to protected source continue through the
existing contributor review process.
