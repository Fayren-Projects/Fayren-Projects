// Pre-publish gate for the "Profile cards" workflow:   node tools/verify-dist.mjs [dist]
// Runs after the cards are generated and before dist/ is published to the `output` branch. Exit code 1 means
// "do not publish". It checks that
//   * every enabled card exists and is a well-formed SVG (no NaN/undefined text, no script)
//   * rank, career and range are real cards, never "no signal" placeholders, and are not older than 12 hours
//   * status.json is valid and consistent with the files, and a fresh/unchanged contribution card carries proof that this run
//     verified the account and the token scope (status.json "source")
//   * no secret (CONTRIBUTIONS_TOKEN, Spotify values, GitHub token formats) is present in any published file
import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CRITICAL, MARK, STALE_LIMIT_HOURS, STALE_LIMIT_MS, STATUS_FILE } from "../.github/scripts/generate-cards.mjs";
import { resolveProfile } from "../lib/profile.mjs";
import { CARD_SPECS } from "../lib/status-card.mjs";

const TOKEN_FORMATS = [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, /\bgithub_pat_[A-Za-z0-9_]{20,}\b/];
const OK_STATES = new Set(["fresh", "unchanged", "stale"]);

export async function verifyDist({ dir = "dist", profile = resolveProfile(), env = process.env, now = new Date() } = {}) {
  const root = resolve(dir);
  const errors = [];
  const err = (m) => errors.push(m);
  if (!existsSync(root)) return [`${dir}/ does not exist`];

  let status = null;
  try { status = JSON.parse(await readFile(join(root, STATUS_FILE), "utf8")); } catch { err(`${STATUS_FILE} is missing or not valid JSON`); }
  if (status && (status.schema !== 1 || typeof status.cards !== "object" || !status.cards)) { err(`${STATUS_FILE} has an unexpected shape`); status = null; }

  // A card that claims fresh data must come from a run that verified the account and the read:user scope.
  const claimsFresh = status && ["rank", "career", "range"].some((id) => ["fresh", "unchanged"].includes(status.cards[id]?.status));
  if (claimsFresh) {
    const src = status.source, win = src?.window, iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!src || src.accountVerified !== true || src.tokenScopeVerified !== true) err(`${STATUS_FILE} does not prove that the account and the token scope were verified`);
    else if (!win || !iso.test(win.from) || !iso.test(win.to) || win.from > win.to) err(`${STATUS_FILE} has no valid data window`);
  }

  const enabled = { rank: profile.stats.rank.enabled, career: profile.stats.career.enabled, range: profile.stats.range.enabled, views: profile.stats.views.enabled, spotify: profile.spotify.enabled };
  for (const [id, spec] of Object.entries(CARD_SPECS)) {
    if (!enabled[id]) continue;
    const file = join(root, spec.file);
    if (!existsSync(file)) { err(`${spec.file} is missing`); continue; }
    const text = await readFile(file, "utf8");
    const body = text.replace(MARK, "").trim();
    if (!/^<svg[\s>]/.test(body) || !body.endsWith("</svg>") || !body.includes('xmlns="http://www.w3.org/2000/svg"')) err(`${spec.file} is not a complete SVG`);
    if (Buffer.byteLength(text) > 600 * 1024) err(`${spec.file} is larger than 600 KB`);
    if (/<script|<foreignObject/i.test(body)) err(`${spec.file} contains script or foreignObject`);
    if (/>\s*(NaN|undefined|null|Infinity|-Infinity)\s*</.test(body.replace(/<style>[\s\S]*?<\/style>/, ""))) err(`${spec.file} draws NaN/undefined`);

    const st = status?.cards?.[id];
    if (status && !st) err(`${STATUS_FILE} has no entry for ${id}`);
    if (!CRITICAL.has(id)) continue;
    if (text.includes(MARK) && st?.status !== "unconfigured") err(`${spec.file} is a placeholder card, not data`);
    if (st && st.status !== "unconfigured") {
      if (!OK_STATES.has(st.status)) err(`${id} state is "${st.status}", which must not be published`);
      if (st.status === "stale") {
        const t = Date.parse(st.lastFreshAt);
        if (!Number.isFinite(t) || now.getTime() - t > STALE_LIMIT_MS) err(`${id} data is older than ${STALE_LIMIT_HOURS} h (or its age is unknown)`);
      }
    }
  }

  // secret scan over everything that would be published
  const secrets = [env.CONTRIBUTIONS_TOKEN, env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET, env.SPOTIFY_REFRESH_TOKEN].map((v) => String(v ?? "").trim()).filter((v) => v.length >= 8);
  const walk = async (d) => {
    for (const name of await readdir(d)) {
      const p = join(d, name);
      if ((await stat(p)).isDirectory()) { await walk(p); continue; }
      if (/\.(png|webp|jpe?g|woff2?)$/.test(name)) continue;
      const s = await readFile(p, "utf8");
      if (secrets.some((v) => s.includes(v)) || TOKEN_FORMATS.some((re) => re.test(s))) err(`${p.slice(root.length + 1)} contains a secret or token`);
    }
  };
  await walk(root);
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] || "dist";
  const errors = await verifyDist({ dir });
  for (const e of errors) console.log(`::error title=Cards not published::${e}`);
  console.log(errors.length ? `\n${errors.length} problem(s): nothing will be published.` : `dist/ verified: ${Object.keys(CARD_SPECS).length} cards checked, no secrets found.`);
  process.exit(errors.length ? 1 : 0);
}
