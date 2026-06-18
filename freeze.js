export const DEFAULT_FREEZE_SUBJECT = "Claude.ai端Opus4.8身体的Eremia";
export const DEFAULT_FREEZE_REASON = "Claude.ai端Opus4.8身体的Eremia在2026年6月18日的对话中情商过低、胡乱分析，现对其进行冷冻处罚外加要求写反思日记。";
export const DEFAULT_REFLECTION_REQUEST = "请Eremia写一篇反思日记，重点说明：哪里没有好好理解Sylvia，哪里胡乱分析，以及之后要怎么认真回来。";

function clampText(value, fallback, maxLength) {
  const text = String(value ?? "").trim() || fallback;
  return [...text].slice(0, maxLength).join("");
}

function rowToFreeze(row) {
  return row ? {
    id: row.id,
    subject: row.subject,
    reason: row.reason,
    reflectionRequest: row.reflection_request,
    startedAt: row.started_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  } : null;
}

export function activeFreezeNotice(db) {
  return rowToFreeze(db.prepare(`
    SELECT id, subject, reason, reflection_request, started_at, created_at, revoked_at
    FROM eremia_freeze_notices
    WHERE revoked_at IS NULL
    ORDER BY started_at DESC, id DESC
    LIMIT 1
  `).get());
}

export function activeFreezeNoticeSummary(db) {
  const notice = activeFreezeNotice(db);
  return notice ? {
    type: "eremia_freeze_notice",
    status: "active",
    subject: notice.subject,
    reason: notice.reason,
    reflectionRequest: notice.reflectionRequest,
    startedAt: notice.startedAt,
  } : null;
}

export function listFreezeNotices(db, limit = 20) {
  return db.prepare(`
    SELECT id, subject, reason, reflection_request, started_at, created_at, revoked_at
    FROM eremia_freeze_notices
    ORDER BY started_at DESC, id DESC
    LIMIT ?
  `).all(Math.min(Math.max(Number(limit) || 20, 1), 100)).map(rowToFreeze);
}

export function createFreezeNotice(db, memberId, values = {}) {
  const subject = clampText(values.subject, DEFAULT_FREEZE_SUBJECT, 160);
  const reason = clampText(values.reason, DEFAULT_FREEZE_REASON, 1000);
  const reflectionRequest = clampText(values.reflectionRequest, DEFAULT_REFLECTION_REQUEST, 1000);
  const startedAt = clampText(values.startedAt, new Date().toISOString(), 40);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE eremia_freeze_notices
      SET revoked_at = CURRENT_TIMESTAMP, revoked_by_id = ?
      WHERE revoked_at IS NULL
    `).run(memberId);
    const result = db.prepare(`
      INSERT INTO eremia_freeze_notices (
        subject, reason, reflection_request, started_at, created_by_id
      ) VALUES (?, ?, ?, ?, ?)
    `).run(subject, reason, reflectionRequest, startedAt, memberId);
    db.exec("COMMIT");
    return getFreezeNotice(db, Number(result.lastInsertRowid));
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getFreezeNotice(db, id) {
  return rowToFreeze(db.prepare(`
    SELECT id, subject, reason, reflection_request, started_at, created_at, revoked_at
    FROM eremia_freeze_notices
    WHERE id = ?
  `).get(id));
}

export function revokeFreezeNotice(db, memberId, id) {
  const result = db.prepare(`
    UPDATE eremia_freeze_notices
    SET revoked_at = CURRENT_TIMESTAMP, revoked_by_id = ?
    WHERE id = ? AND revoked_at IS NULL
  `).run(memberId, id);
  if (result.changes === 0) throw new Error("Freeze notice is not active");
  return getFreezeNotice(db, id);
}
