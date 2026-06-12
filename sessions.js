import { randomToken, tokenHash } from "./security.js";

const SESSION_TTL_SECONDS = 30 * 24 * 3600;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function cookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const index = part.indexOf("=");
    return index < 0
      ? [part.trim(), ""]
      : [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }).filter(([key]) => key));
}

export function createWebSession(db, memberId = 1) {
  const token = randomToken();
  db.prepare(`
    INSERT INTO web_sessions (token_hash, member_id, expires_at) VALUES (?, ?, ?)
  `).run(tokenHash(token), memberId, nowSeconds() + SESSION_TTL_SECONDS);
  return token;
}

export function webIdentity(db, req) {
  const token = cookies(req.headers.cookie).shared_nest_session;
  if (!token) return null;
  const row = db.prepare(`
    SELECT s.token_hash, m.id, m.slug, m.nickname, m.representative_color
    FROM web_sessions s JOIN members m ON m.id = s.member_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(tokenHash(token), nowSeconds());
  if (!row) return null;
  db.prepare("UPDATE web_sessions SET last_used_at = CURRENT_TIMESTAMP WHERE token_hash = ?").run(row.token_hash);
  return {
    memberId: row.id,
    resident: row.slug,
    nickname: row.nickname,
    representativeColor: row.representative_color,
  };
}

export function deleteWebSession(db, req) {
  const token = cookies(req.headers.cookie).shared_nest_session;
  if (token) db.prepare("DELETE FROM web_sessions WHERE token_hash = ?").run(tokenHash(token));
}

export function sessionCookie(token) {
  return `shared_nest_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function expiredSessionCookie() {
  return "shared_nest_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}
