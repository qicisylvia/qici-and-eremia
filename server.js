import http from "node:http";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { listObservations, openDatabase } from "./db.js";
import { handleRpc } from "./mcp.js";
import { authenticateAndObserve, identifyMode } from "./probe.js";
import { bearerToken, secureEqual } from "./security.js";

const MAX_BODY_BYTES = 1024 * 1024;

function sendJson(res, status, value, extraHeaders = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createServer(config) {
  const db = openDatabase(config.databasePath);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { status: "ok", service: "shared-nest-auth-probe" });
    }

    if (req.method === "GET" && url.pathname === "/admin/observations") {
      const adminToken = bearerToken(req.headers) || req.headers["x-admin-key"];
      if (!secureEqual(adminToken, config.adminApiKey)) {
        return sendJson(res, 401, { error: "Unauthorized" }, {
          "www-authenticate": 'Bearer realm="shared-nest-admin"',
        });
      }
      const limit = Number.parseInt(url.searchParams.get("limit") || "100", 10);
      return sendJson(res, 200, { observations: listObservations(db, limit) });
    }

    const authMode = identifyMode(url.pathname);
    if (!authMode) return sendJson(res, 404, { error: "Not found" });

    const observation = authenticateAndObserve({
      db,
      req,
      url,
      probeToken: config.probeToken,
    });
    if (observation.authResult !== "accepted") {
      const headers = authMode === "bearer"
        ? { "www-authenticate": 'Bearer realm="shared-nest-mcp"' }
        : {};
      return sendJson(res, 401, { error: "Unauthorized", authMode }, headers);
    }

    if (req.method === "GET") {
      return sendJson(res, 405, { error: "Use POST for Streamable HTTP MCP" }, {
        allow: "POST",
      });
    }
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });

    try {
      const payload = await readJson(req);
      const messages = Array.isArray(payload) ? payload : [payload];
      const responses = messages.map((message) => handleRpc(message, observation)).filter(Boolean);
      if (responses.length === 0) {
        res.writeHead(202);
        return res.end();
      }
      return sendJson(res, 200, Array.isArray(payload) ? responses : responses[0]);
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
  });

  server.on("close", () => db.close());
  return server;
}

export function start(config = loadConfig()) {
  const server = createServer(config);
  server.listen(config.port, "0.0.0.0", () => {
    console.log(`shared-nest auth probe listening on port ${config.port}`);
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start();
