/**
 * GET /api/auth/me
 *
 * Returns the signed-in user, or { user: null }. The client uses this on load
 * to decide whether saved stories live locally or in the account.
 */
import { currentUser, json, publicUser } from "../_auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: true, user: null, configured: false });
  try {
    const user = await currentUser(request, env);
    return json({ ok: true, user: user ? publicUser(user) : null, configured: true });
  } catch {
    // A database hiccup must not break the static site: report signed out.
    return json({ ok: true, user: null, configured: true });
  }
}
