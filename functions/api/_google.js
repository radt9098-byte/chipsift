/**
 * Shared Google OAuth details.
 *
 * GOOGLE_REDIRECT_URI is optional. When it is absent the callback address is
 * derived from the incoming request, which makes preview deployments work. In
 * production Google requires an exact match, so set it explicitly if the
 * derived value is not what you registered.
 */
export function redirectUri(request, env) {
  if (env.GOOGLE_REDIRECT_URI) return env.GOOGLE_REDIRECT_URI;
  const url = new URL(request.url);
  return `${url.origin}/api/auth/google/callback`;
}

/**
 * Turn a Google failure into a short, safe reason code.
 *
 * Google's error bodies name the actual problem ("redirect_uri_mismatch",
 * "invalid_client"), and knowing which one it is turns an opaque failure into
 * a one-line fix. Only this fixed vocabulary is ever surfaced - never the raw
 * body, which can echo request details, and never any credential.
 */
export function describeFailure(error) {
  const text = String(error?.message || "").toLowerCase();
  if (text.includes("redirect_uri_mismatch")) return "redirect_uri_mismatch";
  if (text.includes("invalid_client")) return "invalid_client";
  if (text.includes("invalid_grant")) return "code_expired";
  if (text.includes("userinfo")) return "profile_unavailable";
  if (text.includes("token exchange")) return "token_exchange_failed";
  return "unknown";
}

/** Exchange the one-time code for an access token. */
export async function exchangeCode({ code, request, env }) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request, env),
      grant_type: "authorization_code",
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`token exchange failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  return response.json();
}

/** Read the profile that goes with the access token. */
export async function fetchProfile(accessToken) {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`userinfo failed (${response.status})`);
  const profile = await response.json();
  if (!profile?.sub || !profile?.email) throw new Error("profile is missing an email");
  return profile;
}
