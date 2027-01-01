# GoPorted package repository

The independent, read-only Cloudflare Worker serves both repository.goported.com
and the requested spelling repositry.goported.com. It does not alter the
Git or legacy registry Worker or the module import paths.

Use:

```sh
GOPROXY=https://repository.goported.com,https://proxy.golang.org,direct go get goported.com/react@latest
```

First-party approved R2 releases are read from the existing private catalog.
The website's checked-in module-discovery map allowlists existing public
GoPorted module paths for read-through to the official Go module proxy,
without rewriting source or checksum bytes. This is not independent
storage for all public modules; those still depend on their public releases.
Other module paths return 404 so the Go client can fall through to its
public dependency proxy. Request paths cannot publish or modify files.
Use /v1/modules to see the source for each module.

Use normal checksum database verification, and keep import paths as
goported.com/<module>. For releases published directly into R2, the
catalog remains the sole authority and a missing version never falls
through upstream.
