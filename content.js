const KINDS = new Set(["diary", "message"]);

function text(value, name, maxLength) {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new Error(`${name} is required`);
  if (normalized.length > maxLength) throw new Error(`${name} is too long`);
  return normalized;
}

function optionalText(value, maxLength) {
  const normalized = String(value ?? "").trim();
  if (normalized.length > maxLength) throw new Error("Value is too long");
  return normalized || null;
}

function validDate(value) {
  if (!value) return new Date().toISOString();
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? `${value}:00+08:00`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) throw new Error("Invalid occurred_at");
  return parsed.toISOString();
}

function normalizeTags(tags) {
  const values = Array.isArray(tags) ? tags : tags ? [tags] : [];
  return [...new Set(values.map((tag) => String(tag).trim()).filter(Boolean))];
}

function setTags(db, contentId, tags) {
  const names = normalizeTags(tags);
  db.prepare("DELETE FROM content_item_tags WHERE content_item_id = ?").run(contentId);
  if (!names.length) return;
  const find = db.prepare("SELECT id FROM tags WHERE name = ? AND deleted_at IS NULL");
  const insert = db.prepare("INSERT INTO content_item_tags (content_item_id, tag_id) VALUES (?, ?)");
  for (const name of names) {
    const tag = find.get(name);
    if (!tag) throw new Error(`Unknown preset tag: ${name}`);
    insert.run(contentId, tag.id);
  }
}

function audit(db, actorId, action, entityId, metadata = {}) {
  db.prepare(`
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, metadata_json)
    VALUES (?, ?, 'content_item', ?, ?)
  `).run(actorId, action, entityId, JSON.stringify(metadata));
}

function contentRow(db, id, includeDeleted = false) {
  return db.prepare(`
    SELECT c.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color,
           COALESCE(GROUP_CONCAT(t.name, '|||'), '') AS tag_names
    FROM content_items c
    JOIN members m ON m.id = c.author_id
    LEFT JOIN content_item_tags ct ON ct.content_item_id = c.id
    LEFT JOIN tags t ON t.id = ct.tag_id
    WHERE c.id = ? ${includeDeleted ? "" : "AND c.deleted_at IS NULL"}
    GROUP BY c.id
  `).get(id);
}

function present(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    mood: row.mood,
    isPinned: !!row.is_pinned,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    author: {
      id: row.author_id,
      slug: row.author_slug,
      nickname: row.author_nickname,
      color: row.author_color,
    },
    tags: row.tag_names ? row.tag_names.split("|||") : [],
  };
}

export function listPresetTags(db) {
  return db.prepare("SELECT name, color FROM tags WHERE deleted_at IS NULL ORDER BY id").all();
}

export function listContent(db, filters = {}) {
  const where = [
    filters.deletedOnly
      ? "c.deleted_at IS NOT NULL"
      : filters.includeDeleted ? "1 = 1" : "c.deleted_at IS NULL",
  ];
  const params = [];
  if (filters.kind) {
    if (!KINDS.has(filters.kind)) throw new Error("Unknown content kind");
    where.push("c.kind = ?");
    params.push(filters.kind);
  }
  if (filters.authorId) {
    where.push("c.author_id = ?");
    params.push(filters.authorId);
  }
  if (filters.tag) {
    const tag = String(filters.tag).trim();
    const known = db.prepare("SELECT id FROM tags WHERE name = ? AND deleted_at IS NULL").get(tag);
    if (!known) throw new Error(`Unknown preset tag: ${tag}`);
    where.push(`EXISTS (
      SELECT 1 FROM content_item_tags filter_ct
      JOIN tags filter_t ON filter_t.id = filter_ct.tag_id
      WHERE filter_ct.content_item_id = c.id AND filter_t.name = ?
    )`);
    params.push(tag);
  }
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 100);
  const rows = db.prepare(`
    SELECT c.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color,
           COALESCE(GROUP_CONCAT(t.name, '|||'), '') AS tag_names
    FROM content_items c
    JOIN members m ON m.id = c.author_id
    LEFT JOIN content_item_tags ct ON ct.content_item_id = c.id
    LEFT JOIN tags t ON t.id = ct.tag_id
    WHERE ${where.join(" AND ")}
    GROUP BY c.id
    ORDER BY c.is_pinned DESC, c.occurred_at DESC, c.id DESC
    LIMIT ?
  `).all(...params, limit);
  return rows.map(present);
}

export function getContent(db, id, includeDeleted = false) {
  return present(contentRow(db, Number(id), includeDeleted));
}

export function contentSummary(item, previewLength = 50) {
  const characters = [...item.body];
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    bodyPreview: characters.slice(0, previewLength).join(""),
    bodyTruncated: characters.length > previewLength,
    mood: item.mood,
    isPinned: item.isPinned,
    occurredAt: item.occurredAt,
    updatedAt: item.updatedAt,
    author: item.author,
    tags: item.tags,
  };
}

export function listContentSummaries(db, filters = {}) {
  return listContent(db, filters).map((item) => contentSummary(item));
}

export function createContent(db, actorId, input) {
  const kind = String(input.kind || "");
  if (!KINDS.has(kind)) throw new Error("kind must be diary or message");
  const title = kind === "diary" ? text(input.title, "title", 200) : null;
  const body = text(input.body, "body", 50000);
  const mood = kind === "message" ? optionalText(input.mood, 80) : null;
  const isPinned = kind === "message" && input.isPinned ? 1 : 0;
  const occurredAt = validDate(input.occurredAt);

  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare(`
      INSERT INTO content_items (kind, title, body, author_id, mood, is_pinned, occurred_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(kind, title, body, actorId, mood, isPinned, occurredAt);
    const id = Number(result.lastInsertRowid);
    setTags(db, id, input.tags);
    audit(db, actorId, "create", id, { kind });
    db.exec("COMMIT");
    return getContent(db, id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function ownContent(db, actorId, id) {
  const item = contentRow(db, Number(id), true);
  if (!item) throw new Error("Content not found");
  if (item.author_id !== actorId) throw new Error("You can only change your own content");
  return item;
}

export function setContentTags(db, actorId, id, tags) {
  const current = ownContent(db, actorId, id);
  if (current.deleted_at) throw new Error("Restore deleted content before changing tags");
  db.exec("BEGIN IMMEDIATE");
  try {
    setTags(db, current.id, tags);
    audit(db, actorId, "set_tags", current.id);
    db.exec("COMMIT");
    return contentSummary(getContent(db, current.id));
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateContent(db, actorId, id, input) {
  const current = ownContent(db, actorId, id);
  if (current.deleted_at) throw new Error("Restore deleted content before editing");
  const title = current.kind === "diary" ? text(input.title, "title", 200) : null;
  const body = text(input.body, "body", 50000);
  const mood = current.kind === "message" ? optionalText(input.mood, 80) : null;
  const isPinned = current.kind === "message" && input.isPinned ? 1 : 0;
  const occurredAt = validDate(input.occurredAt || current.occurred_at);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE content_items
      SET title = ?, body = ?, mood = ?, is_pinned = ?, occurred_at = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(title, body, mood, isPinned, occurredAt, current.id);
    setTags(db, current.id, input.tags);
    audit(db, actorId, "update", current.id);
    db.exec("COMMIT");
    return getContent(db, current.id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteContent(db, actorId, id) {
  const current = ownContent(db, actorId, id);
  if (!current.deleted_at) {
    db.prepare(`
      UPDATE content_items SET deleted_at = CURRENT_TIMESTAMP, deleted_by_id = ? WHERE id = ?
    `).run(actorId, current.id);
    audit(db, actorId, "soft_delete", current.id);
  }
  return getContent(db, current.id, true);
}

export function restoreContent(db, actorId, id) {
  const current = ownContent(db, actorId, id);
  db.prepare(`
    UPDATE content_items SET deleted_at = NULL, deleted_by_id = NULL,
      updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(current.id);
  audit(db, actorId, "restore", current.id);
  return getContent(db, current.id);
}
