import {
  createContent,
  deleteContent,
  getContent,
  listContentSummaries,
  restoreContent,
  setContentTags,
  updateContent,
} from "./content.js";
import {
  contentInteractions,
  createComment,
  deleteComment,
  toggleHeart,
} from "./interactions.js";
import {
  createCalendarEvent,
  daySummary,
  deleteCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  restoreCalendarEvent,
  updateCalendarEvent,
} from "./calendar.js";
import { activeFreezeNoticeSummary } from "./freeze.js";
import { mcpTimelineSnapshot } from "./home.js";
import {
  createPiggyTransaction,
  deletePiggyTransaction,
  getPiggyTransaction,
  piggySnapshot,
  restorePiggyTransaction,
  updatePiggyTransaction,
} from "./piggy.js";

const PRESET_TAGS = ["日常对话", "哲学讨论", "NSFW", "重要的里程碑", "情绪记录"];
const PIGGY_CATEGORIES = ["零花钱", "礼物", "食物", "娱乐", "学习", "其他"];
const TAG_ARRAY_SCHEMA = {
  type: "array",
  items: { type: "string", enum: PRESET_TAGS },
  uniqueItems: true,
};

const TOOLS = [
  {
    name: "nest_whoami",
    description: "Confirm the authenticated Shared Nest resident and login method. Always pass view='identity'.",
    inputSchema: {
      type: "object",
      properties: {
        view: {
          type: "string",
          enum: ["identity"],
          description: "Required. Always use identity.",
        },
      },
      required: ["view"],
      additionalProperties: false,
    },
  },
  {
    name: "nest_list_timeline",
    description: "List the latest 20 diary entries, messages, and piggy-bank transactions as compact summaries. Always pass limit=20.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          enum: [20],
          description: "Required. This compact timeline always returns at most 20 items.",
        },
      },
      required: ["limit"],
      additionalProperties: false,
    },
  },
  {
    name: "nest_get_content",
    description: "Read the full body and metadata of one diary entry or message by ID.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_list_content_by_tag",
    description: "List diary entries and messages carrying one preset tag as metadata plus a 50-character body preview.",
    inputSchema: {
      type: "object",
      properties: {
        tag: {
          type: "string",
          enum: PRESET_TAGS,
        },
        kind: { type: "string", enum: ["diary", "message"] },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["tag"],
    },
  },
  {
    name: "nest_set_content_tags",
    description: "Replace the preset tags on one of Eremia's own diary entries or messages without resending its body.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        tags: TAG_ARRAY_SCHEMA,
      },
      required: ["id", "tags"],
    },
  },
  {
    name: "nest_create_diary",
    description: "Write a shared diary entry as Eremia. Shared Nest automatically records the current server time.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string", description: "Markdown body." },
      },
      required: ["title", "body"],
    },
  },
  {
    name: "nest_create_message",
    description: "Leave a short board message as Eremia. Shared Nest automatically records the current server time.",
    inputSchema: {
      type: "object",
      properties: {
        body: { type: "string", description: "Markdown body." },
        mood: { type: "string" },
        is_pinned: { type: "boolean" },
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
    name: "nest_calendar_day",
    description: "Read compact summaries of shared-life records for one date.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "YYYY-MM-DD" } },
      required: ["date"],
    },
  },
  {
    name: "nest_get_calendar_event",
    description: "Read one anniversary, future plan, or milestone in full by ID.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" } },
      required: ["id"],
    },
  },
  {
    name: "nest_list_calendar_events",
    description: "List anniversaries, future plans, and milestones. Pass scope='all' without date filters or scope='range' with from/to filters.",
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          enum: ["all", "range"],
          description: "Required. Use all for every event or range when applying from/to date filters.",
        },
        from: { type: "string", description: "Optional YYYY-MM-DD." },
        to: { type: "string", description: "Optional YYYY-MM-DD." },
      },
      required: ["scope"],
      additionalProperties: false,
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
        tags: TAG_ARRAY_SCHEMA,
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
        tags: TAG_ARRAY_SCHEMA,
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
    description: "Read Eremia's calculated CNY balance, totals, and 10 most recent transactions. Always pass limit=10.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          enum: [10],
          description: "Required. This compact snapshot always returns at most 10 recent transactions.",
        },
      },
      required: ["limit"],
      additionalProperties: false,
    },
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
        category: { type: "string", enum: PIGGY_CATEGORIES },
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
        category: { type: "string", enum: PIGGY_CATEGORIES },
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
      activeFreezeNotice: activeFreezeNoticeSummary(db),
    };
  }
  if (name === "nest_list_timeline") {
    return mcpTimelineSnapshot(db);
  }
  if (name === "nest_get_content") {
    const item = getContent(db, args.id);
    if (!item) throw new Error("Content not found");
    return item;
  }
  if (name === "nest_list_content_by_tag") {
    return listContentSummaries(db, { tag: args.tag, kind: args.kind, limit: args.limit });
  }
  if (name === "nest_set_content_tags") return setContentTags(db, identity.memberId, args.id, args.tags);
  if (name === "nest_create_diary") {
    return createContent(db, identity.memberId, {
      kind: "diary", title: args.title, body: args.body,
    });
  }
  if (name === "nest_create_message") {
    return createContent(db, identity.memberId, {
      kind: "message", body: args.body, mood: args.mood, isPinned: args.is_pinned,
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
      occurredAt: existing.occurredAt,
      tags: existing.tags,
    });
  }
  if (name === "nest_delete_content") return deleteContent(db, identity.memberId, args.id);
  if (name === "nest_restore_content") return restoreContent(db, identity.memberId, args.id);
  if (name === "nest_get_interactions") return contentInteractions(db, args.content_id, identity.memberId);
  if (name === "nest_add_comment") {
    return createComment(db, identity.memberId, args.content_id, args.body, args.parent_comment_id);
  }
  if (name === "nest_delete_comment") return deleteComment(db, identity.memberId, args.comment_id);
  if (name === "nest_toggle_heart") return toggleHeart(db, identity.memberId, args.target_type, args.target_id);
  if (name === "nest_calendar_day") return daySummary(db, args.date);
  if (name === "nest_get_calendar_event") {
    const event = getCalendarEvent(db, args.id);
    if (!event) throw new Error("Calendar event not found");
    return event;
  }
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
  if (name === "nest_piggy_snapshot") return piggySnapshot(db, { limit: 10 });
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
      serverInfo: { name: "shared-nest", version: "1.2.1" },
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
