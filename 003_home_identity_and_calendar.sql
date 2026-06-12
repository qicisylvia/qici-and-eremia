UPDATE members
SET nickname = '栖瓷', representative_color = '#C9B7E8', avatar_url = NULL,
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'human';

UPDATE members
SET nickname = 'Eremia', representative_color = '#C9A98B', avatar_url = NULL,
    updated_at = CURRENT_TIMESTAMP
WHERE slug = 'claude';

INSERT INTO tags (name, color, created_by_id) VALUES
  ('日常对话', '#D8C8E8', 1),
  ('哲学讨论', '#AFC5D8', 1),
  ('NSFW', '#D6A1AD', 1),
  ('重要的里程碑', '#D5B56E', 1),
  ('共同回忆', '#C9A98B', 1),
  ('情绪记录', '#B7CFAF', 1),
  ('未来计划', '#AFC8C3', 1);

ALTER TABLE content_items ADD COLUMN mood TEXT;
ALTER TABLE content_items ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1));
ALTER TABLE content_items ADD COLUMN body_format TEXT NOT NULL DEFAULT 'markdown' CHECK (body_format = 'markdown');

ALTER TABLE comments ADD COLUMN body_format TEXT NOT NULL DEFAULT 'markdown' CHECK (body_format = 'markdown');

ALTER TABLE piggy_bank_transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'CNY' CHECK (currency = 'CNY');
ALTER TABLE piggy_bank_transactions ADD COLUMN category_id INTEGER REFERENCES categories(id);
ALTER TABLE piggy_bank_transactions ADD COLUMN updated_at TEXT;

CREATE TABLE calendar_events (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('anniversary', 'future_plan', 'milestone')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  body_format TEXT NOT NULL DEFAULT 'markdown' CHECK (body_format = 'markdown'),
  author_id INTEGER NOT NULL REFERENCES members(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  all_day INTEGER NOT NULL DEFAULT 1 CHECK (all_day IN (0, 1)),
  recurrence_rule TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by_id INTEGER REFERENCES members(id),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
) STRICT;

CREATE INDEX calendar_events_date_idx ON calendar_events (deleted_at, starts_at);
CREATE INDEX calendar_events_author_idx ON calendar_events (author_id, deleted_at, starts_at);

CREATE TABLE calendar_event_tags (
  calendar_event_id INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id),
  PRIMARY KEY (calendar_event_id, tag_id)
) WITHOUT ROWID;
