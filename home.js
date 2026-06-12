import { listContent } from "./content.js";

export function homeSnapshot(db) {
  const residents = db.prepare(`
    SELECT slug, nickname, representative_color FROM members ORDER BY id
  `).all().map((row) => ({
    slug: row.slug,
    nickname: row.nickname,
    color: row.representative_color,
  }));
  const tags = db.prepare(`
    SELECT name, color FROM tags WHERE deleted_at IS NULL ORDER BY id
  `).all();
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM content_items WHERE deleted_at IS NULL AND kind = 'diary') AS diaries,
      (SELECT COUNT(*) FROM content_items WHERE deleted_at IS NULL AND kind = 'message') AS messages,
      (SELECT COUNT(*) FROM comments WHERE deleted_at IS NULL) AS comments,
      (SELECT COUNT(*) FROM calendar_events WHERE deleted_at IS NULL) AS calendar_events
  `).get();
  return { residents, tags, counts, timeline: listContent(db, { limit: 30 }) };
}
