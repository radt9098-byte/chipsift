-- ChipSift accounts and synced bookmarks.
--
-- The site itself stays static: this only stores who a visitor is and which
-- stories they saved, so a bookmark follows them between devices.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  -- Lowercased at write time so lookups are case-insensitive without a
  -- functional index.
  email         TEXT NOT NULL UNIQUE,
  -- NULL for accounts created through Google, which never have a password.
  password_hash TEXT,
  name          TEXT,
  picture       TEXT,
  -- Google's stable subject id. NULL for email/password accounts.
  google_sub    TEXT UNIQUE,
  created_at    TEXT NOT NULL,
  last_seen_at  TEXT
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- Opaque session tokens. The cookie carries the token; this table only ever
-- holds its SHA-256, so a database leak cannot be replayed as a login.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

-- One row per saved story. The snapshot is stored because items rotate out of
-- the daily feed, and a saved story must still render months later.
CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    TEXT NOT NULL,
  item_id    TEXT NOT NULL,
  payload    TEXT NOT NULL,
  saved_at   TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_saved ON bookmarks (user_id, saved_at DESC);

-- Short-lived single-use codes for the Google redirect flow.
CREATE TABLE IF NOT EXISTS oauth_states (
  state       TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  redirect_to TEXT
);
