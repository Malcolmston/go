-- All numbers, references and locks are local to a single hosted repository.
CREATE TABLE IF NOT EXISTS items (
  repo TEXT NOT NULL, number INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('issue','pull')),
  title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL,
  labels TEXT NOT NULL DEFAULT '[]', assignee TEXT,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','closed','merging','merged')),
  created INTEGER NOT NULL, updated INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
  head TEXT, sha TEXT, baseSha TEXT, parent INTEGER, fixes INTEGER,
  draft INTEGER NOT NULL DEFAULT 0 CHECK (draft IN (0,1)),
  review TEXT NOT NULL DEFAULT 'pending' CHECK (review IN ('pending','approved','changes')),
  reviewer TEXT, comments INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (repo,number),
  FOREIGN KEY (repo,parent) REFERENCES items(repo,number),
  FOREIGN KEY (repo,fixes) REFERENCES items(repo,number),
  CHECK(parent IS NULL OR parent<number),
  CHECK(fixes IS NULL OR fixes<number),
  CHECK(kind='pull' OR (head IS NULL AND sha IS NULL AND baseSha IS NULL AND parent IS NULL AND fixes IS NULL)),
  CHECK(kind='issue' OR (head IS NOT NULL AND head!='main' AND length(sha)=40 AND length(baseSha)=40)),
  CHECK(review='pending' OR (reviewer IS NOT NULL AND reviewer<>author)),
  CHECK(state NOT IN ('merging','merged') OR (kind='pull' AND review='approved' AND draft=0))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_pull ON items(repo,head) WHERE kind='pull' AND state IN ('open','merging');
CREATE INDEX IF NOT EXISTS worklist ON items(repo,updated DESC,number DESC);
CREATE INDEX IF NOT EXISTS children ON items(repo,parent,state);
CREATE TABLE IF NOT EXISTS events (
  repo TEXT NOT NULL, number INTEGER NOT NULL, revision INTEGER NOT NULL,
  actor TEXT NOT NULL, action TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY(repo,number,revision), FOREIGN KEY(repo,number) REFERENCES items(repo,number)
);
-- A batch that loses an optimistic concurrency check aborts before any mutation.
CREATE TABLE IF NOT EXISTS require_current (ok INTEGER NOT NULL CONSTRAINT current_revision CHECK(ok=1));
CREATE TABLE IF NOT EXISTS merge_locks (
  repo TEXT PRIMARY KEY, op TEXT NOT NULL UNIQUE, target INTEGER NOT NULL,
  action TEXT NOT NULL, members TEXT NOT NULL, actor TEXT NOT NULL, started INTEGER NOT NULL,
  FOREIGN KEY(repo,target) REFERENCES items(repo,number)
);
-- Social data is isolated from protected repository refs and release publication.
CREATE TABLE IF NOT EXISTS stars (
  repo TEXT NOT NULL, owner TEXT NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY(repo,owner)
);
CREATE TABLE IF NOT EXISTS forks (
  repo TEXT NOT NULL, owner TEXT NOT NULL, name TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('creating','ready')),
  remote TEXT, created INTEGER NOT NULL,
  CHECK(state!='ready' OR remote IS NOT NULL),
  PRIMARY KEY(repo,owner)
);
CREATE INDEX IF NOT EXISTS forks_owner ON forks(owner);
