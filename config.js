import path from "node:path";

function required(name, env) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function requiredSecret(name, env) {
  const value = required(name, env);
  if (value.length < 24) throw new Error(`${name} must be at least 24 characters`);
  return value;
}

export function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || "8080", 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be a valid TCP port");
  }

  const dataDir = path.resolve(env.DATA_DIR || path.join(process.cwd(), "data"));
  const oauthIssuer = required("OAUTH_ISSUER", env).replace(/\/+$/, "");
  if (!/^https:\/\//i.test(oauthIssuer) && !/^http:\/\/localhost(?::\d+)?$/i.test(oauthIssuer)) {
    throw new Error("OAUTH_ISSUER must be HTTPS, except for localhost development");
  }
  const humanPasswordHash = env.HUMAN_PASSWORD_HASH?.trim() || null;
  const humanPassword = env.HUMAN_PASSWORD?.trim() || null;
  if (!humanPasswordHash && (!humanPassword || humanPassword.length < 12)) {
    throw new Error("Set HUMAN_PASSWORD_HASH, or HUMAN_PASSWORD with at least 12 characters");
  }
  return {
    port,
    dataDir,
    databasePath: path.join(dataDir, "shared-nest.sqlite"),
    probeToken: env.PROBE_TOKEN?.trim() || null,
    adminApiKey: requiredSecret("ADMIN_API_KEY", env),
    mcpStaticToken: requiredSecret("MCP_STATIC_TOKEN", env),
    humanPasswordHash,
    humanPassword,
    oauthIssuer,
    mcpResource: `${oauthIssuer}/mcp`,
  };
}
