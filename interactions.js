const HEART = "heart";

function requiredBody(value) {
  const body = String(value ?? "").trim();
  if (!body) throw new Error("Comment body is required");
  if (body.length > 10000) throw new Error("Comment body is too long");
  return body;
}

function requireContent(db, contentId) {
  const row = db.prepare("SELECT id FROM content_items WHERE id = ? AND deleted_at IS NULL").get(Number(contentId));
  if (!row) throw new Error("Content not found");
  return row.id;
}

function commentRow(db, id) {
  return db.prepare(`
    SELECT c.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color
    FROM comments c JOIN members m ON m.id = c.author_id WHERE c.id = ?
  `).get(Number(id));
}

function presentComment(row) {
  return {
    id: row.id,
    contentId: row.content_item_id,
    parentCommentId: row.parent_comment_id,
    body: row.deleted_at ? null : row.body,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: row.author_id,
      slug: row.author_slug,
      nickname: row.author_nickname,
      color: row.author_color,
    },
  };
}

export function listComments(db, contentId) {
  requireContent(db, contentId);
  return db.prepare(`
    SELECT c.*, m.slug AS author_slug, m.nickname AS author_nickname,
           m.representative_color AS author_color
    FROM comments c JOIN members m ON m.id = c.author_id
    WHERE c.content_item_id = ?
    ORDER BY c.created_at, c.id
  `).all(Number(contentId)).map(presentComment);
}

export function createComment(db, actorId, contentId, body, parentCommentId = null) {
  const targetId = requireContent(db, contentId);
  if (parentCommentId) {
    const parent = commentRow(db, parentCommentId);
    if (!parent || parent.content_item_id !== targetId || parent.deleted_at) {
      throw new Error("Parent comment not found");
    }
  }
  const result = db.prepare(`
    INSERT INTO comments (content_item_id, parent_comment_id, author_id, body)
    VALUES (?, ?, ?, ?)
  `).run(targetId, parentCommentId ? Number(parentCommentId) : null, actorId, requiredBody(body));
  return presentComment(commentRow(db, Number(result.lastInsertRowid)));
}

export function updateComment(db, actorId, id, body) {
  const current = commentRow(db, id);
  if (!current) throw new Error("Comment not found");
  if (current.author_id !== actorId) throw new Error("You can only change your own comment");
  if (current.deleted_at) throw new Error("Deleted comments cannot be edited");
  db.prepare("UPDATE comments SET body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(requiredBody(body), current.id);
  return presentComment(commentRow(db, current.id));
}

export function deleteComment(db, actorId, id) {
  const current = commentRow(db, id);
  if (!current) throw new Error("Comment not found");
  if (current.author_id !== actorId) throw new Error("You can only change your own comment");
  if (!current.deleted_at) {
    db.prepare(`
      UPDATE comments SET deleted_at = CURRENT_TIMESTAMP, deleted_by_id = ? WHERE id = ?
    `).run(actorId, current.id);
  }
  return presentComment(commentRow(db, current.id));
}

function requireReactionTarget(db, targetType, targetId) {
  if (targetType === "content_item") return requireContent(db, targetId);
  if (targetType === "comment") {
    const comment = commentRow(db, targetId);
    if (!comment || comment.deleted_at) throw new Error("Comment not found");
    return comment.id;
  }
  throw new Error("Invalid reaction target");
}

export function toggleHeart(db, actorId, targetType, targetId) {
  const id = requireReactionTarget(db, targetType, targetId);
  const current = db.prepare(`
    SELECT id FROM reactions WHERE target_type = ? AND target_id = ? AND author_id = ? AND reaction = ?
  `).get(targetType, id, actorId, HEART);
  if (current) {
    db.prepare("DELETE FROM reactions WHERE id = ?").run(current.id);
  } else {
    db.prepare(`
      INSERT INTO reactions (target_type, target_id, author_id, reaction) VALUES (?, ?, ?, ?)
    `).run(targetType, id, actorId, HEART);
  }
  return reactionSummary(db, targetType, id, actorId);
}

export function reactionSummary(db, targetType, targetId, actorId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS count,
      MAX(CASE WHEN author_id = ? THEN 1 ELSE 0 END) AS reacted_by_actor
    FROM reactions WHERE target_type = ? AND target_id = ? AND reaction = ?
  `).get(actorId, targetType, Number(targetId), HEART);
  return { targetType, targetId: Number(targetId), reaction: HEART, count: row.count, reactedByActor: !!row.reacted_by_actor };
}

export function contentInteractions(db, contentId, actorId) {
  return {
    comments: listComments(db, contentId).map((comment) => ({
      ...comment,
      heart: reactionSummary(db, "comment", comment.id, actorId),
    })),
    heart: reactionSummary(db, "content_item", contentId, actorId),
  };
}
