// Generates every live card into one folder (default: dist/), one after another, so a single failing
// API never stops the others. Used by the "Profile cards" workflow; also runnable by hand:
//
//   CONTRIBUTIONS_TOKEN=... node .github/scripts/generate-cards.mjs [--out dist] [--only rank,career,range,views,spotify] [--prev dir]
//
// Rank, Career and the Simulation Room read ONE shared snapshot of the contribution calendar
// (lib/contributions.mjs), fetched once per run with CONTRIBUTIONS_TOKEN (a read:user token of the profile owner).
//
// For each card exactly one of these happens (the state is recorded in status.json, next to the SVGs):
//   disabled      switched off in config/profile.mjs; nothing is written
//   unconfigured  nothing to read from (no username, Spotify secrets missing...): a "not configured" status card
//   fresh         new data was fetched, validated and rendered, and differs from the previous card
//   unchanged     new data was fetched and validated, and renders exactly like the previous card
//   stale         the fetch failed: the previous card is kept, but only while its data is younger than 12 hours
//                 (rank, career and range). Spotify and views keep the previous card without a limit, as before.
//   failed        the fetch failed and there is no previous card or it is too old: a "no signal" status card
// A rank/career/range card that is `failed` is a blocking failure: the script exits with code 1, the workflow
// run turns red and nothing is published, so the output branch is never overwritten with invalid data.
// Nothing is ever invented, and a failed request never turns a real number into 0.
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchContributions } from "../../lib/contributions.mjs";
import { describeError } from "../../lib/http.mjs";
import { applyTheme } from "../../lib/nikke.mjs";
import { resolveProfile } from "../../lib/profile.mjs";
import { CARD_SPECS, renderStatusButton, renderStatusCard } from "../../lib/status-card.mjs";
import { fetchStats, renderCareerCard } from "./career-card.mjs";
import { renderRangeCard } from "./range-card.mjs";
import { renderRankCard } from "./rank-card.mjs";
import { fetchTracks, renderSpotifyCard } from "./spotify-card.mjs";
import { fetchViews, renderViewsCard } from "./views-card.mjs";

export const MARK = "<!--fayren:status-->"; // tags our own fallback cards so they are never reused as "previous"
export const STALE_LIMIT_HOURS = 12;
export const STALE_LIMIT_MS = STALE_LIMIT_HOURS * 3600e3;
export const CRITICAL = new Set(["rank", "career", "range"]); // the contribution cards: too-old data blocks publishing
export const STATUS_FILE = "status.json";

function parseArgs(argv) {
  const o = { out: "dist", only: null, prev: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], eq = a.indexOf("=");
    const [k, v] = eq > 0 ? [a.slice(2, eq), a.slice(eq + 1)] : [a.slice(2), argv[++i]];
    if (!a.startsWith("--") || !(k in o) || v == null) throw new Error(`Unknown or incomplete option: ${a}`);
    o[k] = k === "only" ? v.split(",").map((x) => x.trim()).filter(Boolean) : v;
  }
  return o;
}

// Each card: file, panel size/title for fallbacks, enabled?, why it is not configured (or null), render().
function plan(p, env, contributions) {
  const user = p.username;
  const needUser = user ? null : { why: "no GitHub username (set profile.githubUsername in config/profile.mjs)", hint: "Set profile.githubUsername in config/profile.mjs, then rebuild." };
  const spotifyEnv = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"];
  const missing = spotifyEnv.filter((k) => !env[k]);
  // `contributions()` is the one snapshot of this run, shared by rank, career and range (see generateCards).
  const hint = "GitHub did not answer. The card refreshes on the next run.";
  return [
    {
      id: "rank", ...CARD_SPECS.rank, enabled: p.stats.rank.enabled, hint,
      blocked: needUser,
      run: async () => renderRankCard((await contributions()).rolling.total),
    },
    {
      id: "career", ...CARD_SPECS.career, enabled: p.stats.career.enabled, hint,
      blocked: needUser,
      run: async () => {
        const snap = await contributions();
        return renderCareerCard(await fetchStats(user, String(env.CONTRIBUTIONS_TOKEN).trim(), snap), snap.rolling.total);
      },
    },
    {
      id: "range", ...CARD_SPECS.range, enabled: p.stats.range.enabled, hint,
      blocked: needUser,
      run: async () => {
        const { rolling } = await contributions();
        return renderRangeCard({ cells: rolling.cells, total: rolling.total });
      },
    },
    {
      id: "views", ...CARD_SPECS.views, enabled: p.stats.views.enabled,
      blocked: p.viewsPageId ? null : { why: "no page id (needs a GitHub username or stats.views.pageId)", hint: "" },
      run: async () => renderViewsCard(await fetchViews(p.viewsPageId)),
    },
    {
      id: "spotify", ...CARD_SPECS.spotify, enabled: p.spotify.enabled,
      blocked: missing.length ? { why: `Spotify secrets missing: ${missing.join(", ")}`, message: "Spotify is not connected yet.", hint: "Add the three SPOTIFY_* repository secrets in GitHub (INSTALLATION.md, section F)." } : null,
      hint: "Check the Spotify secrets and the workflow log.",
      run: async () => {
        const data = await fetchTracks({ clientId: env.SPOTIFY_CLIENT_ID, clientSecret: env.SPOTIFY_CLIENT_SECRET, refreshToken: env.SPOTIFY_REFRESH_TOKEN });
        if (!data.tracks.length) throw Object.assign(new Error("no listening history yet"), { soft: true });
        return renderSpotifyCard(data, { utcOffsetHours: p.spotify.utcOffsetHours });
      },
    },
  ];
}

const statusSvg = async (c, state, message, hint = c.hint) => {
  const svg = c.button ? await renderStatusButton({ title: c.title, state, message }) : await renderStatusCard({ W: c.W, H: c.H, title: c.title, state, message, hint });
  return `${MARK}\n${svg}`;
};

// The per-card states of the previous publication (status.json on the output branch), or {} when unreadable.
async function readPreviousStatus(prev) {
  if (!prev) return {};
  try {
    const j = JSON.parse(await readFile(join(resolve(prev), STATUS_FILE), "utf8"));
    return j && typeof j === "object" && j.cards && typeof j.cards === "object" ? j.cards : {};
  } catch { return {}; }
}

const hoursText = (ms) => `${(ms / 3600e3).toFixed(1)} h`;

export async function generateCards({ out = "dist", only = null, prev = null, env = process.env, profile = resolveProfile({ env }), log = console.log, now = new Date() } = {}) {
  applyTheme(profile.theme);
  const outDir = resolve(out);
  await mkdir(outDir, { recursive: true });
  const prevStatus = await readPreviousStatus(prev);
  const nowIso = now.toISOString();
  // Secret values never appear in a log line, a status file or a card, even inside an unexpected error text.
  const secrets = [env.CONTRIBUTIONS_TOKEN, env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET, env.SPOTIFY_REFRESH_TOKEN].map((v) => String(v ?? "").trim()).filter((v) => v.length >= 8);
  const scrub = (text) => secrets.reduce((t, v) => t.split(v).join("***"), String(text));
  // One snapshot per run, shared by rank, career and range. A failed fetch is remembered too, so the three cards
  // fail (and fall back to their previous card) together instead of hitting the API three times.
  let snapshot;
  const contributions = () => (snapshot ??= fetchContributions({ user: profile.username, token: env.CONTRIBUTIONS_TOKEN, now }).then((s) => {
    for (const w of s.warnings) log(`::warning title=contributions::${scrub(w)}`);
    return s;
  }));
  const results = [];
  for (const c of plan(profile, env, contributions)) {
    if (only && !only.includes(c.id)) continue;
    const dest = join(outDir, c.file);
    let status, detail = "", lastFreshAt = null;
    const critical = CRITICAL.has(c.id);
    if (!c.enabled) {
      status = "disabled"; detail = "disabled in config";
    } else if (c.blocked) {
      await writeFile(dest, await statusSvg(c, "unconfigured", c.blocked.message || "Setup needed", c.blocked.hint));
      status = "unconfigured"; detail = c.blocked.why;
    } else {
      const oldPath = prev ? join(resolve(prev), c.file) : null;
      const oldText = oldPath && existsSync(oldPath) ? await readFile(oldPath, "utf8") : null;
      try {
        const svg = await c.run();
        await writeFile(dest, svg);
        status = oldText !== null && oldText === svg ? "unchanged" : "fresh";
        lastFreshAt = nowIso;
      } catch (err) {
        detail = scrub(describeError(err));
        const reusable = oldText !== null && !oldText.includes(MARK);
        const fresh = Date.parse(prevStatus[c.id]?.lastFreshAt);
        // An unknown or future timestamp counts as "too old": the age of the previous card must be provable.
        const age = Number.isFinite(fresh) && fresh <= now.getTime() + 300e3 ? Math.max(0, now.getTime() - fresh) : Infinity;
        const limit = critical ? STALE_LIMIT_MS : Infinity;
        if (reusable && age <= limit) {
          await writeFile(dest, oldText);
          status = "stale";
          lastFreshAt = Number.isFinite(fresh) ? new Date(fresh).toISOString() : null;
          detail += ` (kept the previous card${Number.isFinite(age) ? `, data ${hoursText(age)} old` : ""})`;
        } else {
          await writeFile(dest, await statusSvg(c, "unavailable", err.rateLimited ? "Rate limit reached" : err.soft ? "No data yet" : "Data source unreachable"));
          status = "failed";
          if (reusable) detail += ` (the previous card is ${Number.isFinite(age) ? hoursText(age) : "of unknown age"} old, over the ${STALE_LIMIT_HOURS} h limit)`;
        }
        log(`::warning title=${c.id} card::${detail}`);
      }
    }
    const blocking = critical && status === "failed";
    results.push({ id: c.id, file: c.file, status, detail, lastFreshAt, blocking });
    log(`${c.id.padEnd(8)} ${status}${detail ? ` - ${detail}` : ""}`);
  }
  // status.json: public, aggregate and secret-free. It tells the next run how old each card's data is, and what this
  // run proved about its source (account and token scope verified, the date window that was read).
  let source = null;
  if (snapshot) source = await snapshot.then((s) => s.source, () => null);
  const cards = {};
  for (const r of results) cards[r.id] = { status: r.status, checkedAt: nowIso, lastFreshAt: r.lastFreshAt, ...(r.status === "stale" || r.status === "failed" ? { detail: r.detail } : {}) };
  await writeFile(join(outDir, STATUS_FILE), `${JSON.stringify({ schema: 1, generatedAt: nowIso, staleLimitHours: STALE_LIMIT_HOURS, ...(source ? { source } : {}), cards }, null, 2)}\n`);
  return results;
}

export const blockingFailures = (results) => results.filter((r) => r.blocking);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const profile = resolveProfile();
  console.log(`user: ${profile.username ? `${profile.username} (from ${profile.usernameSource})` : "not set"}`);
  const results = await generateCards(opts);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map((r) => `| ${r.id} | ${r.status} | ${r.lastFreshAt ?? ""} | ${r.detail || ""} |`).join("\n");
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Profile cards\n\n| card | status | data from (UTC) | note |\n| --- | --- | --- | --- |\n${rows}\n`);
  }
  const blocking = blockingFailures(results);
  if (blocking.length) {
    console.log(`::error title=Cards not published::${blocking.map((r) => r.id).join(", ")} have no valid data younger than ${STALE_LIMIT_HOURS} h. Nothing is published; the output branch keeps its last publication.`);
    process.exitCode = 1;
  }
}
