/**
 * GET /api/auth/google/callback?code=...&state=...
 *
 * Completes Google sign-in. On success the visitor is redirected back into the
 * site with a session cookie; on failure they land on /login with a short
 * reason in the query string. No tokens or secrets are ever put in that URL.
 */
import {
  createSession,
  normalizeEmail,
  publicUser,
  randomId,
  sessionCookie,
} from "../../_auth.js";
import { describeFailure, exchangeCode, fetchProfile } from "../../_google.js";

function bounce(origin, next, params = {}) {
  const target = new URL(next || "/", origin);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return new Response(null, { status: 302, headers: { location: target.toString() } });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origin = url.origin;

  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return bounce(origin, "/login", { error: "google_unavailable" });
  }

  // Google reports a refusal (the visitor pressed Cancel) this way.
  if (url.searchParams.get("error")) {
    return bounce(origin, "/login", { error: "google_cancelled" });
  }

  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  if (!code || !state) return bounce(origin, "/login", { error: "google_failed" });

  const row = await env.DB.prepare("SELECT redirect_to, created_at FROM oauth_states WHERE state = ?")
    .bind(state)
    .first();

  // Single use: the row is deleted before anything else happens, so a replayed
  // callback cannot create a second session.
  if (row) {
    await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
  }

  const fresh = row && Date.now() - new Date(row.created_at).getTime() < 10 * 60_000;
  if (!fresh) return bounce(origin, "/login", { error: "google_expired" });

  const next = row.redirect_to || "/";

  let profile;
  try {
    const tokens = await exchangeCode({ code, request, env });
    profile = await fetchProfile(tokens.access_token);
  } catch (error) {
    // The reason code is deliberately specific: a mismatched redirect address
    // and a wrong client secret need completely different fixes.
    return bounce(origin, next, { error: "google_failed", reason: describeFailure(error) });
  }

  const email = normalizeEmail(profile.email);
  const name = profile.name || null;
  const picture = profile.picture || null;
  const now = new Date().toISOString();

  // Link to an existing account by Google id first, then by email. Signing in
  // with Google using the same address as an email/password account is the
  // expected behaviour, not a second account.
  let user = await env.DB.prepare("SELECT id, email, name, picture FROM users WHERE google_sub = ?")
    .bind(profile.sub)
    .first();

  if (!user) {
    const byEmail = await env.DB.prepare("SELECT id, email, name, picture FROM users WHERE email = ?")
      .bind(email)
      .first();

    if (byEmail) {
      await env.DB.prepare("UPDATE users SET google_sub = ?, picture = COALESCE(?, picture), last_seen_at = ? WHERE id = ?")
        .bind(profile.sub, picture, now, byEmail.id)
        .run();
      user = byEmail;
    } else {
      const id = `usr_${randomId(12)}`;
      await env.DB.prepare(
        "INSERT INTO users (id, email, password_hash, name, picture, google_sub, created_at, last_seen_at) " +
          "VALUES (?, ?, NULL, ?, ?, ?, ?, ?)",
      )
        .bind(id, email, name, picture, profile.sub, now, now)
        .run();
      user = { id, email, name, picture };
    }
  } else {
    await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(now, user.id).run();
  }

  const { token } = await createSession(env, user.id, request);
  const response = bounce(origin, next, { signed_in: "google" });
  response.headers.append("set-cookie", sessionCookie(token));
  return response;
}

export async function onRequest() {
  return new Response(null, { status: 405 });
}
