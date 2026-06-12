# Shared Nest

Phase-one foundation for a private shared home used by exactly two residents:
Human and Claude.

This release intentionally contains only:

- an authenticated remote MCP auth probe;
- a protected observation report;
- the phase-one SQLite schema and architecture decisions.

It does **not** expose diary, board, comment, tag, calendar, or piggy-bank
business operations yet.

## Why This Probe Is Different

The reference Notion MCP accepts several credential locations through one
fallback extractor. That cannot prove which behavior the client supports.
Shared Nest gives every candidate mechanism a separate URL and records only
redacted transport facts.

The probe never has an unauthenticated MCP mode. `/health` is public and
contains no private data. `/admin/observations` always requires `ADMIN_API_KEY`.

## Local Configuration

Requires Node.js 22.13 or newer.

```env
PORT=8080
DATA_DIR=./data
PROBE_TOKEN=replace-with-a-long-random-secret
ADMIN_API_KEY=replace-with-a-different-long-random-secret
```

Run:

```bash
npm test
npm start
```

## Probe Endpoints

Configure and test these as four separate remote MCP connectors. Use the same
`PROBE_TOKEN` value for each.

| Test | MCP URL | Client configuration |
| --- | --- | --- |
| Bearer | `https://DOMAIN/mcp/bearer` | Set authorization token |
| Custom header | `https://DOMAIN/mcp/x-api-key` | Set `X-API-Key` |
| Query | `https://DOMAIN/mcp/query?probe_token=TOKEN` | URL only |
| Path | `https://DOMAIN/mcp/path/TOKEN` | URL only |

If a connector succeeds, call the `auth_probe_report` tool. It returns the
accepted channel and observation ID.

Read the complete redacted report:

```bash
curl https://DOMAIN/admin/observations \
  -H "Authorization: Bearer ADMIN_API_KEY"
```

Interpretation:

- no observation: the client never reached that URL;
- rejected observation: it reached the URL but omitted or changed the token;
- accepted `GET` followed by accepted `POST`: it preserves auth across both;
- accepted `POST`: that mechanism is viable for Streamable HTTP MCP.

## Zeabur Deployment

1. Put this `shared-nest` folder in a private GitHub repository.
2. In Zeabur, create a service from the repository. The included `Dockerfile`
   pins Node 22 and starts the probe.
3. Add a persistent Volume mounted at `/app/data`.
4. Set `PROBE_TOKEN` and `ADMIN_API_KEY` to two different random secrets of at
   least 24 characters. Keep `DATA_DIR=/app/data` and `PORT=8080`.
5. Expose port `8080` and generate an HTTPS domain.
6. Confirm `https://DOMAIN/health` returns `{"status":"ok",...}`.
7. Run the four connector tests above, then inspect `/admin/observations`.

After the client behavior is known, the production MCP route should accept
only the strongest proven mechanism and map it directly to Claude.

## Zeabur 502 Troubleshooting

A `502` comes from Zeabur's gateway and means the application is not listening.
Open the service's **Logs** tab and inspect the first startup error.

Common causes:

- `PROBE_TOKEN is required` or `ADMIN_API_KEY is required`: add both variables.
- `... must be at least 24 characters`: replace the short value and redeploy.
- `EACCES`, `SQLITE_CANTOPEN`, or `unable to open database file`: confirm the
  Volume is mounted at exactly `/app/data` and deploy the current Dockerfile.
- `No such built-in module: node:sqlite`: Zeabur did not use the Dockerfile and
  selected an old Node runtime. Set the repository root to this folder or force
  Dockerfile deployment.
- The logs say the server is listening but the domain still returns `502`:
  expose service port `8080` and leave `PORT=8080`.

Healthy startup logs end with:

```text
shared-nest auth probe listening on port 8080
```

GitHub's web uploader may flatten selected folders, placing `server.js` and
`001_phase_one_schema.sql` directly at the repository root. The current
Dockerfile and migration loader support both that flat layout and the original
`src/` plus `migrations/` layout.
