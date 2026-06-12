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
  throw new Error("Unknown tool");
}

export function handleRpc(message, identity, db) {
  const { id, method, params = {} } = message || {};
  if (method === "initialize") {
    return result(id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "shared-nest", version: "0.6.0" },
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
