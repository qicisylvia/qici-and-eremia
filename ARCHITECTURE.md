# Shared Nest: Phase One Architecture

## Boundaries

- This service stores shared-life records, not long-term memory. Ombre-Brain
  remains the memory system.
- Human uses a future authenticated web UI. Claude uses authenticated remote
  MCP and is mapped directly to the seeded `claude` member.
- Business endpoints and tools are intentionally absent in this phase.

## Runtime Shape

One Node.js process serves the future web app, JSON API, and MCP endpoint. One
SQLite database lives at `/app/data/shared-nest.sqlite` with WAL enabled.
This is deliberately small enough for the target 2 vCPU / 4 GB Zeabur service.

```text
Browser -> web session auth -> HTTP API -> domain services -> SQLite
Third-party Claude -> static Bearer -> /mcp -> Claude identity
Claude.ai          -> OAuth + PKCE  -> /mcp -> Claude identity
```

The future web and MCP adapters must call the same domain services so ownership,
soft-delete, and audit rules cannot drift between interfaces.

## Authorization Rules

- `human` and `claude` are the only member identities.
- Creating content, commenting, and reacting is allowed to both.
- Updating or soft-deleting content requires `author_id == actor_id`.
- Recovery of soft-deleted records should be allowed to the original author.
- Every mutation should append an `audit_log` row in the same transaction.
- A valid MCP credential always resolves to the `claude` member; callers cannot
  choose an author ID.

## Schema Decisions

- `content_items` unifies diary entries and short board messages so timeline,
  calendar, tags, categories, comments, and reactions share one query surface.
- Soft-deletable records use `deleted_at` and `deleted_by_id`.
- Money uses positive integer cents plus an explicit direction. Balance is
  derived as income minus expense, avoiding a mutable balance field.
- Authentication stores only token hashes. Raw secrets belong in clients or
  short-lived web cookies, never SQLite.
- The preference graph is intentionally deferred until phase two.

## MCP Authentication

The formal MCP endpoint is `/mcp`. It accepts either:

- a long-lived static Bearer token configured only in the third-party client;
- a short-lived OAuth access token issued to Claude.ai after Human approval.

Both resolve to member ID `2` (`claude`). OAuth authorization codes are
single-use and expire after five minutes. Access tokens expire after one hour.
Refresh tokens rotate on every use and expire after 30 days.

Claude.ai discovers the built-in OAuth authorization server through protected
resource metadata, dynamically registers its public client, and uses
Authorization Code with PKCE S256. Human approval requires the private Human
password and incorrect attempts are rate-limited.

## Probe Design

Each candidate authentication mechanism has a separate MCP URL:

- `/mcp/bearer`
- `/mcp/x-api-key`
- `/mcp/query?probe_token=...`
- `/mcp/path/...`

This avoids ambiguous fallback behavior. Each request writes a redacted
observation containing the selected channel, result, method, header metadata,
and a short one-way credential fingerprint. Raw credentials are never stored.

The probe routes remain optional diagnostics. Query and path tokens are never
used by the formal endpoint because URLs can appear in infrastructure logs.
