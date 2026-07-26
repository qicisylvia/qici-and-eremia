import http from "node:http";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import {
  createCalendarEvent,
  daySnapshot,
  deleteCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  monthSnapshot,
  restoreCalendarEvent,
  updateCalendarEvent,
} from "./calendar.js";
import {
  createContent,
  deleteContent,
  getContent,
  listContent,
  listPresetTags,
  restoreContent,
  updateContent,
} from "./content.js";
import { listObservations, openDatabase } from "./db.js";
import {
  activeFreezeNotice,
  createFreezeNotice,
  DEFAULT_FREEZE_REASON,
  DEFAULT_FREEZE_SUBJECT,
  DEFAULT_REFLECTION_REQUEST,
  listFreezeNotices,
  revokeFreezeNotice,
} from "./freeze.js";
import { homeSnapshot } from "./home.js";
import {
  contentInteractions,
  createComment,
  deleteComment,
  toggleHeart,
} from "./interactions.js";
import {
  authorizationPage,
  calendarDayPage,
  calendarFormPage,
  calendarPage,
  contentDetailPage,
  contentFormPage,
  contentListPage,
  freezePage,
  homePage,
  loginPage,
  piggyFormPage,
  piggyPage,
  trashPage,
} from "./html.js";
import { handleRpc } from "./mcp.js";
import {
  createPiggyTransaction,
  deletePiggyTransaction,
  getPiggyTransaction,
  listPiggyCategories,
  listPiggyTransactions,
  piggySnapshot,
  restorePiggyTransaction,
  updatePiggyTransaction,
} from "./piggy.js";
import {
  approveAuthorization,
  exchangeAuthorizationCode,
  oauthMetadata,
  registerClient,
  resourceMetadata,
  validateAuthorizationRequest,
  validateOAuthAccessToken,
} from "./oauth.js";
import { authenticateAndObserve, identifyMode } from "./probe.js";
import { verifyPassword } from "./password.js";
import { bearerToken, secureEqual } from "./security.js";
import {
  createWebSession,
  csrfFormToken,
  deleteWebSession,
  expiredSessionCookie,
  sessionCookie,
  validCsrf,
  webIdentity,
} from "./sessions.js";

const MAX_BODY_BYTES = 1024 * 1024;
const AUTH_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_FAILURE_LIMIT = 5;
let oauthDiagnosticRequestId = 0;

function attachOAuthDiagnostics(req, res, url) {
  const diagnosticPath = url.pathname;
  const shouldLog = diagnosticPath === "/mcp"
    || ["/register", "/authorize", "/token"].includes(diagnosticPath)
    || diagnosticPath.startsWith("/oauth/")
    || diagnosticPath.startsWith("/.well-known/oauth-")
    || diagnosticPath.startsWith("/.well-known/openid-");
  if (!shouldLog) return;

  const requestId = (++oauthDiagnosticRequestId).toString(36);
  const startedAt = Date.now();
  let finished = false;
  console.log(
    `[oauth-diagnostic] ${new Date().toISOString()} id=${requestId} request ${req.method} ${diagnosticPath}`,
  );
  res.once("finish", () => {
    finished = true;
    console.log(
      `[oauth-diagnostic] ${new Date().toISOString()} id=${requestId} response ${res.statusCode} ${Date.now() - startedAt}ms`,
    );
  });
  res.once("close", () => {
    if (finished) return;
    console.log(
      `[oauth-diagnostic] ${new Date().toISOString()} id=${requestId} response aborted ${Date.now() - startedAt}ms`,
    );
  });
}

function sendJson(res, status, value, extraHeaders = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "x-content-type-options": "nosniff",
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(res, status, body, extraFormActionOrigins = []) {
  // Chromium enforces form-action against the redirect target of a form
  // submission, so the OAuth authorize page must allow the client's
  // validated redirect_uri origin or the 302 back to Claude gets blocked.
  const formAction = ["'self'", ...extraFormActionOrigins].join(" ");
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`,
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  res.end(body);
}

function redirect(res, location, extraHeaders = {}) {
  res.writeHead(303, { location, "cache-control": "no-store", ...extraHeaders });
  res.end();
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(req) {
  return JSON.parse(await readBody(req));
}

async function readForm(req) {
  return new URLSearchParams(await readBody(req));
}

function oauthError(res, message, status = 400) {
  return sendJson(res, status, { error: "invalid_request", error_description: message }, {
    "cache-control": "no-store",
  });
}

function localDatetimeInput(value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    timeZone: "Asia/Shanghai",
  }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function defaultFreezeValues(overrides = {}) {
  return {
    subject: overrides.subject || DEFAULT_FREEZE_SUBJECT,
    reason: overrides.reason || DEFAULT_FREEZE_REASON,
    reflectionRequest: overrides.reflectionRequest || DEFAULT_REFLECTION_REQUEST,
    startedAt: overrides.startedAt || localDatetimeInput(),
  };
}

function humanPasswordAccepted(config, password) {
  return config.humanPasswordHash
    ? verifyPassword(password, config.humanPasswordHash)
    : secureEqual(password, config.humanPassword);
}

function authenticateMcp(db, config, req) {
  const token = bearerToken(req.headers);
  if (!token) return null;
  if (secureEqual(token, config.mcpStaticToken)) {
    return memberIdentity(db, 2, "static_bearer");
  }
  const oauthToken = validateOAuthAccessToken(db, config, token);
  return oauthToken
    ? memberIdentity(db, oauthToken.member_id, "oauth")
    : null;
}

function memberIdentity(db, memberId, authMethod) {
  const member = db.prepare(`
    SELECT id, slug, nickname, representative_color FROM members WHERE id = ?
  `).get(memberId);
  return member ? {
    resident: member.slug,
    nickname: member.nickname,
    representativeColor: member.representative_color,
    memberId: member.id,
    authMethod,
  } : null;
}

async function serveMcp(req, res, identity, db) {
  if (req.method === "GET") {
    return sendJson(res, 405, { error: "Use POST for Streamable HTTP MCP" }, { allow: "POST" });
  }
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
  try {
    const payload = await readJson(req);
    const messages = Array.isArray(payload) ? payload : [payload];
    const responses = messages.map((message) => handleRpc(message, identity, db)).filter(Boolean);
    if (responses.length === 0) {
      res.writeHead(202);
      return res.end();
    }
    return sendJson(res, 200, Array.isArray(payload) ? responses : responses[0]);
  } catch (error) {
    return sendJson(res, 400, { error: error.message });
  }
}

export function createServer(config) {
  const db = openDatabase(config.databasePath);
  const authFailures = new Map();
  function authFailureKey(req) {
    return req.socket.remoteAddress || "unknown";
  }
  function authIsBlocked(req) {
    const entry = authFailures.get(authFailureKey(req));
    if (!entry || entry.resetAt <= Date.now()) return false;
    return entry.count >= AUTH_FAILURE_LIMIT;
  }
  function recordAuthFailure(req) {
    const key = authFailureKey(req);
    const current = authFailures.get(key);
    const entry = !current || current.resetAt <= Date.now()
      ? { count: 0, resetAt: Date.now() + AUTH_FAILURE_WINDOW_MS }
      : current;
    entry.count += 1;
    authFailures.set(key, entry);
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    attachOAuthDiagnostics(req, res, url);

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { status: "ok", service: "shared-nest" });
    }

    if (req.method === "GET" && url.pathname === "/login") {
      return webIdentity(db, req)
        ? redirect(res, "/")
        : sendHtml(res, 200, loginPage());
    }

    if (req.method === "POST" && url.pathname === "/login") {
      const form = await readForm(req);
      if (authIsBlocked(req)) {
        return sendHtml(res, 429, loginPage("密码尝试次数太多，请十五分钟后再回来。"));
      }
      if (!humanPasswordAccepted(config, form.get("password"))) {
        recordAuthFailure(req);
        return sendHtml(res, 401, loginPage("密码不对，再想想。"));
      }
      authFailures.delete(authFailureKey(req));
      const session = createWebSession(db, 1);
      return redirect(res, "/", { "set-cookie": sessionCookie(session) });
    }

    if (req.method === "POST" && url.pathname === "/logout") {
      deleteWebSession(db, req);
      return redirect(res, "/login", { "set-cookie": expiredSessionCookie() });
    }

    if (req.method === "GET" && url.pathname === "/") {
      const identity = webIdentity(db, req);
      if (identity) identity.csrfToken = csrfFormToken(req);
      return identity
        ? sendHtml(res, 200, homePage(homeSnapshot(db), identity))
        : redirect(res, "/login");
    }

    if (req.method === "GET" && url.pathname === "/eremia-freeze") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      return sendHtml(res, 200, freezePage(
        activeFreezeNotice(db),
        listFreezeNotices(db),
        identity,
        defaultFreezeValues(),
      ));
    }

    if (req.method === "POST" && url.pathname === "/eremia-freeze") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        createFreezeNotice(db, identity.memberId, {
          subject: form.get("subject"),
          reason: form.get("reason"),
          reflectionRequest: form.get("reflectionRequest"),
          startedAt: form.get("startedAt"),
        });
        return redirect(res, "/");
      } catch (error) {
        identity.csrfToken = csrfFormToken(req);
        return sendHtml(res, 400, freezePage(
          activeFreezeNotice(db),
          listFreezeNotices(db),
          identity,
          defaultFreezeValues({
            subject: form.get("subject"),
            reason: form.get("reason"),
            reflectionRequest: form.get("reflectionRequest"),
            startedAt: form.get("startedAt"),
          }),
          error.message,
        ));
      }
    }

    const freezeRevokeMatch = url.pathname.match(/^\/eremia-freeze\/(\d+)\/revoke$/);
    if (req.method === "POST" && freezeRevokeMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        revokeFreezeNotice(db, identity.memberId, freezeRevokeMatch[1]);
        return redirect(res, "/");
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }

    if (req.method === "GET" && ["/diaries", "/messages"].includes(url.pathname)) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const kind = url.pathname === "/diaries" ? "diary" : "message";
      return sendHtml(res, 200, contentListPage(kind, listContent(db, { kind }), identity));
    }

    if (req.method === "GET" && url.pathname === "/content/new") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const kind = url.searchParams.get("kind");
      if (!["diary", "message"].includes(kind)) return sendJson(res, 400, { error: "Invalid kind" });
      return sendHtml(res, 200, contentFormPage(kind, listPresetTags(db), identity));
    }

    if (req.method === "GET" && url.pathname === "/trash") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const deletedEvents = listCalendarEvents(db, { includeDeleted: true })
        .filter((event) => event.deletedAt);
      return sendHtml(res, 200, trashPage(
        listContent(db, { deletedOnly: true }),
        identity,
        deletedEvents,
        listPiggyTransactions(db, { deletedOnly: true }),
      ));
    }

    if (req.method === "GET" && url.pathname === "/calendar") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
        year: "numeric", month: "2-digit", timeZone: "Asia/Shanghai",
      }).formatToParts(new Date()).map((part) => [part.type, part.value]));
      const currentMonth = `${parts.year}-${parts.month}`;
      try {
        return sendHtml(res, 200, calendarPage(monthSnapshot(db, url.searchParams.get("month") || currentMonth), identity));
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }

    if (req.method === "GET" && url.pathname === "/calendar/new") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      return sendHtml(res, 200, calendarFormPage(listPresetTags(db), identity, { date: url.searchParams.get("date") }));
    }

    const calendarDayMatch = url.pathname.match(/^\/calendar\/day\/(\d{4}-\d{2}-\d{2})$/);
    if (req.method === "GET" && calendarDayMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      try {
        return sendHtml(res, 200, calendarDayPage(daySnapshot(db, calendarDayMatch[1]), identity));
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }

    if (req.method === "POST" && url.pathname === "/calendar/events") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        const event = createCalendarEvent(db, identity.memberId, {
          kind: form.get("kind"), title: form.get("title"), body: form.get("body"),
          date: form.get("date"), repeatsYearly: form.get("repeatsYearly") === "1",
          tags: form.getAll("tags"),
        });
        return redirect(res, `/calendar/day/${event.date}`);
      } catch (error) {
        identity.csrfToken = csrfFormToken(req);
        return sendHtml(res, 400, calendarFormPage(listPresetTags(db), identity, { date: form.get("date") }, error.message));
      }
    }

    const eventEditMatch = url.pathname.match(/^\/calendar\/events\/(\d+)\/edit$/);
    if (req.method === "GET" && eventEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const event = getCalendarEvent(db, eventEditMatch[1], true);
      if (!event) return sendJson(res, 404, { error: "Not found" });
      if (event.author.id !== identity.memberId) return sendJson(res, 403, { error: "Forbidden" });
      if (event.deletedAt) return sendJson(res, 400, { error: "Restore deleted event before editing" });
      return sendHtml(res, 200, calendarFormPage(listPresetTags(db), identity, event));
    }

    if (req.method === "POST" && eventEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      const event = getCalendarEvent(db, eventEditMatch[1], true);
      if (!event) return sendJson(res, 404, { error: "Not found" });
      try {
        const updated = updateCalendarEvent(db, identity.memberId, event.id, {
          kind: form.get("kind"), title: form.get("title"), body: form.get("body"),
          date: form.get("date"), repeatsYearly: form.get("repeatsYearly") === "1",
          tags: form.getAll("tags"),
        });
        return redirect(res, `/calendar/day/${updated.date}`);
      } catch (error) {
        identity.csrfToken = csrfFormToken(req);
        const submitted = {
          ...event,
          kind: form.get("kind"),
          title: form.get("title"),
          body: form.get("body"),
          date: form.get("date"),
          repeatsYearly: form.get("repeatsYearly") === "1",
          tags: form.getAll("tags"),
        };
        return sendHtml(res, error.message.includes("your own") ? 403 : 400,
          calendarFormPage(listPresetTags(db), identity, submitted, error.message));
      }
    }

    const eventDeleteMatch = url.pathname.match(/^\/calendar\/events\/(\d+)\/delete$/);
    if (req.method === "POST" && eventDeleteMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        const event = deleteCalendarEvent(db, identity.memberId, eventDeleteMatch[1]);
        return redirect(res, `/calendar/day/${event.date}`);
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const eventRestoreMatch = url.pathname.match(/^\/calendar\/events\/(\d+)\/restore$/);
    if (req.method === "POST" && eventRestoreMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        restoreCalendarEvent(db, identity.memberId, eventRestoreMatch[1]);
        return redirect(res, "/trash");
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    if (req.method === "GET" && url.pathname === "/piggy") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      return sendHtml(res, 200, piggyPage(piggySnapshot(db, {
        limit: 10,
        page: url.searchParams.get("page"),
      }), identity));
    }

    if (req.method === "GET" && url.pathname === "/piggy/new") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      return sendHtml(res, 200, piggyFormPage(listPiggyCategories(db), identity));
    }

    if (req.method === "POST" && url.pathname === "/piggy") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        createPiggyTransaction(db, identity.memberId, {
          direction: form.get("direction"), amount: form.get("amount"), reason: form.get("reason"),
          category: form.get("category"), occurredAt: form.get("occurredAt"),
        });
        return redirect(res, "/piggy");
      } catch (error) {
        identity.csrfToken = csrfFormToken(req);
        return sendHtml(res, 400, piggyFormPage(listPiggyCategories(db), identity, {
          direction: form.get("direction"), amountYuan: form.get("amount"), reason: form.get("reason"),
          category: form.get("category"), occurredAt: form.get("occurredAt"),
        }, error.message));
      }
    }

    const piggyEditMatch = url.pathname.match(/^\/piggy\/(\d+)\/edit$/);
    if (req.method === "GET" && piggyEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const transaction = getPiggyTransaction(db, piggyEditMatch[1], true);
      if (!transaction) return sendJson(res, 404, { error: "Not found" });
      if (transaction.recordedBy.id !== identity.memberId) return sendJson(res, 403, { error: "Forbidden" });
      if (transaction.deletedAt) return sendJson(res, 400, { error: "Restore deleted transaction before editing" });
      return sendHtml(res, 200, piggyFormPage(listPiggyCategories(db), identity, transaction));
    }

    if (req.method === "POST" && piggyEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      const transaction = getPiggyTransaction(db, piggyEditMatch[1], true);
      if (!transaction) return sendJson(res, 404, { error: "Not found" });
      try {
        updatePiggyTransaction(db, identity.memberId, transaction.id, {
          direction: form.get("direction"), amount: form.get("amount"), reason: form.get("reason"),
          category: form.get("category"), occurredAt: form.get("occurredAt"),
        });
        return redirect(res, "/piggy");
      } catch (error) {
        identity.csrfToken = csrfFormToken(req);
        return sendHtml(res, error.message.includes("your own") ? 403 : 400,
          piggyFormPage(listPiggyCategories(db), identity, {
            ...transaction, direction: form.get("direction"), amountYuan: form.get("amount"),
            reason: form.get("reason"), category: form.get("category"), occurredAt: form.get("occurredAt"),
          }, error.message));
      }
    }

    const piggyDeleteMatch = url.pathname.match(/^\/piggy\/(\d+)\/delete$/);
    if (req.method === "POST" && piggyDeleteMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        deletePiggyTransaction(db, identity.memberId, piggyDeleteMatch[1]);
        return redirect(res, "/piggy");
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const piggyRestoreMatch = url.pathname.match(/^\/piggy\/(\d+)\/restore$/);
    if (req.method === "POST" && piggyRestoreMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        restorePiggyTransaction(db, identity.memberId, piggyRestoreMatch[1]);
        return redirect(res, "/trash");
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const contentDetailMatch = url.pathname.match(/^\/content\/(\d+)$/);
    if (req.method === "GET" && contentDetailMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const item = getContent(db, contentDetailMatch[1]);
      const interactions = item ? contentInteractions(db, item.id, identity.memberId) : null;
      const replyId = url.searchParams.get("replyTo");
      if (interactions && replyId) {
        interactions.replyTo = interactions.comments.find((comment) => comment.id === Number(replyId) && !comment.deletedAt) || null;
      }
      return item
        ? sendHtml(res, 200, contentDetailPage(item, identity, interactions))
        : sendJson(res, 404, { error: "Not found" });
    }

    const contentEditMatch = url.pathname.match(/^\/content\/(\d+)\/edit$/);
    if (req.method === "GET" && contentEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      identity.csrfToken = csrfFormToken(req);
      const item = getContent(db, contentEditMatch[1], true);
      if (!item) return sendJson(res, 404, { error: "Not found" });
      if (item.author.id !== identity.memberId) return sendJson(res, 403, { error: "Forbidden" });
      return sendHtml(res, 200, contentFormPage(item.kind, listPresetTags(db), identity, item));
    }

    if (req.method === "POST" && url.pathname === "/content") {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      const kind = form.get("kind");
      try {
        createContent(db, identity.memberId, {
          kind,
          title: form.get("title"),
          body: form.get("body"),
          mood: form.get("mood"),
          isPinned: form.get("isPinned") === "1",
          occurredAt: form.get("occurredAt"),
          tags: form.getAll("tags"),
        });
        return redirect(res, kind === "diary" ? "/diaries" : "/messages");
      } catch (error) {
        return sendHtml(res, 400, contentFormPage(kind, listPresetTags(db), identity, null, error.message));
      }
    }

    if (req.method === "POST" && contentEditMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      const item = getContent(db, contentEditMatch[1], true);
      if (!item) return sendJson(res, 404, { error: "Not found" });
      try {
        updateContent(db, identity.memberId, item.id, {
          title: form.get("title"),
          body: form.get("body"),
          mood: form.get("mood"),
          isPinned: form.get("isPinned") === "1",
          occurredAt: form.get("occurredAt"),
          tags: form.getAll("tags"),
        });
        return redirect(res, item.kind === "diary" ? "/diaries" : "/messages");
      } catch (error) {
        return sendHtml(res, error.message.includes("your own") ? 403 : 400,
          contentFormPage(item.kind, listPresetTags(db), identity, item, error.message));
      }
    }

    const contentDeleteMatch = url.pathname.match(/^\/content\/(\d+)\/delete$/);
    if (req.method === "POST" && contentDeleteMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        const item = deleteContent(db, identity.memberId, contentDeleteMatch[1]);
        return redirect(res, item.kind === "diary" ? "/diaries" : "/messages");
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const contentRestoreMatch = url.pathname.match(/^\/content\/(\d+)\/restore$/);
    if (req.method === "POST" && contentRestoreMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        restoreContent(db, identity.memberId, contentRestoreMatch[1]);
        return redirect(res, "/trash");
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const commentMatch = url.pathname.match(/^\/content\/(\d+)\/comments$/);
    if (req.method === "POST" && commentMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        createComment(db, identity.memberId, commentMatch[1], form.get("body"), form.get("parentCommentId"));
        return redirect(res, `/content/${commentMatch[1]}`);
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }

    const commentDeleteMatch = url.pathname.match(/^\/comments\/(\d+)\/delete$/);
    if (req.method === "POST" && commentDeleteMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        const comment = deleteComment(db, identity.memberId, commentDeleteMatch[1]);
        return redirect(res, `/content/${comment.contentId}`);
      } catch (error) {
        return sendJson(res, error.message.includes("your own") ? 403 : 400, { error: error.message });
      }
    }

    const heartMatch = url.pathname.match(/^\/reactions\/(content_item|comment)\/(\d+)\/heart$/);
    if (req.method === "POST" && heartMatch) {
      const identity = webIdentity(db, req);
      if (!identity) return redirect(res, "/login");
      const form = await readForm(req);
      if (!validCsrf(identity, form.get("csrf"))) return sendJson(res, 403, { error: "Invalid CSRF token" });
      try {
        toggleHeart(db, identity.memberId, heartMatch[1], heartMatch[2]);
        return redirect(res, form.get("returnTo") || "/");
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
    }

    if (req.method === "GET" && [
      "/.well-known/oauth-authorization-server",
      "/.well-known/oauth-authorization-server/mcp",
      "/.well-known/openid-configuration",
    ].includes(url.pathname)) {
      return sendJson(res, 200, oauthMetadata(config));
    }

    if (req.method === "GET" && [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
    ].includes(url.pathname)) {
      return sendJson(res, 200, resourceMetadata(config));
    }

    if (req.method === "POST" && ["/register", "/oauth/register"].includes(url.pathname)) {
      try {
        return sendJson(res, 201, registerClient(db, await readJson(req)), {
          "cache-control": "no-store",
        });
      } catch (error) {
        return oauthError(res, error.message);
      }
    }

    if (req.method === "GET" && ["/authorize", "/oauth/authorize"].includes(url.pathname)) {
      try {
        const request = validateAuthorizationRequest(db, config, url.searchParams);
        return sendHtml(res, 200, authorizationPage({ ...request, params: url.searchParams }),
          [new URL(request.redirectUri).origin]);
      } catch (error) {
        return sendHtml(res, 400, authorizationPage({
          clientName: "Unknown connector",
          params: new URLSearchParams(),
        }, error.message));
      }
    }

    if (req.method === "POST" && ["/authorize", "/oauth/authorize"].includes(url.pathname)) {
      const form = await readForm(req);
      const password = form.get("password");
      form.delete("password");
      let validated = null;
      try {
        validated = validateAuthorizationRequest(db, config, form);
      } catch {}
      const formActionOrigins = validated ? [new URL(validated.redirectUri).origin] : [];
      if (authIsBlocked(req)) {
        return sendHtml(res, 429, authorizationPage({
          clientName: validated?.clientName || "Claude connector",
          params: form,
        }, "Too many incorrect password attempts. Please wait 15 minutes."), formActionOrigins);
      }
      try {
        const redirect = approveAuthorization(db, config, form, password);
        authFailures.delete(authFailureKey(req));
        res.writeHead(302, {
          location: redirect,
          "cache-control": "no-store",
          "content-length": "0",
        });
        return res.end();
      } catch (error) {
        if (error.message === "Incorrect Human password") recordAuthFailure(req);
        const request = validated
          ? { ...validated, params: form }
          : { clientName: "Unknown connector", params: form };
        return sendHtml(res, 400, authorizationPage(request, error.message), formActionOrigins);
      }
    }

    if (req.method === "POST" && ["/token", "/oauth/token"].includes(url.pathname)) {
      try {
        const contentType = String(req.headers["content-type"] || "");
        const body = contentType.includes("application/json")
          ? await readJson(req)
          : Object.fromEntries(await readForm(req));
        if (body.grant_type !== "authorization_code") throw new Error("Unsupported grant_type");
        const token = exchangeAuthorizationCode(db, config, body);
        return sendJson(res, 200, token, {
          "cache-control": "no-store",
          pragma: "no-cache",
        });
      } catch (error) {
        return sendJson(res, 400, {
          error: "invalid_grant",
          error_description: error.message,
        }, { "cache-control": "no-store" });
      }
    }

    if (url.pathname === "/mcp") {
      const identity = authenticateMcp(db, config, req);
      if (!identity) {
        return sendJson(res, 401, { error: "Unauthorized" }, {
          "www-authenticate": `Bearer resource_metadata="${config.oauthIssuer}/.well-known/oauth-protected-resource/mcp"`,
        });
      }
      return serveMcp(req, res, identity, db);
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
    if (!config.probeToken) return sendJson(res, 404, { error: "Not found" });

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

    return serveMcp(req, res, memberIdentity(db, 2, `probe_${observation.authMode}`), db);
  });

  server.on("close", () => db.close());
  return server;
}

export function start(config = loadConfig()) {
  const server = createServer(config);
  server.listen(config.port, "0.0.0.0", () => {
    console.log(`shared-nest listening on port ${config.port}`);
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start();
