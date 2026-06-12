import { createHash } from "node:crypto";
import { randomToken, secureEqual, tokenHash } from "./security.js";
import { verifyPassword } from "./password.js";

const CODE_TTL_SECONDS = 300;
const ACCESS_TTL_SECONDS = 3600;
const REFRESH_TTL_SECONDS = 30 * 24 * 3600;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function validRedirect(uri) {
  try {
    const url = new URL(uri);
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  } catch {
    return false;
  }
}

function parseRedirects(row) {
  return JSON.parse(row.redirect_uris_json);
}

export function oauthMetadata(config) {
  return {
    issuer: config.oauthIssuer,
    authorization_endpoint: `${config.oauthIssuer}/authorize`,
    token_endpoint: `${config.oauthIssuer}/token`,
    registration_endpoint: `${config.oauthIssuer}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
  };
}

export function resourceMetadata(config) {
  return {
    resource: config.mcpResource,
    authorization_servers: [config.oauthIssuer],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp"],
  };
}

export function registerClient(db, body) {
  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || !redirectUris.every(validRedirect)) {
    throw new Error("redirect_uris must contain valid HTTPS or localhost URLs");
  }
  const clientId = randomToken(24);
  const clientName = String(body.client_name || "Claude connector").slice(0, 120);
  db.prepare(`
    INSERT INTO oauth_clients (client_id, client_name, redirect_uris_json)
    VALUES (?, ?, ?)
  `).run(clientId, clientName, JSON.stringify([...new Set(redirectUris)]));
  return {
    client_id: clientId,
    client_name: clientName,
    redirect_uris: [...new Set(redirectUris)],
    token_endpoint_auth_method: "none",
    client_id_issued_at: nowSeconds(),
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}

export function validateAuthorizationRequest(db, config, params) {
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const state = params.get("state");
  const challenge = params.get("code_challenge");
  const challengeMethod = params.get("code_challenge_method");
  const resource = params.get("resource") || config.mcpResource;
  const client = db.prepare("SELECT * FROM oauth_clients WHERE client_id = ?").get(clientId);
  if (!client) throw new Error("Unknown OAuth client");
  if (!parseRedirects(client).includes(redirectUri)) throw new Error("Unregistered redirect_uri");
  if (params.get("response_type") !== "code") throw new Error("response_type must be code");
  if (!state) throw new Error("state is required");
  if (!challenge || challengeMethod !== "S256") throw new Error("PKCE S256 is required");
  if (!secureEqual(resource, config.mcpResource)) throw new Error("Invalid resource");
  return { clientId, clientName: client.client_name, redirectUri, state, challenge, resource };
}

export function approveAuthorization(db, config, params, password) {
  const request = validateAuthorizationRequest(db, config, params);
  const passwordAccepted = config.humanPasswordHash
    ? verifyPassword(password, config.humanPasswordHash)
    : secureEqual(password, config.humanPassword);
  if (!passwordAccepted) throw new Error("Incorrect Human password");
  const code = randomToken();
  db.prepare(`
    INSERT INTO oauth_authorization_codes
      (code_hash, client_id, redirect_uri, code_challenge, resource, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(tokenHash(code), request.clientId, request.redirectUri, request.challenge, request.resource, nowSeconds() + CODE_TTL_SECONDS);
  const redirect = new URL(request.redirectUri);
  redirect.searchParams.set("code", code);
  redirect.searchParams.set("state", request.state);
  return redirect.toString();
}

function issueTokenPair(db, clientId, resource) {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const now = nowSeconds();
  const insert = db.prepare(`
    INSERT INTO oauth_tokens (token_hash, token_type, client_id, member_id, resource, expires_at)
    VALUES (?, ?, ?, 2, ?, ?)
  `);
  insert.run(tokenHash(accessToken), "access", clientId, resource, now + ACCESS_TTL_SECONDS);
  insert.run(tokenHash(refreshToken), "refresh", clientId, resource, now + REFRESH_TTL_SECONDS);
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: "mcp",
  };
}

export function exchangeAuthorizationCode(db, config, body) {
  const row = db.prepare(`
    SELECT * FROM oauth_authorization_codes WHERE code_hash = ?
  `).get(tokenHash(body.code));
  if (!row || row.used_at || row.expires_at <= nowSeconds()) throw new Error("Invalid or expired authorization code");
  if (!secureEqual(row.client_id, body.client_id) || !secureEqual(row.redirect_uri, body.redirect_uri)) {
    throw new Error("Authorization code binding mismatch");
  }
  const verifierHash = createHash("sha256").update(String(body.code_verifier || "")).digest("base64url");
  if (!secureEqual(verifierHash, row.code_challenge)) throw new Error("PKCE verification failed");
  if (body.resource && !secureEqual(body.resource, row.resource)) throw new Error("Resource mismatch");
  db.prepare("UPDATE oauth_authorization_codes SET used_at = CURRENT_TIMESTAMP WHERE code_hash = ?").run(tokenHash(body.code));
  return issueTokenPair(db, row.client_id, row.resource);
}

export function refreshAccessToken(db, config, body) {
  const hash = tokenHash(body.refresh_token);
  const row = db.prepare(`
    SELECT * FROM oauth_tokens
    WHERE token_hash = ? AND token_type = 'refresh' AND revoked_at IS NULL
  `).get(hash);
  if (!row || row.expires_at <= nowSeconds() || !secureEqual(row.client_id, body.client_id)) {
    throw new Error("Invalid refresh token");
  }
  if (body.resource && !secureEqual(body.resource, row.resource)) throw new Error("Resource mismatch");
  db.prepare("UPDATE oauth_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?").run(hash);
  return issueTokenPair(db, row.client_id, row.resource);
}

export function validateOAuthAccessToken(db, config, token) {
  const row = db.prepare(`
    SELECT member_id, resource FROM oauth_tokens
    WHERE token_hash = ? AND token_type = 'access' AND revoked_at IS NULL AND expires_at > ?
  `).get(tokenHash(token), nowSeconds());
  return row && secureEqual(row.resource, config.mcpResource) ? row : null;
}
