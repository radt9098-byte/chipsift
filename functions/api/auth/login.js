/**
 * POST /api/auth/login  { email, password }
 *
 * Signs in an email/password account. Every failure returns the same generic
 * message and takes a similar amount of work, so the form cannot be used to
 * enumerate accounts.
 */
import {
  clientIp,
  createSession,
  fail,
  json,
  normalizeEmail,
  publicUser,
  rateLimit,
  sessionCookie,
  verifyPassword,
} from "../_auth.js";

// A hash of a throwaway password. Verifying against this when no account
// exists keeps the response time close to the real path.
const DUMMY_HASH =
  "pbkdf2$600000$0123456789abcdef0123456789abcdef$" +
  "0000000000000000000000000000000000000000000000000000000000000000";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);

  const limit = rateLimit(`login:${clientIp(request)}`, { limit: 10, windowMs: 5 * 60_000 });
  if (!limit.ok) return fail("Too many attempts. Try again shortly.", 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Expected a JSON body.");
  }

  const email = normalizeEmail(body?.email);
  const password = String(body?.password || "");
  const generic = "Email or password is incorrect.";

  if (!email || !password) return fail(generic, 401);

  const user = await env.DB.prepare(
    "SELECT id, email, name, picture, password_hash FROM users WHERE email = ?",
  )
    .bind(email)
    .first();

  const ok = await verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.password_hash || !ok) return fail(generic, 401);

  await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), user.id)
    .run();

  const { token } = await createSession(env, user.id, request);
  return json(
    { ok: true, user: publicUser(user) },
    { headers: { "set-cookie": sessionCookie(token) } },
  );
}

export async function onRequest({ request }) {
  if (request.method !== "POST") return fail("Method not allowed.", 405);
  return fail("Unhandled request.", 500);
}
