import { bearerToken, fingerprint, secureEqual } from "./security.js";
import { recordObservation } from "./db.js";

const PATH_TOKEN_PATTERN = /^\/mcp\/path\/([^/]+)$/;

export function identifyMode(pathname) {
  if (pathname === "/mcp/bearer") return "bearer";
  if (pathname === "/mcp/x-api-key") return "x-api-key";
  if (pathname === "/mcp/query") return "query";
  if (PATH_TOKEN_PATTERN.test(pathname)) return "path";
  return null;
}

function credentialFor(mode, req, url) {
  if (mode === "bearer") return ["authorization", bearerToken(req.headers)];
  if (mode === "x-api-key") return ["x-api-key", req.headers["x-api-key"] || null];
  if (mode === "query") return ["query:probe_token", url.searchParams.get("probe_token")];
  if (mode === "path") return ["path", decodeURIComponent(url.pathname.match(PATH_TOKEN_PATTERN)[1])];
  return [null, null];
}

function redactedPath(mode) {
  return mode === "path" ? "/mcp/path/[redacted]" : `/mcp/${mode}`;
}

export function authenticateAndObserve({ db, req, url, probeToken }) {
  const authMode = identifyMode(url.pathname);
  if (!authMode) return null;

  const [credentialSource, credential] = credentialFor(authMode, req, url);
  const authResult = secureEqual(credential, probeToken) ? "accepted" : "rejected";
  const authorization = req.headers.authorization || "";
  const authorizationScheme = authorization.match(/^(\S+)/)?.[1] || null;
  const observation = {
    authMode,
    authResult,
    httpMethod: req.method,
    requestPath: redactedPath(authMode),
    queryKeys: [...url.searchParams.keys()].sort(),
    credentialSource,
    credentialFingerprint: fingerprint(credential),
    authorizationScheme,
    userAgent: req.headers["user-agent"] || null,
    acceptHeader: req.headers.accept || null,
    contentType: req.headers["content-type"] || null,
    mcpProtocolVersion: req.headers["mcp-protocol-version"] || null,
  };
  observation.id = recordObservation(db, observation);
  return observation;
}
