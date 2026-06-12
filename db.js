import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

function findMigrationsDir() {
  const candidates = [
    path.resolve(MODULE_DIR, "..", "migrations"),
    path.resolve(MODULE_DIR, "migrations"),
    MODULE_DIR,
  ];
  const migrationsDir = candidates.find((candidate) =>
    fs.existsSync(candidate)
    && fs.readdirSync(candidate).some((name) => /^\d+_.+\.sql$/.test(name))
  );
  if (!migrationsDir) throw new Error("No numbered SQL migrations were found");
  return migrationsDir;
}

export function openDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const applied = new Set(
    db.prepare("SELECT version FROM schema_migrations").all().map((row) => row.version),
  );
  const migrationsDir = findMigrationsDir();
  const files = fs.readdirSync(migrationsDir).filter((name) => /^\d+_.+\.sql$/.test(name)).sort();
  const record = db.prepare("INSERT INTO schema_migrations (version) VALUES (?)");

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(sql);
      record.run(file);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

export function recordObservation(db, observation) {
  const result = db.prepare(`
    INSERT INTO auth_probe_observations (
      auth_mode, auth_result, http_method, request_path, query_keys,
      credential_source, credential_fingerprint, authorization_scheme,
      user_agent, accept_header, content_type, mcp_protocol_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    observation.authMode,
    observation.authResult,
    observation.httpMethod,
    observation.requestPath,
    JSON.stringify(observation.queryKeys),
    observation.credentialSource,
    observation.credentialFingerprint,
    observation.authorizationScheme,
    observation.userAgent,
    observation.acceptHeader,
    observation.contentType,
    observation.mcpProtocolVersion,
  );
  return Number(result.lastInsertRowid);
}

export function listObservations(db, limit = 100) {
  return db.prepare(`
    SELECT id, observed_at, auth_mode, auth_result, http_method, request_path,
           query_keys, credential_source, credential_fingerprint,
           authorization_scheme, user_agent, accept_header, content_type,
           mcp_protocol_version
    FROM auth_probe_observations
    ORDER BY id DESC
    LIMIT ?
  `).all(Math.min(Math.max(limit, 1), 500));
}
