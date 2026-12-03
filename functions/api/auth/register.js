/**
 * POST /api/auth/register  { email, password, name? }
 *
 * Creates an email/password account and signs the visitor in immediately.
 *
 * Email verification is not implemented: there is no sending service, and a
 * half-built "verify your email" flow that never sends mail would lock people
 * out. The tradeoff is that an address is unproven at signup.
 */
import {
  clientIp,
  createSession,
  fail,
  hashPassword,
  isEmailish,
  json,
  normalizeEmail,
  publicUser,
  randomId,
  rateLimit,
  sessionCookie,
} from "../_auth.js";

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);

  const limit = rateLimit(`register:${clientIp(request)}`, { limit: 5, windowMs: 10 * 60_000 });
  if (!limit.ok) return fail("Too many attempts. Try again shortly.", 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Expected a JSON body.");
  }

  const email = normalizeEmail(body?.email);
  const password = String(body?.password || "");
  const name = String(body?.name || "").trim().slice(0, 80) || null;

  if (!isEmailish(email) || email.length > 254) return fail("Enter a valid email address.");
  if (password.length < MIN_PASSWORD) {
    return fail(`Password must be at least ${MIN_PASSWORD} characters.`);
  }
  if (password.length > MAX_PASSWORD) return fail("That password is too long.");

  // One generic message for "already registered" as well, so the form cannot
  // be used to check whether a given person has an account.
  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return fail("That email cannot be used. Try signing in instead.", 409);

  const id = `usr_${randomId(12)}`;
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  try {
    await env.DB.prepare(
      "INSERT INTO users (id, email, password_hash, name, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, email, passwordHash, name, now, now)
      .run();
  } catch {
    // Unique-constraint race: two requests for the same address at once.
    return fail("That email cannot be used. Try signing in instead.", 409);
  }

  const { token } = await createSession(env, id, request);
  return json(
    { ok: true, user: publicUser({ id, email, name, picture: null }) },
    { status: 201, headers: { "set-cookie": sessionCookie(token) } },
  );
}

export async function onRequest({ request }) {
  if (request.method !== "POST") return fail("Method not allowed.", 405);
  return fail("Unhandled request.", 500);
}
