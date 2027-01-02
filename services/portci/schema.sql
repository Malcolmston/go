CREATE TABLE IF NOT EXISTS repos (
 repo TEXT PRIMARY KEY, checked INTEGER NOT NULL, configured INTEGER NOT NULL, problem TEXT
);
CREATE TABLE IF NOT EXISTS runs (
 id TEXT PRIMARY KEY, repo TEXT NOT NULL, module TEXT NOT NULL, version TEXT NOT NULL,
 sha TEXT NOT NULL, dry INTEGER NOT NULL DEFAULT 0 CHECK (dry IN (0,1)),
 state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN
 ('queued','validating','failed','verified','pending','approved','publishing','published','publish_failed')),
 created INTEGER NOT NULL, updated INTEGER NOT NULL, digest TEXT, owner TEXT, approved INTEGER,
 error TEXT, lease TEXT,
 UNIQUE(repo,version,dry),
 CHECK (dry=0 OR state IN ('queued','validating','failed','verified')),
 CHECK (state NOT IN ('approved','publishing','published','publish_failed') OR
        (owner IS NOT NULL AND approved IS NOT NULL AND length(digest)=64))
);
CREATE INDEX IF NOT EXISTS work ON runs(state,updated);
CREATE INDEX IF NOT EXISTS history ON runs(updated DESC);
CREATE TABLE IF NOT EXISTS approvals (
 id TEXT PRIMARY KEY REFERENCES runs(id), sha TEXT NOT NULL, digest TEXT NOT NULL,
 principal TEXT NOT NULL, at INTEGER NOT NULL
);

-- Public, bounded diagnostics only. Keep output out of the runs feed.
CREATE TABLE IF NOT EXISTS run_traces (
 run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
 phase TEXT NOT NULL CHECK(phase IN ('validate','publish')),
 entries TEXT NOT NULL,
 PRIMARY KEY(run_id,phase)
);
