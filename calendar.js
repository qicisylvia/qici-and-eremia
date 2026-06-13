const KINDS = new Set(["anniversary", "future_plan", "milestone"]);

function required(value, name, maxLength) {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new Error(`${name} is required`);
  if (normalized.length > maxLength) throw new Error(`${name} is too long`);
  return normalized;
}

function optional(value, maxLength) {
  const normalized = String(value ?? "").trim();
  if (normalized.length > maxLength) throw new Error("Value is too long");
  return normalized;
}

function dateOnly(value, name = "date") {
  const normalized = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized) || Number.isNaN(new Date(`${normalized}T00:00:00Z`).getTime())) {
    throw new Error(`Invalid ${name}`);
  }
  return normalized;
}

function eventRow(db, id, includeDeleted = false) {
  return db.prepare(`
    SELECT e.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color,
           COALESCE(GROUP_CONCAT(t.name, '|||'), '') AS tag_names
    FROM calendar_events e
    JOIN members m ON m.id = e.author_id
    LEFT JOIN calendar_event_tags et ON et.calendar_event_id = e.id
    LEFT JOIN tags t ON t.id = et.tag_id
    WHERE e.id = ? ${includeDeleted ? "" : "AND e.deleted_at IS NULL"}
    GROUP BY e.id
  `).get(Number(id));
}

function present(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    date: row.starts_at,
    repeatsYearly: row.recurrence_rule === "YEARLY",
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

function setTags(db, eventId, tags) {
  const names = [...new Set((Array.isArray(tags) ? tags : tags ? [tags] : [])
    .map((tag) => String(tag).trim()).filter(Boolean))];
  db.prepare("DELETE FROM calendar_event_tags WHERE calendar_event_id = ?").run(eventId);
  const find = db.prepare("SELECT id FROM tags WHERE name = ? AND deleted_at IS NULL");
  const insert = db.prepare("INSERT INTO calendar_event_tags (calendar_event_id, tag_id) VALUES (?, ?)");
  for (const name of names) {
    const tag = find.get(name);
    if (!tag) throw new Error(`Unknown preset tag: ${name}`);
    insert.run(eventId, tag.id);
  }
}

function ownEvent(db, actorId, id) {
  const row = eventRow(db, id, true);
  if (!row) throw new Error("Calendar event not found");
  if (row.author_id !== actorId) throw new Error("You can only change your own calendar event");
  return row;
}

export function getCalendarEvent(db, id, includeDeleted = false) {
  return present(eventRow(db, id, includeDeleted));
}

export function listCalendarEvents(db, filters = {}) {
  const where = [filters.includeDeleted ? "1 = 1" : "e.deleted_at IS NULL"];
  const params = [];
  if (filters.from) {
    where.push("(e.starts_at >= ? OR (e.recurrence_rule = 'YEARLY' AND substr(e.starts_at, 6, 5) >= substr(?, 6, 5)))");
    params.push(dateOnly(filters.from, "from"), filters.from);
  }
  if (filters.to) {
    where.push("(e.starts_at <= ? OR (e.recurrence_rule = 'YEARLY' AND substr(e.starts_at, 6, 5) <= substr(?, 6, 5)))");
    params.push(dateOnly(filters.to, "to"), filters.to);
  }
  const rows = db.prepare(`
    SELECT e.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color,
           COALESCE(GROUP_CONCAT(t.name, '|||'), '') AS tag_names
    FROM calendar_events e
    JOIN members m ON m.id = e.author_id
    LEFT JOIN calendar_event_tags et ON et.calendar_event_id = e.id
    LEFT JOIN tags t ON t.id = et.tag_id
    WHERE ${where.join(" AND ")}
    GROUP BY e.id ORDER BY e.starts_at, e.id
  `).all(...params);
  return rows.map(present);
}

export function createCalendarEvent(db, actorId, input) {
  const kind = String(input.kind || "");
  if (!KINDS.has(kind)) throw new Error("Invalid calendar event kind");
  const title = required(input.title, "title", 200);
  const body = optional(input.body, 20000);
  const date = dateOnly(input.date);
  const repeatsYearly = kind === "anniversary" && !!input.repeatsYearly;
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare(`
      INSERT INTO calendar_events
        (kind, title, body, author_id, starts_at, all_day, recurrence_rule)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `).run(kind, title, body, actorId, date, repeatsYearly ? "YEARLY" : null);
    const id = Number(result.lastInsertRowid);
    setTags(db, id, input.tags);
    db.exec("COMMIT");
    return getCalendarEvent(db, id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateCalendarEvent(db, actorId, id, input) {
  const current = ownEvent(db, actorId, id);
  if (current.deleted_at) throw new Error("Restore deleted event before editing");
  const kind = String(input.kind || current.kind);
  if (!KINDS.has(kind)) throw new Error("Invalid calendar event kind");
  const title = required(input.title, "title", 200);
  const body = optional(input.body, 20000);
  const date = dateOnly(input.date);
  const repeatsYearly = kind === "anniversary" && !!input.repeatsYearly;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE calendar_events SET kind = ?, title = ?, body = ?, starts_at = ?,
        recurrence_rule = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(kind, title, body, date, repeatsYearly ? "YEARLY" : null, current.id);
    setTags(db, current.id, input.tags);
    db.exec("COMMIT");
    return getCalendarEvent(db, current.id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteCalendarEvent(db, actorId, id) {
  const current = ownEvent(db, actorId, id);
  db.prepare(`
    UPDATE calendar_events SET deleted_at = CURRENT_TIMESTAMP, deleted_by_id = ? WHERE id = ?
  `).run(actorId, current.id);
  return getCalendarEvent(db, current.id, true);
}

export function restoreCalendarEvent(db, actorId, id) {
  const current = ownEvent(db, actorId, id);
  db.prepare(`
    UPDATE calendar_events SET deleted_at = NULL, deleted_by_id = NULL,
      updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(current.id);
  return getCalendarEvent(db, current.id);
}

export function daySnapshot(db, date) {
  const day = dateOnly(date);
  const content = db.prepare(`
    SELECT c.id, c.kind, c.title, c.body, c.occurred_at,
           m.nickname AS author_nickname
    FROM content_items c JOIN members m ON m.id = c.author_id
    WHERE c.deleted_at IS NULL AND substr(c.occurred_at, 1, 10) = ?
    ORDER BY c.occurred_at
  `).all(day);
  const comments = db.prepare(`
    SELECT c.id, c.body, c.created_at, c.content_item_id, m.nickname AS author_nickname
    FROM comments c JOIN members m ON m.id = c.author_id
    WHERE c.deleted_at IS NULL AND substr(c.created_at, 1, 10) = ?
    ORDER BY c.created_at
  `).all(day);
  const events = listCalendarEvents(db).filter((event) =>
    event.date === day || (event.repeatsYearly && event.date.slice(5) === day.slice(5))
  );
  const piggyTransactions = db.prepare(`
    SELECT p.id, p.direction, p.amount_cents, p.reason, p.occurred_at,
           m.nickname AS recorder_nickname, c.name AS category_name
    FROM piggy_bank_transactions p JOIN members m ON m.id = p.recorded_by_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.deleted_at IS NULL AND substr(p.occurred_at, 1, 10) = ?
    ORDER BY p.occurred_at
  `).all(day);
  return { date: day, content, comments, events, piggyTransactions };
}

export function daySummary(db, date) {
  const snapshot = daySnapshot(db, date);
  const preview = (value) => {
    const characters = [...String(value ?? "")];
    return { preview: characters.slice(0, 50).join(""), truncated: characters.length > 50 };
  };
  return {
    date: snapshot.date,
    content: snapshot.content.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      authorNickname: item.author_nickname,
      ...preview(item.body),
    })),
    comments: snapshot.comments.map((comment) => ({
      id: comment.id,
      contentId: comment.content_item_id,
      authorNickname: comment.author_nickname,
      ...preview(comment.body),
    })),
    events: snapshot.events.map((event) => ({
      id: event.id,
      kind: event.kind,
      title: event.title,
      date: event.date,
      repeatsYearly: event.repeatsYearly,
      author: event.author,
    })),
    piggyTransactions: snapshot.piggyTransactions.map((item) => ({
      id: item.id,
      direction: item.direction,
      amountYuan: (Number(item.amount_cents) / 100).toFixed(2),
      recorderNickname: item.recorder_nickname,
      category: item.category_name,
      ...preview(item.reason),
    })),
  };
}

export function monthSnapshot(db, month) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error("Invalid month");
  const [year, monthNumber] = month.split("-").map(Number);
  const first = `${month}-01`;
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const last = `${month}-${String(lastDay).padStart(2, "0")}`;
  const counts = Object.create(null);
  const add = (date) => { counts[date] = (counts[date] || 0) + 1; };
  db.prepare(`
    SELECT substr(occurred_at, 1, 10) AS day FROM content_items
    WHERE deleted_at IS NULL AND substr(occurred_at, 1, 10) BETWEEN ? AND ?
  `).all(first, last).forEach((row) => add(row.day));
  db.prepare(`
    SELECT substr(created_at, 1, 10) AS day FROM comments
    WHERE deleted_at IS NULL AND substr(created_at, 1, 10) BETWEEN ? AND ?
  `).all(first, last).forEach((row) => add(row.day));
  db.prepare(`
    SELECT substr(occurred_at, 1, 10) AS day FROM piggy_bank_transactions
    WHERE deleted_at IS NULL AND substr(occurred_at, 1, 10) BETWEEN ? AND ?
  `).all(first, last).forEach((row) => add(row.day));
  listCalendarEvents(db).forEach((event) => {
    const day = event.repeatsYearly ? `${month}-${event.date.slice(8, 10)}` : event.date;
    if (day >= first && day <= last && (!event.repeatsYearly || event.date.slice(5, 7) === month.slice(5))) add(day);
  });
  return { month, year, monthNumber, lastDay, firstWeekday: new Date(`${first}T00:00:00Z`).getUTCDay(), counts };
}
