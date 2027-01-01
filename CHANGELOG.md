# Changelog

## v0.2.0

- Move the Go module and imports to `goported.com/yaml`. Existing GitHub-path releases remain unchanged.

All notable changes to this project are documented in this file. The format is
loosely based on [Keep a Changelog](https://keepachangelog.com/), and the
project aims to follow semantic versioning.

## [0.1.0] - 2026-07-24

### Added

- Initial release: a YAML 1.2 core-schema parser, decoder, and emitter built
  entirely on the Go standard library — no third-party modules, no cgo, no
  `require` directives.
- `Marshal` / `Unmarshal` for the common one-shot cases, and streaming
  `NewDecoder` / `Decoder.Decode` (`io.EOF` after the last document) and
  `NewEncoder` / `Encoder.Encode` / `Encoder.SetIndent` / `Encoder.Close` for
  multi-document streams.
- `Node`, the style-, tag-, anchor-, and comment-preserving document model,
  with `Node.Decode` / `Node.Encode` for round-tripping a document while
  keeping its `HeadComment`, `LineComment`, and `FootComment`.
- Struct tags: `yaml:"name,omitempty"`, `yaml:"-"`, `yaml:",inline"`, and
  `yaml:",flow"`.
- Parser scope: block and flow collections, anchors and aliases, multi-document
  streams, block scalars (`|` and `>` with chomping and explicit indent
  indicators), core-schema tag resolution (null / bool / int / float / str),
  quoted scalars with escapes, and merge keys (`<<`).
- `TypeError`, which reports per-field decode failures without aborting the
  whole decode, plus wrapped sentinel errors usable with `errors.Is`.
- An alias-expansion bomb guard, so a "billion laughs" document is rejected
  rather than exhausting memory.
- Upstream parity harness: 373 vendored cases from
  [yaml/yaml-test-suite](https://github.com/yaml/yaml-test-suite) are executed
  by `upstream_parity_test.go`, which logs the measured score. See
  `testdata/UPSTREAM.md` and the Parity section of the README.
