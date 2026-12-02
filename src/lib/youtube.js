/**
 * Pull a YouTube video id out of any of the URL shapes YouTube uses.
 * Mirrors the server-side helper so cards can build a thumbnail without it.
 */
export function youtubeIdOf(url = "") {
  const value = String(url);
  const patterns = [
    /[?&]v=([A-Za-z0-9_-]{11})/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /\/shorts\/([A-Za-z0-9_-]{11})/,
    /\/embed\/([A-Za-z0-9_-]{11})/,
    /\/live\/([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return "";
}
