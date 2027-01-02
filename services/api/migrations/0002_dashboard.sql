CREATE TABLE dashboard_sessions (
  id_hash TEXT PRIMARY KEY CHECK(length(id_hash)=64),
  token_hash TEXT NOT NULL REFERENCES api_tokens(token_hash),
  expires_at TEXT NOT NULL
);
CREATE INDEX dashboard_sessions_expiry ON dashboard_sessions(expires_at);
CREATE TABLE code_proposals (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  repository TEXT NOT NULL,
  base_sha TEXT NOT NULL CHECK(length(base_sha)=40),
  path TEXT NOT NULL,
  operation TEXT NOT NULL CHECK(operation IN ('add','edit')),
  title TEXT NOT NULL,
  old_text TEXT,
  new_text TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','withdrawn','queued','publishing','published')),
  reviewer_id TEXT,
  reviewer_note TEXT,
  publisher_id TEXT,
  validation_note TEXT,
  runner_id TEXT,
  published_sha TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  last_actor TEXT NOT NULL
);
CREATE INDEX code_proposals_owner ON code_proposals(owner_id,updated_at DESC);
CREATE INDEX code_proposals_state ON code_proposals(state,updated_at DESC);
CREATE TABLE code_proposal_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id TEXT NOT NULL REFERENCES code_proposals(id),
  actor_id TEXT NOT NULL,
  state TEXT NOT NULL,
  revision INTEGER NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE TRIGGER code_proposal_created AFTER INSERT ON code_proposals BEGIN
 INSERT INTO code_proposal_audit(proposal_id,actor_id,state,revision,occurred_at)
 VALUES(NEW.id,NEW.last_actor,NEW.state,NEW.revision,NEW.updated_at);
END;
CREATE TRIGGER code_proposal_changed AFTER UPDATE ON code_proposals BEGIN
 INSERT INTO code_proposal_audit(proposal_id,actor_id,state,revision,occurred_at)
 VALUES(NEW.id,NEW.last_actor,NEW.state,NEW.revision,NEW.updated_at);
END;
-- Freeze source, base, destination and identity after creation, regardless of UI.
CREATE TRIGGER code_proposal_immutable BEFORE UPDATE ON code_proposals
WHEN OLD.owner_id IS NOT NEW.owner_id OR OLD.repository IS NOT NEW.repository
 OR OLD.base_sha IS NOT NEW.base_sha OR OLD.path IS NOT NEW.path
 OR OLD.operation IS NOT NEW.operation OR OLD.title IS NOT NEW.title
 OR OLD.old_text IS NOT NEW.old_text OR OLD.new_text IS NOT NEW.new_text
BEGIN SELECT RAISE(ABORT,'proposal content is immutable'); END;
