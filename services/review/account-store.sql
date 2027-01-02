-- Additive only. No publication or maintainer grants originate here.
CREATE TABLE IF NOT EXISTS personal_repos (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES git_accounts(id),
  name TEXT NOT NULL COLLATE NOCASE,
  description TEXT NOT NULL,
  sha TEXT,
  ready INTEGER NOT NULL DEFAULT 0 CHECK(ready IN (0,1)),
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  UNIQUE(owner_id,name)
);
CREATE TABLE IF NOT EXISTS signed_commits (
  repo_id TEXT NOT NULL REFERENCES personal_repos(id),
  sha TEXT NOT NULL,
  base TEXT,
  actor_id TEXT NOT NULL REFERENCES git_accounts(id),
  message TEXT NOT NULL,
  path TEXT NOT NULL,
  timestamp INTEGER NOT NULL,
  proof TEXT NOT NULL,
  created INTEGER NOT NULL,
  pushed INTEGER NOT NULL DEFAULT 0 CHECK(pushed IN (0,1)),
  PRIMARY KEY(repo_id,sha)
);
CREATE INDEX IF NOT EXISTS signed_history ON signed_commits(repo_id,pushed,created DESC);
CREATE TABLE IF NOT EXISTS package_requests (
  id TEXT PRIMARY KEY NOT NULL,
  repo_id TEXT NOT NULL,
  sha TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','changes','verified')),
  created INTEGER NOT NULL,
  feedback TEXT NOT NULL DEFAULT '',
  reviewer TEXT,
  decided INTEGER,
  FOREIGN KEY(repo_id,sha) REFERENCES signed_commits(repo_id,sha),
  UNIQUE(repo_id,sha)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON package_requests(repo_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS request_queue ON package_requests(status,created);
CREATE INDEX IF NOT EXISTS request_latest ON package_requests(repo_id,created DESC);
