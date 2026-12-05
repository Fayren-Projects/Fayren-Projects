// Generates every live card into one folder (default: dist/), one after another, so a single failing
// API never stops the others. Used by the "Profile cards" workflow; also runnable by hand:
//
//   node .github/scripts/generate-cards.mjs [--out dist] [--only rank,career,range,views,spotify] [--prev dir]
//
// For each card exactly one of these happens:
//   * disabled in config/profile.mjs            -> nothing is written (the README leaves the slot out;
//                                                   Spotify is enabled by default, so its slot stays)
//   * not configured (no username / token / ...) -> a "not configured" status card
//   * data fetched and rendered                  -> the real card
//   * API or network failure                     -> the previous card from --prev if there is one (stale
//                                                   but true), else a "no signal" status card
// Failures print a ::warning:: line and the script still exits 0. Nothing is ever invented.
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describeError } from "../../lib/http.mjs";
import { applyTheme } from "../../lib/nikke.mjs";
import { resolveProfile } from "../../lib/profile.mjs";
import { CARD_SPECS, renderStatusButton, renderStatusCard } from "../../lib/status-card.mjs";
import { fetchStats, renderCareerCard } from "./career-card.mjs";
import { fetchGrid, renderRangeCard } from "./range-card.mjs";
import { fetchTotal, renderRankCard } from "./rank-card.mjs";
import { fetchTracks, renderSpotifyCard } from "./spotify-card.mjs";
import { fetchViews, renderViewsCard } from "./views-card.mjs";

const MARK = "<!--fayren:status-->"; // tags our own fallback cards so they are never reused as "previous"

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
function plan(p, env) {
  const user = p.username;
  const needUser = user ? null : { why: "no GitHub username (set profile.githubUsername in config/profile.mjs)", hint: "Set profile.githubUsername in config/profile.mjs, then rebuild." };
  const spotifyEnv = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"];
  const missing = spotifyEnv.filter((k) => !env[k]);
  return [
    {
      id: "rank", ...CARD_SPECS.rank, enabled: p.stats.rank.enabled, hint: "GitHub did not answer. The card refreshes on the next run.",
      blocked: needUser,
      run: async () => renderRankCard(await fetchTotal(user)),
    },
    {
      id: "career", ...CARD_SPECS.career, enabled: p.stats.career.enabled, hint: "GitHub did not answer. The card refreshes on the next run.",
      blocked: needUser || (env.GITHUB_TOKEN ? null : { why: "GITHUB_TOKEN is not available", hint: "Run it through the GitHub Actions workflow, or export GITHUB_TOKEN locally." }),
      run: async () => {
        const [stats, last365] = await Promise.all([fetchStats(user, env.GITHUB_TOKEN), fetchTotal(user)]);
        return renderCareerCard(stats, last365);
      },
    },
    {
      id: "range", ...CARD_SPECS.range, enabled: p.stats.range.enabled, hint: "GitHub did not answer. The card refreshes on the next run.",
      blocked: needUser,
      run: async () => renderRangeCard(await fetchGrid(user)),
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

export async function generateCards({ out = "dist", only = null, prev = null, env = process.env, profile = resolveProfile({ env }), log = console.log } = {}) {
  applyTheme(profile.theme);
  const outDir = resolve(out);
  await mkdir(outDir, { recursive: true });
  const results = [];
  for (const c of plan(profile, env)) {
    if (only && !only.includes(c.id)) continue;
    const dest = join(outDir, c.file);
    let status, detail = "";
    if (!c.enabled) {
      status = "disabled"; detail = "disabled in config";
    } else if (c.blocked) {
      await writeFile(dest, await statusSvg(c, "unconfigured", c.blocked.message || "Setup needed", c.blocked.hint));
      status = "unconfigured"; detail = c.blocked.why;
    } else {
      try {
        await writeFile(dest, await c.run());
        status = "ok";
      } catch (err) {
        detail = describeError(err);
        const old = prev && join(resolve(prev), c.file);
        const reusable = old && existsSync(old) && !(await readFile(old, "utf8")).includes(MARK);
        if (reusable) {
          await writeFile(dest, await readFile(old));
          status = "stale"; detail += " (kept the previous card)";
        } else {
          await writeFile(dest, await statusSvg(c, "unavailable", err.rateLimited ? "Rate limit reached" : err.soft ? "No data yet" : "Data source unreachable"));
          status = "failed";
        }
        log(`::warning title=${c.id} card::${detail}`);
      }
    }
    results.push({ id: c.id, file: c.file, status, detail });
    log(`${c.id.padEnd(8)} ${status}${detail ? ` - ${detail}` : ""}`);
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const profile = resolveProfile();
  console.log(`user: ${profile.username ? `${profile.username} (from ${profile.usernameSource})` : "not set"}`);
  const results = await generateCards(opts);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map((r) => `| ${r.id} | ${r.status} | ${r.detail || ""} |`).join("\n");
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Profile cards\n\n| card | status | note |\n| --- | --- | --- |\n${rows}\n`);
  }
}
