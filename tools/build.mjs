// Builds every static asset and the README from config/profile.mjs + characters/data/characters.json.
//   node tools/build.mjs        (or: npm run build)
// Output: assets/*.svg, assets/social/*.svg, assets/fallback/*.svg, README.md
// No network, no installs: fonts and icons are read from lib/fonts and assets/icons.
// The username comes from config, PROFILE_USER, or (inside GitHub Actions) the repository owner.
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCharacters, validateCharacters } from "../lib/characters.mjs";
import { applyTheme } from "../lib/nikke.mjs";
import { resolveProfile, validateConfig } from "../lib/profile.mjs";
import { CARD_SPECS, renderStatusButton, renderStatusCard } from "../lib/status-card.mjs";
import { makeUi } from "../lib/ui.mjs";
import * as panels from "./panels.mjs";
import { renderReadme } from "./readme.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = join(ROOT, "assets");
const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(1)} KB`;

const p = resolveProfile();
const chars = loadCharacters(ROOT);

// ---- validate first: configuration errors stop the build with a readable list ----
const cv = validateConfig(undefined, { knownSlugs: new Set(chars.list.map((c) => c.slug)) });
const dv = validateCharacters(chars);
for (const w of cv.warnings) console.warn(`! config: ${w}`);
if (cv.errors.length || dv.length) {
  for (const e of cv.errors) console.error(`x config: ${e}`);
  for (const e of dv) console.error(`x characters: ${e}`);
  process.exit(1);
}

applyTheme(p.theme);
const ui = makeUi({ root: ROOT, chars });
const ctx = { p, ui, chars, root: ROOT };

await mkdir(join(ASSETS, "social"), { recursive: true });
await mkdir(join(ASSETS, "fallback"), { recursive: true });
const written = [];
const put = async (rel, svg) => { await writeFile(join(ASSETS, rel), svg); written.push([`assets/${rel}`, kb(svg)]); };

// ---- static panels ----
await put("hero.svg", await panels.hero(ctx));
await put("abilities.svg", await panels.abilities(ctx));
await put("arsenal.svg", await panels.arsenal(ctx));
await put("missions.svg", await panels.missions(ctx));
await put("divider.svg", await panels.divider(ctx));
await put("footer.svg", await panels.footer(ctx));
// Transparent 1x1 spacer: it was the gap between the social buttons; the README no longer uses it, the file is kept.
await put("spacer.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"><title></title></svg>\n');

// ---- link buttons: INSTAGRAM, TIKTOK and DISCORD (the README no longer shows them; the files and `social` config are kept) ----
const keep = new Set();
let n = 1;
for (const l of p.links) {
  await put(`social/${l.key}.svg`, await panels.socialButton(ctx, l.key, n++));
  keep.add(`${l.key}.svg`);
}
for (const f of await readdir(join(ASSETS, "social"))) if (!keep.has(f)) await rm(join(ASSETS, "social", f));

// ---- placeholder cards: what the README shows for live cards until the workflow has run ----
const hints = {
  rank: "Set profile.githubUsername, run npm run build, then run the workflow.",
  career: "Set profile.githubUsername, run npm run build, then run the workflow.",
  range: "Set profile.githubUsername, run npm run build, then run the workflow.",
  views: "",
  spotify: "Add the three SPOTIFY_* repository secrets in GitHub (INSTALLATION.md, section F).",
};
for (const [id, s] of Object.entries(CARD_SPECS)) {
  const svg = s.button
    ? await renderStatusButton({ title: s.title, state: "unconfigured", message: "Run the workflow" })
    : await renderStatusCard({ W: s.W, H: s.H, title: s.title, state: "unconfigured", message: id === "spotify" ? "Spotify is not connected yet." : "Waiting for the first run.", hint: hints[id] });
  await put(`fallback/${s.file}`, svg);
}

// ---- remove files the previous layout generated ----
for (const old of ["linkedin.svg", "discord.svg", "killfeed.svg", "roster.svg", "database.svg"]) await rm(join(ASSETS, old), { force: true });

// ---- README ----
if (p.readme.generate) {
  const md = renderReadme(p, ctx);
  await writeFile(join(ROOT, "README.md"), md);
  written.push(["README.md", kb(md)]);
} else {
  console.log("README.md left untouched (readme.generate is false)");
}

for (const [f, size] of written) console.log(`${f.padEnd(34)} ${size}`);
for (const w of ui.warnings) console.warn(`! portrait: ${w}`);
console.log(`user: ${p.username ? `${p.username} (${p.usernameSource})` : "not set, README uses placeholder cards"}`);
console.log(`characters: ${chars.list.length}   built ${written.length} files`);
