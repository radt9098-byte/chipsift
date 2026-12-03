/**
 * Shared auth helpers for the Pages Functions.
 *
 * Design choices that matter for safety:
 *   - Passwords are hashed with PBKDF2-SHA256, per-user salt. The Workers
 *     runtime rejects iteration counts above 100,000 in a single call, so the
 *     work is chained: each round derives the next round's password material.
 *     That reaches a high total work factor while staying inside the limit.
 *   - The session cookie carries a random token. The database stores only its
 *     SHA-256, so a dump of the sessions table cannot be used to log in.
 *   - Every failure returns the same generic message, so a stranger cannot use
 *     the login form to discover which email addresses have accounts.
 */

const encoder = new TextEncoder();

export const SESSION_COOKIE = "chipsift_session";
const SESSION_DAYS = 30;

// 100,000 is the runtime ceiling for one deriveBits call.
const PBKDF2_MAX_ITERATIONS = 100_000;
const PBKDF2_ROUNDS = 6;
const PBKDF2_ITERATIONS = PBKDF2_MAX_ITERATIONS * PBKDF2_ROUNDS; // 600,000 effective

/* --------------------------------- utils --------------------------------- */

export function json(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
     ...headers,
    },
  });
}

export function fail(message, status = 400, extra = {}) {
  return json({ ok: false, error: message, ...extra }, { status });
}

export function randomId(bytes = 16) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return [...buffer].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return toHex(digest);
}

/* ------------------------------- passwords ------------------------------- */

/**
 * Derive a password hash in several chained PBKDF2 rounds.
 *
 * Each round feeds the previous round's output back in as the password and
 * uses a different salt, so the total work is rounds x iterations while every
 * single call stays under the runtime's 100,000 iteration ceiling.
 *
 * Format: pbkdf2$<totalIterations>$<salt>$<hash>
 */
async function derive(password, salt, iterations, rounds) {
  let material = encoder.encode(password);
  let saltText = salt;

  for (let round = 0; round < rounds; round += 1) {
    const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: encoder.encode(`${saltText}:${round}`), iterations, hash: "SHA-256" },
      key,
      256,
    );
    material = new Uint8Array(bits);
  }

  return toHex(material);
}

/** Hash a password with a fresh random salt. */
export async function hashPassword(password) {
  const salt = randomId(16);
  const hash = await derive(password, salt, PBKDF2_MAX_ITERATIONS, PBKDF2_ROUNDS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

/** Constant-time-ish comparison of two equal-length hex strings. */
function safeEqual(a = "", b = "") {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password, stored) {
  if (!stored) return false;
  const [scheme, iterationsText, salt, expected] = String(stored).split("$");
  if (scheme !== "pbkdf2" || !salt || !expected) return false;

  const total = Number(iterationsText);
  if (!Number.isFinite(total) || total <= 0) return false;

  // Recompute with the same work factor the hash was written with, so raising
  // the cost later does not lock out existing accounts.
  const rounds = Math.max(1, Math.ceil(total / PBKDF2_MAX_ITERATIONS));
  const hash = await derive(password, salt, PBKDF2_MAX_ITERATIONS, rounds);
  return safeEqual(hash, expected);
}

/* -------------------------------- sessions ------------------------------- */

export function sessionCookie(token, { maxAge = SESSION_DAYS * 24 * 60 * 60 } = {}) {
  // Secure + HttpOnly + SameSite=Lax: sent on normal navigation, not on
  // cross-site form posts, and never readable from JavaScript.
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

/** Create a session row and return the raw token (only ever sent to the client). */
export async function createSession(env, userId, request) {
  const token = randomId(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000);

  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(tokenHash, userId, now.toISOString(), expires.toISOString(), (request.headers.get("user-agent") || "").slice(0, 200))
    .run();

  return { token, expires };
}

/** Resolve the signed-in user from the session cookie, or null. */
export async function currentUser(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.user_id, s.expires_at, u.id, u.email, u.name, u.picture
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first();

  if (!row) return null;

  // Expired sessions are deleted on sight rather than merely ignored.
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }

  return { id: row.id, email: row.email, name: row.name, picture: row.picture };
}

export async function destroySession(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return;
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
}

/* -------------------------------- accounts ------------------------------- */

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isEmailish(value) {
  // Deliberately simple: a full RFC 5322 parser rejects valid addresses and is
  // not what stops abuse. The real check is that the account works.
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

export function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name || null, picture: user.picture || null };
}

/**
 * Very small fixed-window rate limit, keyed by IP + action.
 *
 * This is in-memory per isolate, so it is a speed bump rather than a wall: it
 * stops trivial scripted abuse (thousands of logins a minute) but is not a
 * substitute for a real limiter.
 */
const buckets = new Map();

export function rateLimit(key, { limit = 12, windowMs = 60_000 } = {}) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  entry.count += 1;
  if (entry.count > limit) return { ok: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  return { ok: true, remaining: limit - entry.count };
}

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
}

/**
 * Reject state-changing requests whose Origin is a different site.
 *
 * SameSite=Lax already stops the cookie riding along on a cross-site POST, so
 * this is defence in depth: a request with no Origin header at all (a direct
 * API call, curl) is allowed, because the cookie is still required.
 */
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const host = request.headers.get("host") || "";
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
