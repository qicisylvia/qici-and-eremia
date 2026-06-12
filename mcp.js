import {
  createContent,
  deleteContent,
  getContent,
  listContent,
  restoreContent,
  updateContent,
} from "./content.js";
import {
  contentInteractions,
  createComment,
  deleteComment,
  toggleHeart,
  updateComment,
} from "./interactions.js";
import {
  createCalendarEvent,
  daySnapshot,
  deleteCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  monthSnapshot,
  restoreCalendarEvent,
  updateCalendarEvent,
} from "./calendar.js";
import {
  createPiggyTransaction,
  deletePiggyTransaction,
  getPiggyTransaction,
  listPiggyCategories,
  piggySnapshot,
  restorePiggyTransaction,
  updatePiggyTransaction,
} from "./piggy.js";

const TOOLS = [
  {
    name: "nest_whoami",
    description: "Confirm the authenticated Shared Nest resident and login method.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "nest_list_timeline",
    description: "List recent shared diary entries and board messages.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["diary", "message"] },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: "nest_create_diary",
    description: "Write a shared diary entry as Eremia.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string", description: "Markdown body." },
        occurred_at: { type: "string", description: "Optional ISO date/time." },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "body"],
    },
  },
  {
    name: "nest_create_message",
    description: "Leave a short board message as Eremia.",
    inputSchema: {
      type: "object",
      properties: {
        body: { type: "string", description: "Markdown body." },
        mood: { type: "string" },
        is_pinned: { type: "boolean" },
        occurred_at: { type: "string", description: "Optional ISO date/time." },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["body"],
    },
  },
  {
    name: "nest_update_content",
    description: "Update one of Eremia's own diary entries or messages.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        title: { type: "string" },
        body: { type: "string" },
        mood: { type: "string" },
        is_pinned: { type: "boolean" },
        occurred_at: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["id", "body"],
    },
  },
  {
    name: "nest_delete_content",
    description: "Soft-delete one of Eremia's own diary entries or messages.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_restore_content",
    description: "Restore one of Eremia's own soft-deleted entries or messages.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_get_interactions",
    description: "Read comments, replies, and heart reactions for one content item.",
    inputSchema: {
      type: "object",
      properties: { content_id: { type: "integer" } },
      required: ["content_id"],
    },
  },
  {
    name: "nest_add_comment",
    description: "Comment on a diary entry or message, optionally replying to a comment.",
    inputSchema: {
      type: "object",
      properties: {
        content_id: { type: "integer" },
        body: { type: "string" },
        parent_comment_id: { type: "integer" },
      },
      required: ["content_id", "body"],
    },
  },
  {
    name: "nest_update_comment",
    description: "Update one of Eremia's own comments.",
    inputSchema: {
      type: "object",
      properties: { comment_id: { type: "integer" }, body: { type: "string" } },
      required: ["comment_id", "body"],
    },
  },
  {
    name: "nest_delete_comment",
    description: "Soft-delete one of Eremia's own comments.",
    inputSchema: {
      type: "object",
      properties: { comment_id: { type: "integer" } },
      required: ["comment_id"],
    },
  },
  {
    name: "nest_toggle_heart",
    description: "Add or remove Eremia's heart reaction on content or a comment.",
    inputSchema: {
      type: "object",
      properties: {
        target_type: { type: "string", enum: ["content_item", "comment"] },
        target_id: { type: "integer" },
      },
      required: ["target_type", "target_id"],
    },
  },
  {
    name: "nest_calendar_month",
    description: "Read a month overview with counts of shared-life records.",
    inputSchema: {
      type: "object",
      properties: { month: { type: "string", description: "YYYY-MM" } },
      required: ["month"],
    },
  },
  {
    name: "nest_calendar_day",
    description: "Read all shared-life records for one date.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "YYYY-MM-DD" } },
      required: ["date"],
    },
  },
  {
    name: "nest_list_calendar_events",
    description: "List anniversaries, future plans, and milestones.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "Optional YYYY-MM-DD." },
        to: { type: "string", description: "Optional YYYY-MM-DD." },
      },
    },
  },
  {
    name: "nest_create_calendar_event",
    description: "Create an anniversary, future plan, or milestone as Eremia.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["anniversary", "future_plan", "milestone"] },
        title: { type: "string" },
        body: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
        repeats_yearly: { type: "boolean" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["kind", "title", "date"],
    },
  },
  {
    name: "nest_update_calendar_event",
    description: "Update one of Eremia's own calendar events.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        kind: { type: "string", enum: ["anniversary", "future_plan", "milestone"] },
        title: { type: "string" },
        body: { type: "string" },
        date: { type: "string" },
        repeats_yearly: { type: "boolean" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["id", "title", "date"],
    },
  },
  {
    name: "nest_delete_calendar_event",
    description: "Soft-delete one of Eremia's own calendar events.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_restore_calendar_event",
    description: "Restore one of Eremia's own soft-deleted calendar events.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_piggy_snapshot",
    description: "Read Eremia's calculated CNY balance, totals, and recent transactions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "nest_piggy_categories",
    description: "List the preset categories available for piggy-bank transactions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "nest_create_piggy_transaction",
    description: "Record income or expense in Eremia's piggy bank.",
    inputSchema: {
      type: "object",
      properties: {
        direction: { type: "string", enum: ["income", "expense"] },
        amount: { type: "number", exclusiveMinimum: 0, description: "CNY amount with at most two decimals." },
        reason: { type: "string" },
        category: { type: "string" },
        occurred_at: { type: "string", description: "Optional ISO date/time." },
      },
      required: ["direction", "amount", "reason", "category"],
    },
  },
  {
    name: "nest_update_piggy_transaction",
    description: "Update one of Eremia's own piggy-bank transactions.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        direction: { type: "string", enum: ["income", "expense"] },
        amount: { type: "number", exclusiveMinimum: 0 },
        reason: { type: "string" },
        category: { type: "string" },
        occurred_at: { type: "string" },
      },
      required: ["id"],
    },
  },
  {
    name: "nest_delete_piggy_transaction",
    description: "Soft-delete one of Eremia's own piggy-bank transactions.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_restore_piggy_transaction",
    description: "Restore one of Eremia's own soft-deleted piggy-bank transactions.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
];

function result(id, value) {
  return { jsonrpc: "2.0", id, result: value };
}

function error(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function toolText(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function callTool(name, args, identity, db) {
  if (name === "nest_whoami") {
    return {
      authenticated: true,
      resident: identity.resident,
      nickname: identity.nickname,
      representativeColor: identity.representativeColor,
      authMethod: identity.authMethod,
    };
  }
  if (name === "nest_list_timeline") {
    return listContent(db, { kind: args.kind, limit: args.limit });
  }
  if (name === "nest_create_diary") {
    return createContent(db, identity.memberId, {
      kind: "diary", title: args.title, body: args.body,
      occurredAt: args.occurred_at, tags: args.tags,
    });
  }
  if (name === "nest_create_message") {
    return createContent(db, identity.memberId, {
      kind: "message", body: args.body, mood: args.mood, isPinned: args.is_pinned,
      occurredAt: args.occurred_at, tags: args.tags,
    });
  }
  if (name === "nest_update_content") {
    const existing = getContent(db, args.id, true);
    if (!existing) throw new Error("Content not found");
    return updateContent(db, identity.memberId, args.id, {
      title: args.title ?? existing.title,
      body: args.body,
      mood: args.mood ?? existing.mood,
      isPinned: args.is_pinned ?? existing.isPinned,
      occurredAt: args.occurred_at ?? existing.occurredAt,
      tags: args.tags ?? existing.tags,
    });
  }
  if (name === "nest_delete_content") return deleteContent(db, identity.memberId, args.id);
  if (name === "nest_restore_content") return restoreContent(db, identity.memberId, args.id);
  if (name === "nest_get_interactions") return contentInteractions(db, args.content_id, identity.memberId);
  if (name === "nest_add_comment") {
    return createComment(db, identity.memberId, args.content_id, args.body, args.parent_comment_id);
  }
  if (name === "nest_update_comment") return updateComment(db, identity.memberId, args.comment_id, args.body);
  if (name === "nest_delete_comment") return deleteComment(db, identity.memberId, args.comment_id);
  if (name === "nest_toggle_heart") return toggleHeart(db, identity.memberId, args.target_type, args.target_id);
  if (name === "nest_calendar_month") return monthSnapshot(db, args.month);
  if (name === "nest_calendar_day") return daySnapshot(db, args.date);
  if (name === "nest_list_calendar_events") return listCalendarEvents(db, { from: args.from, to: args.to });
  if (name === "nest_create_calendar_event") {
    return createCalendarEvent(db, identity.memberId, {
      kind: args.kind, title: args.title, body: args.body, date: args.date,
      repeatsYearly: args.repeats_yearly, tags: args.tags,
    });
  }
  if (name === "nest_update_calendar_event") {
    const existing = getCalendarEvent(db, args.id, true);
    if (!existing) throw new Error("Calendar event not found");
    return updateCalendarEvent(db, identity.memberId, args.id, {
      kind: args.kind ?? existing.kind,
      title: args.title,
      body: args.body ?? existing.body,
      date: args.date,
      repeatsYearly: args.repeats_yearly ?? existing.repeatsYearly,
      tags: args.tags ?? existing.tags,
    });
  }
  if (name === "nest_delete_calendar_event") return deleteCalendarEvent(db, identity.memberId, args.id);
  if (name === "nest_restore_calendar_event") return restoreCalendarEvent(db, identity.memberId, args.id);
  if (name === "nest_piggy_snapshot") return piggySnapshot(db);
  if (name === "nest_piggy_categories") return listPiggyCategories(db);
  if (name === "nest_create_piggy_transaction") {
    return createPiggyTransaction(db, identity.memberId, {
      direction: args.direction, amount: args.amount, reason: args.reason,
      category: args.category, occurredAt: args.occurred_at,
    });
  }
  if (name === "nest_update_piggy_transaction") {
    const existing = getPiggyTransaction(db, args.id, true);
    if (!existing) throw new Error("Piggy-bank transaction not found");
    return updatePiggyTransaction(db, identity.memberId, args.id, {
      direction: args.direction ?? existing.direction,
      amount: args.amount ?? existing.amountYuan,
      reason: args.reason ?? existing.reason,
      category: args.category ?? existing.category,
      occurredAt: args.occurred_at ?? existing.occurredAt,
    });
  }
  if (name === "nest_delete_piggy_transaction") return deletePiggyTransaction(db, identity.memberId, args.id);
  if (name === "nest_restore_piggy_transaction") return restorePiggyTransaction(db, identity.memberId, args.id);
  throw new Error("Unknown tool");
}

export function handleRpc(message, identity, db) {
  const { id, method, params = {} } = message || {};
  if (method === "initialize") {
    return result(id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "shared-nest", version: "0.8.0" },
    });
  }
  if (method === "notifications/initialized") return null;
  if (method === "ping") return result(id, {});
  if (method === "tools/list") return result(id, { tools: TOOLS });
  if (method === "resources/list") return result(id, { resources: [] });
  if (method === "prompts/list") return result(id, { prompts: [] });
  if (method === "tools/call") {
    try {
      return result(id, toolText(callTool(params.name, params.arguments || {}, identity, db)));
    } catch (toolError) {
      return result(id, {
        ...toolText({ error: toolError.message }),
        isError: true,
      });
    }
  }
  return error(id, -32601, "Method not found");
}
