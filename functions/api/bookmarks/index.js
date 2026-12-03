/**
 * /api/bookmarks
 *
 *   GET     -> { ok, items: [{ id, savedAt, payload }] }
 *   POST    -> merge a batch of locally saved items into the account and
 *              return the full merged list. This is what runs right after a
 *              visitor signs in, so nothing they saved before logging in is
 *              lost.
 *   DELETE  -> ?id=<itemId> removes one; no id removes all.
 *
 * Every route requires a session. Payloads are snapshots produced by the
 * browser (title, url, source...), stored as JSON so a saved story still
 * renders after it has rotated out of the daily feed.
 */
import { currentUser, fail, json, sameOrigin } from "../_auth.js";

// A batch larger than this is not a merge, it is a payload.
const MAX_BATCH = 500;
const MAX_PAYLOAD = 4000;

function serialize(item) {
  const text = JSON.stringify(item);
  return text.length > MAX_PAYLOAD ? null : text;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);

  const user = await currentUser(request, env);
  if (!user) return fail("Not signed in.", 401);

  const { results } = await env.DB.prepare(
    "SELECT item_id, payload, saved_at FROM bookmarks WHERE user_id = ? ORDER BY saved_at DESC",
  )
    .bind(user.id)
    .all();

  const items = (results || []).map((row) => {
    let payload = null;
    try {
      payload = JSON.parse(row.payload);
    } catch {
      payload = null;
    }
    return { id: row.item_id, savedAt: row.saved_at, payload };
  });

  return json({ ok: true, items });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);

  const user = await currentUser(request, env);
  if (!user) return fail("Not signed in.", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Expected a JSON body.");
  }

  const incoming = Array.isArray(body?.items) ? body.items.slice(0, MAX_BATCH) : [];
  if (!incoming.length) {
    // Nothing to merge; still answer with the current list so the caller has
    // one code path.
    return onRequestGet({ request, env });
  }

  const statements = [];
  for (const entry of incoming) {
    const item = entry?.payload && typeof entry.payload === "object" ? entry.payload : entry;
    const id = String(entry?.id || item?.id || "").slice(0, 200);
    if (!id) continue;

    const text = serialize({ ...item, id });
    if (!text) continue;

    const savedAt = String(entry?.savedAt || item?.savedAt || new Date().toISOString()).slice(0, 40);

    // Existing rows win: the account copy keeps its original saved date, and a
    // story the visitor removed on the server is not resurrected by an old
    // local copy on a device they stopped using.
    statements.push(
      env.DB.prepare(
        "INSERT INTO bookmarks (user_id, item_id, payload, saved_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (user_id, item_id) DO NOTHING",
      ).bind(user.id, id, text, savedAt),
    );
  }

  if (statements.length) await env.DB.batch(statements);

  return onRequestGet({ request, env });
}

export async function onRequestDelete({ request, env }) {
  if (!env.DB) return fail("Sign-in is not configured yet.", 503);
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);

  const user = await currentUser(request, env);
  if (!user) return fail("Not signed in.", 401);

  const id = new URL(request.url).searchParams.get("id");

  if (id) {
    await env.DB.prepare("DELETE FROM bookmarks WHERE user_id = ? AND item_id = ?")
      .bind(user.id, id.slice(0, 200))
      .run();
  } else {
    await env.DB.prepare("DELETE FROM bookmarks WHERE user_id = ?").bind(user.id).run();
  }

  return json({ ok: true });
}

export async function onRequest({ request }) {
  return fail("Method not allowed.", 405, { allow: "GET, POST, DELETE" });
}
