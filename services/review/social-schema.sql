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
