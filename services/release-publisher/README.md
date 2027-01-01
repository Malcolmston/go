# Verified GoPorted release promotion

The [PortCI definition](../../.goported/ci.yml) controls validation and release jobs.
See the [language reference](../../tools/portci/README.md) to edit, preview and regenerate the workflow.

The download registry remains read-only. This workflow is the only new
general-purpose publisher; it has no public write route. A source repository
must be in the reviewed hosted-repository allowlist. Trigger
`GoPorted verified release publishing` on `main` with a canonical module,
exact semver tag and full commit SHA, or send the authenticated GitHub
repository event `goported-release-validated` with those three fields. The
workflow independently validates every event; an event's claimed validation
status is not trusted.

## Gate and separation

1. A secret-free runner checks the fixed hosted Git origin, exact tag, main
   ancestry and license-file presence, then builds and runs Go tests.
2. A different secret-free runner independently fetches the same tag, creates
   the canonical Go ZIP from the tagged Git tree and compares its h1 hashes
   to the public Go checksum database verified module download. It stages the
   exact verified .info, .mod and .zip files. No package code runs in this job.
   A new tag must be resolvable via the canonical public discovery path first.
3. The `registry-release` GitHub environment restricts deployments to main
   and requires the repository owner's approval. Review source, test reports,
   license compatibility and the claimed version before approval. Additional
   domain-specific parity suites should be introduced where applicable; the
   current gate is build and package unit tests, not all live parity tests.
4. The publish runner has no source checkout beyond the trusted workflow
   repository. It writes immutable content-addressed blobs, verifies each
   read-back, creates the immutable module-version receipt once, and then
   merges a CAS index. Concurrent releases never overwrite each other.
5. A fresh native Go download and exact first-party HTTP content hashes are
   verified, with the normal public Go checksum database still enabled.

## Storage and failure behavior

R2 bucket `goported-git-registry` has indefinite locks for `modules/` and
`release-content/v1/`. Release blobs and receipts use the latter prefix.
The mutable `release-index/v1/catalog.json` is updated with If-Match or
If-None-Match and does not contain mutable artifact bytes. Existing
`catalog/v1.json` and all legacy objects are preserved. Signing keys and
bucket administration are never available to CI. Operators can remove
bucket lock rules; do not remove them. A failed upload may leave an
unreferenced locked blob, but it cannot expose a partially published version.
Retry the same version and exact bytes to resume. Never reuse a version
number for different content. Unlisting/deprecation must not delete release
receipts or blobs; an authorized metadata operation is a separate feature.

The reader must support release index schema v1 before production publishing.
The pipeline checks that capability before it writes. Published receipts take
precedence for their exact version. Other historical public-proxy versions
remain available, and the list is merged. Existing R2 legacy versions cannot
be overwritten by this publisher.

## Credential setup

Use a dedicated R2 S3 account token for **Object Read & Write** scoped to
the single `goported-git-registry` bucket, not a general Cloudflare
administrator token. Store credentials as environment secrets
`R2_RELEASE_ACCESS_KEY_ID` and `R2_RELEASE_SECRET_ACCESS_KEY` in the
`registry-release` GitHub environment. Never place them in source, logs,
repository-level secrets, or the public Worker. Rotate on a regular schedule.
The bucket locks are managed separately from this token.

## Checks

```sh
cd services/release-publisher
python3 -m unittest -v test_publish
GOWORK=off go -C stage test ./...
cd ../git-edge && npm test
```

A publication is intentionally gated until this workflow is merged into main,
the registry reader is deployed, credentials are securely provisioned and the
owner approves the actual release. No existing release is silently changed.
