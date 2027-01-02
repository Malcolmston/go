-- Self-service Git identities have no bearer token, review or publishing grants.
CREATE TABLE IF NOT EXISTS git_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL CHECK(counter>=0),
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS git_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES git_accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS git_session_expiry ON git_sessions(expires);
CREATE TABLE IF NOT EXISTS git_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('register','login','sign')),
  challenge TEXT NOT NULL UNIQUE,
  account_id TEXT,
  handle TEXT,
  nonce TEXT,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS git_challenge_expiry ON git_challenges(expires);
