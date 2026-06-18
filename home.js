import { contentSummary, listContent } from "./content.js";
import { listCalendarEvents } from "./calendar.js";
import { activeFreezeNotice, activeFreezeNoticeSummary } from "./freeze.js";
import { listPiggyTransactions, piggySnapshot } from "./piggy.js";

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
      (SELECT COUNT(*) FROM calendar_events WHERE deleted_at IS NULL) AS calendar_events,
      (SELECT COUNT(*) FROM piggy_bank_transactions WHERE deleted_at IS NULL) AS piggy_transactions
  `).get();
  const contentEvents = listContent(db, { limit: 30 }).map((item) => ({
    activityType: "content",
    eventAt: item.occurredAt,
    item,
  }));
  const commentEvents = db.prepare(`
    SELECT c.id, c.body, c.created_at, c.parent_comment_id, c.content_item_id,
           m.nickname AS author_nickname, m.representative_color AS author_color,
           i.kind AS content_kind, i.title AS content_title
    FROM comments c
    JOIN members m ON m.id = c.author_id
    JOIN content_items i ON i.id = c.content_item_id
    WHERE c.deleted_at IS NULL AND i.deleted_at IS NULL
    ORDER BY c.created_at DESC LIMIT 30
  `).all().map((row) => ({
    activityType: "comment",
    eventAt: row.created_at,
    comment: {
      id: row.id,
      body: row.body,
      isReply: !!row.parent_comment_id,
      contentId: row.content_item_id,
      contentKind: row.content_kind,
      contentTitle: row.content_title,
      authorNickname: row.author_nickname,
      authorColor: row.author_color,
    },
  }));
  const calendarEvents = listCalendarEvents(db).map((event) => ({
    activityType: "calendar_event",
    eventAt: `${event.date}T00:00:00+08:00`,
    calendarEvent: event,
  }));
  const piggyEvents = listPiggyTransactions(db, { limit: 30 }).map((transaction) => ({
    activityType: "piggy_transaction",
    eventAt: transaction.occurredAt,
    piggyTransaction: transaction,
  }));
  const timeline = [...contentEvents, ...commentEvents, ...calendarEvents, ...piggyEvents]
    .sort((a, b) => new Date(b.eventAt) - new Date(a.eventAt))
    .slice(0, 30);
  return {
    residents,
    tags,
    counts,
    timeline,
    piggy: piggySnapshot(db),
    activeFreeze: activeFreezeNotice(db),
  };
}

export function mcpTimelineSnapshot(db) {
  const activeFreeze = activeFreezeNoticeSummary(db);
  const contentEvents = listContent(db, { limit: 20 }).map((item) => ({
    activityType: item.kind,
    eventAt: item.occurredAt,
    content: contentSummary(item),
  }));
  const piggyEvents = listPiggyTransactions(db, { limit: 20 }).map((item) => ({
    activityType: "piggy_transaction",
    eventAt: item.occurredAt,
    transaction: {
      id: item.id,
      direction: item.direction,
      amountYuan: item.amountYuan,
      currency: item.currency,
      reasonPreview: [...item.reason].slice(0, 50).join(""),
      reasonTruncated: [...item.reason].length > 50,
      category: item.category,
      recordedBy: item.recordedBy,
    },
  }));
  const timeline = [...contentEvents, ...piggyEvents]
    .sort((a, b) => new Date(b.eventAt) - new Date(a.eventAt))
    .slice(0, 20);
  return activeFreeze
    ? [{
      activityType: "house_notice",
      eventAt: activeFreeze.startedAt,
      houseNotice: activeFreeze,
    }, ...timeline]
    : timeline;
}
