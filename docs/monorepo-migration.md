# GoPorted monorepo migration

This staging branch imports the exact 105 top-level GitHub pins plus the nested React CLI into their existing package directories. Each import is a two-parent Git commit: the first parent is the monorepo history; the second is the unmodified source commit. No module paths, source licenses, or parity fixtures are rewritten. The 33 cyclic shared UI gitlinks retain their original URLs and SHAs and are mapped in the root .gitmodules; never initialize them recursively.

The migration inventory records each original SHA, GitHub origin, independent tags and branches, and integration commit. Separate bare mirrors preserve original refs and remain the byte-identical source for old module versions. Do not repoint vanity mappings or remove the old GitHub repositories until the first-party Git registry serves and verifies the same historical module artifacts and checksums. New monorepo releases should use module-subdirectory tag namespaces or reviewed first-party registry artifacts, not rewrite historical tags.

The scheduled submodule-update workflow is retired: tests now run against reviewed monorepo commits. Shared CI and Cloudflare workflows live in the root .github/workflows. The existing production deployment confirmation gate remains in place.

Migration gates: source tree equivalence, all workspace modules present, repository integrity, independent tags/branches retained, license review, normal and race tests, Cloudflare preview build, 106 playgrounds, 43 live parity runners, immutable registry version verification, production rollout, and explicit approval before deleting any old repository.
