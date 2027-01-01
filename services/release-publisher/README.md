# Verified GoPorted releases

[Native PortCI](../portci/README.md) owns production validation, approval,
publication and verification. The [language reference](../../tools/portci/README.md)
describes the YAML the runner reads from the hosted tag.

The container uses source.py to fetch the fixed Git origin and verify the
hosted repository, tag and main ancestry. The Go stager creates a canonical
ZIP from the tagged commit and checks the module identity, timestamp and h1
hashes against a checksum-verified public Go download. Package code has no
access to the reviewer credential or R2 binding.

The production writer is [publish.mjs](../portci/publish.mjs). The Python
implementation and tests provide format compatibility checks. No S3 keys
are required by the live pipeline.

R2 bucket goported-git-registry has indefinite locks for modules/ and
release-content/v1/. Preserve the locks and the original catalog/v1.json.
The mutable release-index/v1/catalog.json uses conditional writes. Interrupted
uploads may leave unreferenced blobs. Retrying the approved digest resumes
without changing an existing release.

```sh
cd services/release-publisher
python3 -m unittest -v test_publish
GOWORK=off go -C stage test ./...
node --test ../portci/*.test.mjs ../git-edge/test/*.test.mjs
```
