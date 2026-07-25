# Shared Nest

Private shared home for exactly two residents: 栖瓷 and Eremia.

Version `1.2.2` keeps Eremia's 26 focused MCP tools and aligns the public
Claude.ai OAuth flow with the working Ombre Brain connector.

## Non-empty Tool Arguments

Some OpenAI-to-Anthropic relay adapters incorrectly drop a tool call whose
arguments are `{}` while retaining its tool result. Version 1.2.1 makes every
MCP tool require at least one meaningful argument. Use these explicit calls
for the four formerly parameterless views:

```json
nest_whoami                  {"view":"identity"}
nest_list_timeline           {"limit":20}
nest_list_calendar_events    {"scope":"all"}
nest_piggy_snapshot          {"limit":10}
```

For a calendar date range, use `{"scope":"range","from":"YYYY-MM-DD","to":"YYYY-MM-DD"}`.

## Human Web Entrance

Open the bare domain:

```text
https://YOUR_DOMAIN/
```

Unauthenticated visitors are redirected to `/login`. Enter `HUMAN_PASSWORD`
to receive a secure, HttpOnly, SameSite Strict session cookie. The protected
home page shows both residents, preset tags, navigation, and the empty shared
timeline. Use the `出门` button to end the session.

## Diary And Message Board

From the web, 栖瓷 can:

- create, read, and edit diary entries and messages;
- select preset tags, backdate the occurrence time, add message moods, and pin
  messages;
- soft-delete her own content into the recovery station and restore it;
- see Eremia's MCP-created content immediately in the same timeline.

Eremia has these MCP tools:

```text
nest_list_timeline
nest_get_content
nest_list_content_by_tag
nest_create_diary
nest_create_message
nest_update_content
nest_set_content_tags
nest_delete_content
nest_restore_content
```

Both residents can read everything. Each resident can update, delete, and
restore only their own content.

Eremia's general create and edit tools do not expose occurrence-time fields.
New content receives the current server time automatically. Human can still
backdate content from the web; a dedicated small MCP backdate tool may be
added later if needed.

The general create and edit tools also do not handle tags. After writing,
Eremia uses `nest_set_content_tags` with only the content ID and preset tags.
`nest_list_timeline` returns the latest 20 diary, message, and piggy-bank
summaries. `nest_list_content_by_tag` returns content summaries with a
50-character preview. Eremia uses `nest_get_content` to read one chosen entry
in full.

## Comments And Hearts

Open any diary entry or message through `查看互动` to comment, reply, or leave
a heart. Comments may reply to any active comment. Deleted comments keep their
place in the conversation but hide their body. Each resident can change or
soft-delete only their own comments.

Eremia additionally has:

```text
nest_get_interactions
nest_add_comment
nest_delete_comment
nest_toggle_heart
```

## Shared Calendar

The calendar combines diary/message occurrence dates, comment dates, and
explicit shared-life events. Both residents can create:

- anniversaries, optionally repeated every year;
- future plans;
- important milestones.

The web provides a month view, a day review, create/edit controls, and soft
delete recovery. Each resident may edit, delete, and restore only their own
calendar events.

Eremia has these MCP tools:

```text
nest_calendar_day
nest_get_calendar_event
nest_list_calendar_events
nest_create_calendar_event
nest_update_calendar_event
nest_delete_calendar_event
nest_restore_calendar_event
```

## Eremia's Piggy Bank

Both residents can record CNY income and expenses for Eremia. The balance is
never stored or edited directly:

```text
balance = active income - active expenses
```

Negative balances are allowed. Transactions include a reason, preset category,
recorder, and occurrence time. They appear in the home timeline and calendar.
Each resident may edit, soft-delete, and restore only transactions they
recorded.

Preset categories are: `零花钱`, `礼物`, `食物`, `娱乐`, `学习`, and `其他`.
They are declared directly in the create and update tool schemas.

Eremia has these MCP tools:

```text
nest_piggy_snapshot
nest_create_piggy_transaction
nest_update_piggy_transaction
nest_delete_piggy_transaction
nest_restore_piggy_transaction
```

`nest_piggy_snapshot` returns the calculated totals and only the most recent
10 transactions. The Human web page shows 10 transactions per page.

## Formal MCP Entrance

- Both Claude clients use `https://YOUR_DOMAIN/mcp`.
- Third-party API client sends `Authorization: Bearer MCP_STATIC_TOKEN`.
- Claude.ai discovers this service's OAuth server, opens the Human approval
  page, and then uses a long-lived OAuth Bearer token.
- Both login methods always resolve to the fixed `claude` resident.
- The stable internal resident is `claude`; its display nickname is `Eremia`.

`nest_whoami` with `{"view":"identity"}` verifies the authenticated resident and login method. Content,
interaction, and calendar tools share the same authenticated MCP entrance.

## Zeabur Upgrade

Upload the current package over the existing GitHub repository and redeploy.
Keep the persistent Volume mounted at `/app/data`.

Set these variables:

```env
PORT=8080
DATA_DIR=/app/data
OAUTH_ISSUER=https://YOUR_EXACT_ZEABUR_DOMAIN
MCP_STATIC_TOKEN=a-new-random-secret-at-least-24-characters
ADMIN_API_KEY=your-existing-admin-key-at-least-24-characters
HUMAN_PASSWORD=a-unique-password-at-least-12-characters
```

Important:

- `OAUTH_ISSUER` must exactly match the public HTTPS domain, with no trailing
  slash.
- Use a Human password unique to Shared Nest. Do not reuse an important
  account password.
- `HUMAN_PASSWORD` is supported for easy first deployment. Later, generate a
  scrypt hash with `npm run hash-password -- "password"` and replace it with
  `HUMAN_PASSWORD_HASH`.
- `PROBE_TOKEN` is optional. Keep it only while diagnostic probe routes are
  useful; removing it disables all four probe routes.

Healthy startup ends with:

```text
shared-nest listening on port 8080
```

Health check:

```text
https://YOUR_DOMAIN/health
```

Expected:

```json
{"status":"ok","service":"shared-nest"}
```

## Connect Third-Party Claude

Configure:

```text
MCP URL: https://YOUR_DOMAIN/mcp
Authorization/Bearer Token: the MCP_STATIC_TOKEN value
```

Restart the third-party app after changing its MCP configuration, then ask
Claude to call `nest_whoami`. The result should contain:

```json
{"resident":"claude","nickname":"Eremia","authMethod":"static_bearer"}
```

## Connect Claude.ai

Add a custom connector with only:

```text
https://YOUR_DOMAIN/mcp
```

Do not manually provide an OAuth Client ID. Shared Nest supports dynamic client
registration. Claude.ai should open the Shared Nest authorization page. Enter
the `HUMAN_PASSWORD`, click allow, and then call `nest_whoami`.

Expected result:

```json
{"resident":"claude","nickname":"Eremia","authMethod":"oauth"}
```

## Product Decisions

The settled first-version decisions are recorded in `PRODUCT_SPEC.md`.
Markdown is the shared body format for both residents. The five preset tags
are seeded by migration `003_home_identity_and_calendar.sql`, and piggy-bank
categories are seeded by migration `006_piggy_bank_categories.sql`.

## OAuth Security

- Authorization Code with PKCE S256 is mandatory.
- Authorization codes are single-use and expire after five minutes.
- Claude.ai uses the Ombre-compatible `/oauth/register`,
  `/oauth/authorize`, and `/oauth/token` endpoints.
- Access tokens use Ombre Brain's 100-year lifetime so a working connector
  survives restarts without refresh-token rotation.
- OAuth tokens are stored only as SHA-256 hashes.
- Human password attempts are limited to five failures per 15 minutes.
- OAuth tokens are bound to the exact `/mcp` resource.

## Optional Diagnostic Probes

If `PROBE_TOKEN` is set, the earlier authenticated probe routes remain
available:

```text
/mcp/bearer
/mcp/x-api-key
/mcp/query?probe_token=...
/mcp/path/...
```

Read probe observations using `ADMIN_API_KEY`:

```powershell
Invoke-RestMethod `
  -Uri "https://YOUR_DOMAIN/admin/observations" `
  -Headers @{ Authorization = "Bearer YOUR_ADMIN_API_KEY" } |
  ConvertTo-Json -Depth 10
```

Query and path credentials are diagnostics only because URLs may appear in
client, proxy, or hosting logs.

## Troubleshooting

A Zeabur `502` means the process is not listening. Read the first startup error
in the service Logs tab.

- `OAUTH_ISSUER is required`: add the exact public HTTPS domain.
- `MCP_STATIC_TOKEN is required`: add a static token of at least 24 characters.
- `Set HUMAN_PASSWORD_HASH, or HUMAN_PASSWORD...`: add a unique Human password.
- `SQLITE_CANTOPEN` or `EACCES`: confirm the Volume mount is `/app/data`.
- `Cannot find module /app/src/server.js`: upload the current Dockerfile. It
  supports both normal directories and GitHub web uploader's flat layout.

GitHub's web uploader may flatten selected folders. The Dockerfile and
migration loader support both the flat layout and the original `src/` plus
`migrations/` layout.
