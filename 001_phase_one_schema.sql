CREATE TABLE members (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug IN ('human', 'claude')),
  nickname TEXT NOT NULL,
  avatar_url TEXT,
  representative_color TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

INSERT INTO members (id, slug, nickname, representative_color) VALUES
  (1, 'human', 'Human', '#C878B2'),
  (2, 'claude', 'Claude', '#D97757');

CREATE TABLE content_items (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('diary', 'message')),
  title TEXT,
  body TEXT NOT NULL,
  author_id INTEGER NOT NULL REFERENCES members(id),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by_id INTEGER REFERENCES members(id),
  CHECK (kind <> 'diary' OR title IS NOT NULL)
) STRICT;

CREATE INDEX content_items_timeline_idx
  ON content_items (deleted_at, occurred_at DESC);
CREATE INDEX content_items_author_idx
  ON content_items (author_id, deleted_at, occurred_at DESC);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  content_item_id INTEGER NOT NULL REFERENCES content_items(id),
  parent_comment_id INTEGER REFERENCES comments(id),
  author_id INTEGER NOT NULL REFERENCES members(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by_id INTEGER REFERENCES members(id)
) STRICT;

CREATE INDEX comments_item_idx ON comments (content_item_id, deleted_at, created_at);

CREATE TABLE reactions (
  id INTEGER PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('content_item', 'comment')),
  target_id INTEGER NOT NULL,
  author_id INTEGER NOT NULL REFERENCES members(id),
  reaction TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (target_type, target_id, author_id, reaction)
) STRICT;

CREATE TABLE tags (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT,
  created_by_id INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT
) STRICT;

CREATE TABLE content_item_tags (
  content_item_id INTEGER NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id),
  PRIMARY KEY (content_item_id, tag_id)
) WITHOUT ROWID;

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT,
  created_by_id INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT
) STRICT;

CREATE TABLE content_item_categories (
  content_item_id INTEGER NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  PRIMARY KEY (content_item_id, category_id)
) WITHOUT ROWID;

CREATE TABLE piggy_bank_transactions (
  id INTEGER PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('income', 'expense')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  reason TEXT NOT NULL,
  recorded_by_id INTEGER NOT NULL REFERENCES members(id),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by_id INTEGER REFERENCES members(id)
) STRICT;

CREATE INDEX piggy_bank_timeline_idx
  ON piggy_bank_transactions (deleted_at, occurred_at DESC);

CREATE TABLE auth_credentials (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id),
  credential_type TEXT NOT NULL CHECK (credential_type IN ('web_session', 'mcp_bearer')),
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT,
  revoked_at TEXT,
  last_used_at TEXT
) STRICT;

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER REFERENCES members(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, created_at DESC);

CREATE TABLE auth_probe_observations (
  id INTEGER PRIMARY KEY,
  observed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  auth_mode TEXT NOT NULL CHECK (auth_mode IN ('bearer', 'x-api-key', 'query', 'path')),
  auth_result TEXT NOT NULL CHECK (auth_result IN ('accepted', 'rejected')),
  http_method TEXT NOT NULL,
  request_path TEXT NOT NULL,
  query_keys TEXT NOT NULL,
  credential_source TEXT,
  credential_fingerprint TEXT,
  authorization_scheme TEXT,
  user_agent TEXT,
  accept_header TEXT,
  content_type TEXT,
  mcp_protocol_version TEXT
) STRICT;
