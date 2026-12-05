// Recently played on Spotify, as a NIKKE-style audio transmission panel the same size as the rank card.
// Needs SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REFRESH_TOKEN (set them once with
// `node .github/scripts/spotify-auth.mjs`). Optional: without them generate-cards.mjs draws an
// "offline" status card instead. Run hourly by the profile workflow through generate-cards.mjs.
// The same renderer also runs per request from api/spotify.mjs (Vercel) for the live card.
import { ApiError, fetchRetry, httpError } from "../../lib/http.mjs";
import { C, cham } from "./rank-card.mjs";
import { clip, esc, fontStyle, patterns, plus, reducedMotion } from "../../lib/nikke.mjs";

const TEAL = C.live;
const SPOTIFY_GREEN = "#1ed760";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];


async function accessToken({ clientId, clientSecret, refreshToken }) {
  const res = await fetchRetry("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.access_token) {
    // invalid_grant = the refresh token was revoked or expired: the owner has to run spotify-auth.mjs again.
    const why = json.error === "invalid_grant" ? "refresh token expired or revoked, run spotify-auth.mjs again" : json.error_description || json.error || `HTTP ${res.status}`;
    throw new ApiError(`Spotify token refresh failed: ${why}`, { status: res.status, rateLimited: res.status === 429 });
  }
  return json.access_token;
}

async function art(url) {
  if (!url) return null;
  try {
    const res = await fetchRetry(url, {}, { retries: 1, timeoutMs: 8000 });
    if (!res.ok) return null; // missing cover art just shows the placeholder tile
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

const smallest = (images = []) => [...images].sort((a, b) => a.width - b.width)[0]?.url;

export async function fetchTracks(creds) {
  const token = await accessToken(creds);
  const headers = { Authorization: `Bearer ${token}` };
  const [now, recentRes] = await Promise.all([
    fetchRetry("https://api.spotify.com/v1/me/player/currently-playing", { headers }),
    fetchRetry("https://api.spotify.com/v1/me/player/recently-played?limit=3", { headers }),
  ]);
  if (!recentRes.ok) throw httpError(recentRes, "Spotify recently-played");
  // 200 = something is playing, 204 = nothing playing. Anything else just means "not live".
  const playing = now.status === 200 ? await now.json().catch(() => null) : null;
  const recent = await recentRes.json().catch(() => ({}));
  const tracks = (recent.items || []).filter((it) => it?.track).map((it) => ({ track: it.track, playedAt: it.played_at }));
  const live = Boolean(playing?.is_playing && playing.item?.type === "track");
  if (live) {
    tracks.unshift({ track: playing.item, playedAt: null, progressMs: playing.progress_ms, durationMs: playing.item.duration_ms });
  }
  const seen = new Set();
  const picked = tracks.filter(({ track }) => !seen.has(track.id) && seen.add(track.id)).slice(0, 3);
  const out = await Promise.all(picked.map(async ({ track, playedAt, progressMs, durationMs }) => ({
    title: track.name,
    artist: track.artists.map((a) => a.name).join(", "),
    art: await art(smallest(track.album?.images)),
    playedAt,
    progressMs,
    durationMs,
  })));
  return { nowPlaying: live, tracks: out };
}

function when(iso, offsetH = 0) {
  if (!iso) return "NOW";
  const t = new Date(Date.parse(iso) + offsetH * 3600e3);
  const today = new Date(Date.now() + offsetH * 3600e3);
  const hhmm = `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  const day = (d) => Math.floor(d.getTime() / 86400e3);
  const diff = day(today) - day(t);
  if (diff === 0) return `TODAY ${hhmm}`;
  if (diff === 1) return `YESTERDAY ${hhmm}`;
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
}

// Spotify's mark, drawn as three arcs inside a circle.
const spotifyMark = (x, y, r, color) =>
  `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${color}"/><path d="M${-r * 0.55} ${-r * 0.22}q${r * 0.55} ${-r * 0.22} ${r * 1.1} ${r * 0.12}M${-r * 0.45} ${r * 0.1}q${r * 0.45} ${-r * 0.17} ${r * 0.9} ${r * 0.1}M${-r * 0.36} ${r * 0.4}q${r * 0.36} ${-r * 0.12} ${r * 0.72} ${r * 0.08}" fill="none" stroke="${C.bg}" stroke-width="${r * 0.17}" stroke-linecap="round"/></g>`;

export async function renderSpotifyCard({ nowPlaying, tracks }, { utcOffsetHours = 0 } = {}) {
  const W = 400, H = 229;
  const head = nowPlaying ? "NOW PLAYING" : "RECENTLY PLAYED";
  const rows = tracks.map((t) => ({ ...t, artist: clip(t.artist, 34), at: when(t.playedAt, utcOffsetHours) }));
  const style = await fontStyle(["h6", "h7"]);

  // Every timestamp sits in one right-aligned column on the title line; titles are clipped to fit
  // beside it. The top row is the featured one: NOW PLAYING (live frame, pulsing badge, moving
  // equaliser) while something plays, otherwise a quieter LAST PLAYED badge.
  const timeW = (t) => t.length * 7.6;
  const rowEls = rows
    .map((r, i) => {
      const y = 56 + i * 56;
      const first = i === 0;
      const live = first && nowPlaying;
      const at = live ? "NOW" : r.at;
      const titleRoom = Math.floor((W - 20 - timeW(at) - 14 - 76) / 7.6);
      const title = clip(r.title, titleRoom);
      const artist = first ? clip(r.artist, 24) : r.artist;
      const cover = r.art
        ? `<image href="${esc(r.art)}" x="20" y="${y}" width="44" height="44" clip-path="url(#cov)"/>`
        : `<rect x="20" y="${y}" width="44" height="44" fill="${C.panel2}"/><path d="M34 ${y + 31}V${y + 15}l14 -3v16" fill="none" stroke="${C.muted}" stroke-width="2"/><circle cx="31" cy="${y + 31}" r="3.5" fill="${C.muted}"/><circle cx="45" cy="${y + 28}" r="3.5" fill="${C.muted}"/>`;
      const badgeW = live ? 106 : 86, bx = W - 20 - badgeW, by = y + 27;
      const badge = !first ? "" : live
        ? `<path d="${cham(bx, by, badgeW, 17, 4)}" fill="${TEAL}"/><circle class="pulse" cx="${bx + 9}" cy="${by + 8.5}" r="3" fill="${C.bg}"/><text class="h7" x="${bx + 17}" y="${by + 12.5}" font-size="10.5" letter-spacing="1.5" fill="${C.bg}">NOW PLAYING</text>`
          + Array.from({ length: 4 }, (_, k) => `<rect x="${bx - 30 + k * 6}" y="${by + 1}" width="3.5" height="16" fill="${TEAL}" style="transform-origin:0 ${by + 17}px;animation:eq ${0.55 + k * 0.17}s ${k * 0.11}s ease-in-out infinite alternate"/>`).join("")
        : `<path d="${cham(bx, by, badgeW, 17, 4)}" fill="none" stroke="${C.line2}" stroke-width="1.2"/><text class="h7" x="${bx + badgeW / 2}" y="${by + 12.5}" text-anchor="middle" font-size="10.5" letter-spacing="1.5" fill="${C.muted}">LAST PLAYED</text>`;
      // While a track plays, a bar under the row starts where the song is right now and runs to the
      // end over the time that is left, so the card keeps moving between requests.
      const left = live && r.durationMs ? Math.max(0, (r.durationMs - (r.progressMs || 0)) / 1000) : 0;
      const at0 = live && r.durationMs ? Math.min(1, (r.progressMs || 0) / r.durationMs) : 0;
      const progress = !left ? "" : `<rect x="76" y="${y + 46}" width="${W - 96}" height="2" fill="${TEAL}" fill-opacity=".2"/><rect x="76" y="${y + 46}" width="${W - 96}" height="2" fill="${TEAL}" style="transform-origin:76px 0;transform:scaleX(${at0.toFixed(4)});animation:prog ${left.toFixed(1)}s linear forwards"/>`;
      const frame = !first ? "" : live
        ? `<path d="${cham(12, y - 6, W - 24, 56, 8)}" fill="#0f2226"/><path class="glow" d="${cham(12, y - 6, W - 24, 56, 8)}" fill="none" stroke="${TEAL}" stroke-width="1.5"/><rect x="12" y="${y + 2}" width="3" height="40" fill="${TEAL}"/>`
        : `<path d="${cham(12, y - 6, W - 24, 56, 8)}" fill="${C.panel}" stroke="${C.line}"/><rect x="12" y="${y + 2}" width="3" height="40" fill="${C.red}"/>`;
      return `<g class="row" style="animation-delay:${(0.15 + i * 0.12).toFixed(2)}s">
  ${frame}
  ${cover}
  <path d="${cham(20, y, 44, 44, 7)}" fill="none" stroke="${live ? TEAL : first ? C.red : C.line2}" stroke-width="${live ? 2 : 1.2}"/>
  <text class="h7" x="76" y="${y + 19}" font-size="16" fill="${C.white}">${esc(title)}</text>
  <text class="h6" x="76" y="${y + 37}" font-size="13" fill="${live ? "#a6e1ea" : C.muted}">${esc(artist)}</text>
  <text class="h6" x="${W - 20}" y="${y + 19}" text-anchor="end" font-size="11" letter-spacing="1.5" fill="${live ? TEAL : C.muted}">${esc(at)}</text>
  ${badge}
  ${progress}
</g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${head.toLowerCase()} on Spotify: ${esc(rows.map((r) => `${r.title} by ${r.artist}`).join("; "))}">
<title>${head}</title>
<desc>Spotify listening card with up to three tracks. Times are shown in UTC${utcOffsetHours >= 0 ? "+" : ""}${utcOffsetHours}.</desc>
<style>${style}
.row{opacity:0;animation:in .5s forwards}
@keyframes in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes eq{from{transform:scaleY(.2)}to{transform:scaleY(1)}}
.pulse{animation:pulse 1.2s ease-in-out infinite}
@keyframes pulse{50%{opacity:.25}}
.glow{animation:glow 2.4s ease-in-out infinite}
@keyframes prog{to{transform:scaleX(1)}}
@keyframes glow{50%{stroke-opacity:.35}}
${reducedMotion(".row{opacity:1}")}
</style>
<defs>${patterns()}<clipPath id="cov" clipPathUnits="objectBoundingBox"><path d="${cham(0, 0, 1, 1, 0.16)}"/></clipPath></defs>
<path d="${cham(0.75, 0.75, W - 1.5, H - 1.5, 18)}" fill="${C.bg}" stroke="${C.line}" stroke-width="1.5"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="url(#grid)"/>
<rect x="20" y="17" width="4" height="15" fill="${C.red}"/>
<text class="h7" x="32" y="29" font-size="13" letter-spacing="3" fill="${C.white}">${head}</text>
${spotifyMark(W - 30, 24, 8, SPOTIFY_GREEN)}
<text class="h6" x="${W - 44}" y="28" text-anchor="end" font-size="11" letter-spacing="2" fill="${C.muted}">SPOTIFY</text>
<line x1="20" x2="${W - 20}" y1="40" y2="40" stroke="${C.line}"/>
<rect x="20" y="39" width="40" height="2" fill="${C.red}"/>
${plus(W - 20, 40, 3)}
${rowEls}
<rect width="${W}" height="${H}" fill="url(#scan)" pointer-events="none"/>
</svg>`;
}
