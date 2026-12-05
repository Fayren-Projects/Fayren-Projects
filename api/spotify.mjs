// OPTIONAL live Spotify card, drawn on every request by a Vercel function so the README shows what is
// playing right now instead of what played at the last hourly run. GitHub's image proxy refetches
// it on each page view because the response says not to cache; Vercel's CDN keeps it for a few
// seconds so a burst of views makes one set of Spotify calls.
//
// Env (Vercel project settings): SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
//   Optional: PROFILE_USER (GitHub username, if config/profile.mjs still holds the placeholder).
// Behaviour:
//   * secrets missing        -> a "not configured" status card (never a broken image)
//   * Spotify/network error  -> redirect to the hourly card on the output branch when the username is
//                               known, otherwise a "no signal" status card
import { fetchTracks, renderSpotifyCard } from "../.github/scripts/spotify-card.mjs";
import { resolveProfile } from "../lib/profile.mjs";
import { renderStatusCard } from "../lib/status-card.mjs";

const send = (res, status, svg, cache) => {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, max-age=0");
  if (cache) res.setHeader("Vercel-CDN-Cache-Control", cache);
  res.status(status).send(svg);
};

export default async function handler(req, res) {
  const creds = { clientId: process.env.SPOTIFY_CLIENT_ID, clientSecret: process.env.SPOTIFY_CLIENT_SECRET, refreshToken: process.env.SPOTIFY_REFRESH_TOKEN };
  const profile = resolveProfile();
  const panel = { title: "SPOTIFY" };

  if (!creds.clientId || !creds.clientSecret || !creds.refreshToken) {
    return send(res, 200, await renderStatusCard({ ...panel, state: "unconfigured", message: "Spotify secrets are not set on this deployment.", hint: "Add SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REFRESH_TOKEN." }), "max-age=60");
  }
  try {
    const data = await fetchTracks(creds);
    if (!data.tracks.length) {
      return send(res, 200, await renderStatusCard({ ...panel, state: "unavailable", message: "No recent listening data yet.", hint: "Play something on Spotify." }), "max-age=30");
    }
    return send(res, 200, await renderSpotifyCard(data, { utcOffsetHours: profile.spotify?.utcOffsetHours ?? 0 }), "max-age=10, stale-while-revalidate=20");
  } catch (err) {
    console.error(`spotify: ${err.message}`); // never log tokens: ApiError messages carry none
    if (profile.configured) {
      res.setHeader("Cache-Control", "no-cache, max-age=0");
      return res.redirect(302, profile.cardUrl("spotify.svg"));
    }
    return send(res, 200, await renderStatusCard({ ...panel, state: "unavailable", message: "Spotify could not be reached.", hint: "Check the secrets and the Vercel function logs." }), "max-age=30");
  }
}
