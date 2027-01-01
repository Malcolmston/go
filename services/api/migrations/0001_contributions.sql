CREATE TABLE api_tokens (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash) = 64),
  principal_id TEXT NOT NULL,
  scopes TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('packages','versions','patches','fixes')),
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  package TEXT NOT NULL,
  summary TEXT NOT NULL,
  version TEXT,
  source_url TEXT,
  issue_url TEXT,
  cve_tags TEXT NOT NULL DEFAULT '[]',
  patch_url TEXT,
  mode TEXT CHECK(mode IS NULL OR mode IN ('request','propose')),
  state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')) DEFAULT 'pending',
  reviewer_note TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_actor TEXT NOT NULL
);
CREATE INDEX submissions_owner_kind ON submissions(owner_id,kind,updated_at DESC,id DESC);
CREATE INDEX submissions_kind_state ON submissions(kind,state,updated_at DESC,id DESC);
CREATE TABLE submission_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL REFERENCES submissions(id),
  actor_id TEXT NOT NULL,
  event TEXT NOT NULL,
  state TEXT NOT NULL,
  revision INTEGER NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE TRIGGER submissions_insert_audit AFTER INSERT ON submissions BEGIN
  INSERT INTO submission_audit(submission_id,actor_id,event,state,revision,occurred_at)
  VALUES (NEW.id,NEW.last_actor,'created',NEW.state,NEW.revision,NEW.updated_at);
END;
CREATE TRIGGER submissions_update_audit AFTER UPDATE ON submissions BEGIN
  INSERT INTO submission_audit(submission_id,actor_id,event,state,revision,occurred_at)
  VALUES (NEW.id,NEW.last_actor,CASE
    WHEN OLD.state<>NEW.state THEN NEW.state ELSE 'updated' END,
    NEW.state,NEW.revision,NEW.updated_at);
END;
