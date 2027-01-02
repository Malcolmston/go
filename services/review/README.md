# GoPorted Git reviews

The Git tab at https://goported.com/git embeds the review app on
`git.goported.com/review/<repo>/{issues,pulls,stacks}`. Public readers can
browse issues, discussions, branches and diffs. Git contributors can use a passkey or
an existing scoped GoPorted credential. The frame sends its parent only
navigation, sizing and refresh notifications.

## Personal repositories

Sign up at https://git.goported.com/review/account?mode=signup with a unique
handle and a discoverable passkey. Keep a synced copy of the passkey. Each
account currently has one key, with no email or password recovery. A seven-day
host-only, secure, HttpOnly session is stored as a digest in D1. A session
can write issues, comments and PRs as @handle. Review and release roles
require independent authorization.

The account dashboard supports up to five private repositories per account,
100 text files per repository and 32 KiB per file. Repositories live in
Cloudflare Artifacts under server-generated IDs outside the public catalog.
Editing is web-only. The browser never receives a Git write credential.

Every commit requires a fresh passkey assertion over a challenge bound to
the owner, repository, parent, exact Git commit ID, path, message and time.
The detached WebAuthn receipt is separate from Git's GPG and SSH signatures.
Use Signed → View proof in the commit history for the JSON receipt. To verify
independently, use verifyProof in account-auth.mjs with the payload and a
trusted {id,handle,publicKey} from the account record. Never trust a key
provided only by the receipt itself. D1 records the intent before the
conditional main update. An interrupted response is reconciled on reload
only if the Git head matches a recorded intent.

## Package verification

Add a root go.mod declaring module goported.com/<repository-name> and a
non-test Go source file. Submit review notes from Package verification.
Only the selected revision is shared. An authorized maintainer can inspect
the pinned source and signature at https://git.goported.com/review/account/review
with a submissions:review token, request changes with feedback or verify
the revision. Source is displayed as text and never executed. Verification
does not publish a package, create a release or grant access to catalog
repositories. A new commit needs its own review.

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
npm ci --ignore-scripts --prefix services/review
node --test services/review/*.test.mjs services/git-edge/test/*.test.mjs
```

For a new environment, bind the reviewed Artifacts namespace and a dedicated
D1 database in wrangler.jsonc and apply schema.sql before deploying the Worker.
For new and existing environments also apply account-auth.sql and then
account-store.sql to the review database. These migrations are additive and
idempotent. Install the service dependencies before bundling. The routes,
cookie and WebAuthn RP are pinned to git.goported.com.
