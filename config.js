import path from "node:path";

function required(name, env) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  if (value.length < 24) throw new Error(`${name} must be at least 24 characters`);
  return value;
}

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || "8080", 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be a valid TCP port");
  }

  const dataDir = path.resolve(env.DATA_DIR || path.join(process.cwd(), "data"));
  return {
    port,
    dataDir,
    databasePath: path.join(dataDir, "shared-nest.sqlite"),
    probeToken: required("PROBE_TOKEN", env),
    adminApiKey: required("ADMIN_API_KEY", env),
  };
}
