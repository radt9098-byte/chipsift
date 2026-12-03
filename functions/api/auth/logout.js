/**
 * POST /api/auth/logout
 *
 * Deletes the session row and clears the cookie. Safe to call when signed out.
 */
import { clearSessionCookie, destroySession, json } from "../_auth.js";

export async function onRequestPost({ request, env }) {
  if (env.DB) {
    try {
      await destroySession(request, env);
    } catch {
      // The cookie is cleared either way; a stale row expires on its own.
    }
  }
  return json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}

export async function onRequest({ request }) {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, { status: 405 });
  }
  return json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
}
