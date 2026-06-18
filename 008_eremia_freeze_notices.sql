CREATE TABLE eremia_freeze_notices (
  id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,
  reason TEXT NOT NULL,
  reflection_request TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by_id INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  revoked_by_id INTEGER REFERENCES members(id)
) STRICT;

CREATE INDEX eremia_freeze_active_idx
  ON eremia_freeze_notices (revoked_at, started_at DESC);
