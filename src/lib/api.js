/**
 * Thin wrapper around the site's own API.
 *
 * All calls send cookies, because the session is an HttpOnly cookie the script
 * cannot read. Errors are turned into a thrown Error with the server's message,
 * so a form can show exactly what went wrong in one place.
 */

async function request(path, { method = "GET", body, signal } = {}) {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || data?.ok === false) {
    const message = data?.error || `Request failed (HTTP ${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

export const api = {
  me: (options) => request("/api/auth/me", options),
  login: (email, password) => request("/api/auth/login", { method: "POST", body: { email, password } }),
  register: (email, password, name) =>
    request("/api/auth/register", { method: "POST", body: { email, password, name } }),
  logout: () => request("/api/auth/logout", { method: "POST" }),

  listBookmarks: (options) => request("/api/bookmarks", options),
  mergeBookmarks: (items) => request("/api/bookmarks", { method: "POST", body: { items } }),
  removeBookmark: (id) => request(`/api/bookmarks?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearBookmarks: () => request("/api/bookmarks", { method: "DELETE" }),
};

/** URL that starts the Google redirect. `next` must be a same-site path. */
export function googleStartUrl(next = "/") {
  return `/api/auth/google/start?next=${encodeURIComponent(next)}`;
}
