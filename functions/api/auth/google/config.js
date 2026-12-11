/**
 * GET /api/auth/google/config
 *
 * The public half of the Google OAuth client: its id. A client id is not a
 * secret - it is sent in the URL of every sign-in - and the browser needs it to
 * start Google Drive consent, which cannot be done from the server without
 * giving the server a refresh token to guard.
 *
 * The secret is never read here.
 */
import { fail, json } from "../../_auth.js";

export async function onRequestGet({ env }) {
  if (!env.GOOGLE_CLIENT_ID) {
    return json({ ok: true, configured: false, clientId: null });
  }
  return json({ ok: true, configured: true, clientId: env.GOOGLE_CLIENT_ID });
}

export async function onRequest() {
  return fail("Method not allowed.", 405);
}
