/**
 * GET /api/auth/google/start?next=/games
 *
 * Begins the Google sign-in redirect. Nothing sensitive is put in the URL: a
 * random single-use `state` is stored server-side and checked on the way back,
 * which is what stops a stranger from completing a login as somebody else.
 */
import { fail, randomId } from "../../_auth.js";
import { redirectUri } from "../../_google.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return fail("Google sign-in is not configured yet.", 503);
  }

  const url = new URL(request.url);
  const state = randomId(24);

  // Only same-site paths may be returned to, so "next" cannot become an open
  // redirect that lends this domain's credibility to another site.
  const rawNext = url.searchParams.get("next") || "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  await env.DB.prepare("INSERT INTO oauth_states (state, created_at, redirect_to) VALUES (?, ?, ?)")
    .bind(state, new Date().toISOString(), next)
    .run();

  // Old states are useless after a few minutes; clearing them keeps the table
  // from growing forever without needing a scheduled job.
  await env.DB.prepare("DELETE FROM oauth_states WHERE created_at < ?")
    .bind(new Date(Date.now() - 3600_000).toISOString())
    .run();

  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", redirectUri(request, env));
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("prompt", "select_account");

  return new Response(null, { status: 302, headers: { location: auth.toString() } });
}

export async function onRequest() {
  return fail("Method not allowed.", 405);
}
