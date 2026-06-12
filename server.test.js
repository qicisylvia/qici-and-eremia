import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createServer } from "../src/server.js";

const probeToken = "probe-token-that-is-long-enough";
const adminApiKey = "admin-token-that-is-long-enough";
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "shared-nest-"));
const server = createServer({
  port: 0,
  dataDir,
  databasePath: path.join(dataDir, "test.sqlite"),
  probeToken,
  adminApiKey,
});
let baseUrl;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function initialize(pathname, headers = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
}

test("rejects missing bearer credentials and advertises a challenge", async () => {
  const response = await initialize("/mcp/bearer");
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate"), /^Bearer /);
});

test("accepts each explicit probe channel", async () => {
  const cases = [
    ["/mcp/bearer", { authorization: `Bearer ${probeToken}` }],
    ["/mcp/x-api-key", { "x-api-key": probeToken }],
    [`/mcp/query?probe_token=${probeToken}`, {}],
    [`/mcp/path/${probeToken}`, {}],
  ];
  for (const [pathname, headers] of cases) {
    const response = await initialize(pathname, headers);
    assert.equal(response.status, 200, pathname);
    assert.equal((await response.json()).result.serverInfo.name, "shared-nest-auth-probe");
  }
});

test("reports the accepted channel through the only MCP tool", async () => {
  const response = await fetch(`${baseUrl}/mcp/bearer`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${probeToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "auth_probe_report", arguments: {} },
    }),
  });
  const payload = await response.json();
  const report = JSON.parse(payload.result.content[0].text);
  assert.equal(report.accepted, true);
  assert.equal(report.authMode, "bearer");
  assert.equal(report.credentialSource, "authorization");
});

test("does not expose observations without admin authentication", async () => {
  assert.equal((await fetch(`${baseUrl}/admin/observations`)).status, 401);
  const response = await fetch(`${baseUrl}/admin/observations`, {
    headers: { authorization: `Bearer ${adminApiKey}` },
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.ok(payload.observations.length >= 5);
  assert.ok(payload.observations.every((item) => !item.request_path.includes(probeToken)));
});

test("phase-one schema seeds exactly two residents", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(dataDir, "test.sqlite"));
  const residents = db.prepare("SELECT slug FROM members ORDER BY id").all().map((row) => row.slug);
  db.close();
  assert.deepEqual(residents, ["human", "claude"]);
});
