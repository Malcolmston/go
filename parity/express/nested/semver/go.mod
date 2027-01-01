module github.com/malcolmston/go-parity/express-semver

go 1.24.7

require goported.com/express v0.6.0

// The harness measures the local submodule, not a published tag.
replace goported.com/express => ../../../../express
