const DIRECTIONS = new Set(["income", "expense"]);

function required(value, name, maxLength) {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new Error(`${name} is required`);
  if (normalized.length > maxLength) throw new Error(`${name} is too long`);
  return normalized;
}

function occurredAt(value) {
  if (!value) return new Date().toISOString();
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? `${value}:00+08:00`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) throw new Error("Invalid occurred_at");
  return parsed.toISOString();
}

function amountCents(value) {
  const normalized = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) throw new Error("Amount must be a positive CNY value with at most two decimals");
  const [yuan, fraction = ""] = normalized.split(".");
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000_00) {
    throw new Error("Amount is outside the supported range");
  }
  return cents;
}

function yuan(cents) {
  return (Number(cents) / 100).toFixed(2);
}

function categoryId(db, name) {
  const normalized = required(name, "category", 80);
  const category = db.prepare(`
    SELECT id FROM categories WHERE name = ? AND deleted_at IS NULL
  `).get(normalized);
  if (!category) throw new Error(`Unknown piggy-bank category: ${normalized}`);
  return category.id;
}

function transactionRow(db, id, includeDeleted = false) {
  return db.prepare(`
    SELECT p.*, m.slug AS recorder_slug, m.nickname AS recorder_nickname,
           m.representative_color AS recorder_color,
           c.name AS category_name, c.color AS category_color
    FROM piggy_bank_transactions p
    JOIN members m ON m.id = p.recorded_by_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.id = ? ${includeDeleted ? "" : "AND p.deleted_at IS NULL"}
  `).get(Number(id));
}

function present(row) {
  if (!row) return null;
  return {
    id: row.id,
    direction: row.direction,
    amountCents: row.amount_cents,
    amountYuan: yuan(row.amount_cents),
    currency: row.currency,
    reason: row.reason,
    category: row.category_name,
    categoryColor: row.category_color,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    recordedBy: {
      id: row.recorded_by_id,
      slug: row.recorder_slug,
      nickname: row.recorder_nickname,
      color: row.recorder_color,
    },
  };
}

function ownTransaction(db, actorId, id) {
  const row = transactionRow(db, id, true);
  if (!row) throw new Error("Piggy-bank transaction not found");
  if (row.recorded_by_id !== actorId) throw new Error("You can only change your own piggy-bank transaction");
  return row;
}

function audit(db, actorId, action, entityId) {
  db.prepare(`
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id)
    VALUES (?, ?, 'piggy_bank_transaction', ?)
  `).run(actorId, action, entityId);
}

export function listPiggyCategories(db) {
  return db.prepare(`
    SELECT name, color FROM categories WHERE deleted_at IS NULL ORDER BY id
  `).all();
}

export function getPiggyTransaction(db, id, includeDeleted = false) {
  return present(transactionRow(db, id, includeDeleted));
}

export function listPiggyTransactions(db, filters = {}) {
  const where = [
    filters.deletedOnly
      ? "p.deleted_at IS NOT NULL"
      : filters.includeDeleted ? "1 = 1" : "p.deleted_at IS NULL",
  ];
  const params = [];
  if (filters.direction) {
    if (!DIRECTIONS.has(filters.direction)) throw new Error("Invalid transaction direction");
    where.push("p.direction = ?");
    params.push(filters.direction);
  }
  const limit = Math.min(Math.max(Number(filters.limit) || 100, 1), 200);
  const offset = Math.max(Number(filters.offset) || 0, 0);
  return db.prepare(`
    SELECT p.*, m.slug AS recorder_slug, m.nickname AS recorder_nickname,
           m.representative_color AS recorder_color,
           c.name AS category_name, c.color AS category_color
    FROM piggy_bank_transactions p
    JOIN members m ON m.id = p.recorded_by_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE ${where.join(" AND ")}
    ORDER BY p.occurred_at DESC, p.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset).map(present);
}

export function piggySnapshot(db, options = {}) {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN direction = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
      COALESCE(SUM(CASE WHEN direction = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents
    FROM piggy_bank_transactions WHERE deleted_at IS NULL
  `).get();
  const balanceCents = Number(totals.income_cents) - Number(totals.expense_cents);
  const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 50);
  const page = Math.max(Number(options.page) || 1, 1);
  const totalTransactions = Number(db.prepare(`
    SELECT COUNT(*) AS count FROM piggy_bank_transactions WHERE deleted_at IS NULL
  `).get().count);
  return {
    currency: "CNY",
    balanceCents,
    balanceYuan: yuan(balanceCents),
    incomeCents: Number(totals.income_cents),
    incomeYuan: yuan(totals.income_cents),
    expenseCents: Number(totals.expense_cents),
    expenseYuan: yuan(totals.expense_cents),
    page,
    pageSize: limit,
    totalTransactions,
    totalPages: Math.max(Math.ceil(totalTransactions / limit), 1),
    transactions: listPiggyTransactions(db, { limit, offset: (page - 1) * limit }),
  };
}

export function createPiggyTransaction(db, actorId, input) {
  const direction = String(input.direction || "");
  if (!DIRECTIONS.has(direction)) throw new Error("Invalid transaction direction");
  const cents = amountCents(input.amount);
  const reason = required(input.reason, "reason", 500);
  const date = occurredAt(input.occurredAt);
  const category = categoryId(db, input.category);
  const result = db.prepare(`
    INSERT INTO piggy_bank_transactions
      (direction, amount_cents, reason, recorded_by_id, occurred_at, currency, category_id, updated_at)
    VALUES (?, ?, ?, ?, ?, 'CNY', ?, CURRENT_TIMESTAMP)
  `).run(direction, cents, reason, actorId, date, category);
  const id = Number(result.lastInsertRowid);
  audit(db, actorId, "create", id);
  return getPiggyTransaction(db, id);
}

export function updatePiggyTransaction(db, actorId, id, input) {
  const current = ownTransaction(db, actorId, id);
  if (current.deleted_at) throw new Error("Restore deleted transaction before editing");
  const direction = String(input.direction || current.direction);
  if (!DIRECTIONS.has(direction)) throw new Error("Invalid transaction direction");
  const cents = amountCents(input.amount);
  const reason = required(input.reason, "reason", 500);
  const date = occurredAt(input.occurredAt || current.occurred_at);
  const category = categoryId(db, input.category);
  db.prepare(`
    UPDATE piggy_bank_transactions
    SET direction = ?, amount_cents = ?, reason = ?, occurred_at = ?,
        category_id = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(direction, cents, reason, date, category, current.id);
  audit(db, actorId, "update", current.id);
  return getPiggyTransaction(db, current.id);
}

export function deletePiggyTransaction(db, actorId, id) {
  const current = ownTransaction(db, actorId, id);
  if (!current.deleted_at) {
    db.prepare(`
      UPDATE piggy_bank_transactions SET deleted_at = CURRENT_TIMESTAMP, deleted_by_id = ? WHERE id = ?
    `).run(actorId, current.id);
    audit(db, actorId, "soft_delete", current.id);
  }
  return getPiggyTransaction(db, current.id, true);
}

export function restorePiggyTransaction(db, actorId, id) {
  const current = ownTransaction(db, actorId, id);
  db.prepare(`
    UPDATE piggy_bank_transactions SET deleted_at = NULL, deleted_by_id = NULL,
      updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(current.id);
  audit(db, actorId, "restore", current.id);
  return getPiggyTransaction(db, current.id);
}
