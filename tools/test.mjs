// Self-test for the repository:  npm test   (node tools/test.mjs)
// Needs only Node (no npm packages, no network). Builds run inside temporary copies of the repo, so
// your working tree is never modified. Each check prints PASS, FAIL or SKIP; any FAIL gives exit code 1.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const results = [];
const SKIP = Symbol("skip");
async function check(name, fn) {
  try {
    const r = await fn();
    if (r && r[SKIP]) results.push(["SKIP", name, r[SKIP]]);
    else results.push(["PASS", name, typeof r === "string" ? r : ""]);
  } catch (err) {
    results.push(["FAIL", name, String(err.message || err).split("\n")[0]]);
  }
}
const skip = (why) => ({ [SKIP]: why });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// ---------- helpers ----------
const IGNORE = new Set([".git", "node_modules", "dist", "preview", "previous"]);
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (IGNORE.has(name)) continue;
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
const rel = (p) => relative(ROOT, p).split("\\").join("/");
const files = walk(ROOT);
const ext = (e) => files.filter((f) => f.endsWith(e));

const temps = [];

// ---------- no network ----------
// No test may reach an outside service. The real fetch is replaced here, and in every child process through NODE_OPTIONS,
// by a stub that records the attempt and fails at once. A test that needs an answer installs its own stub (withFetch, or a
// driver script inside the child process). The last check of the run fails if any attempt was recorded.
const NET_DIR = mkdtempSync(join(tmpdir(), "fayren-net-")), NET_LOG = join(NET_DIR, "attempts.log");
temps.push(NET_DIR);
const NET_STUB = `import{writeFileSync as w}from"node:fs";globalThis.fetch=async(u)=>{w(${JSON.stringify(NET_LOG)},String(u?.url??u).replace(/[?#].*/,"")+"\\n",{flag:"a"});throw new TypeError("fetch failed: the tests may not use the network")};`;
globalThis.fetch = async (u) => { writeFileSync(NET_LOG, `${String(u?.url ?? u).replace(/[?#].*/, "")}\n`, { flag: "a" }); throw new TypeError("fetch failed: the tests may not use the network"); };
process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, `--import=data:text/javascript,${encodeURIComponent(NET_STUB)}`].filter(Boolean).join(" ");
// keepUsername: false (default) puts the placeholder back in the copy, so the tests below that describe the
// "no username known yet" behaviour (fallback cards) and the ones that inject their own PROFILE_USER stay valid.
function copyRepo(keepUsername = false) {
  const dir = mkdtempSync(join(tmpdir(), "fayren-test-"));
  temps.push(dir);
  cpSync(ROOT, dir, { recursive: true, filter: (src) => !IGNORE.has(src.split(/[\\/]/).pop()) || src === ROOT });
  if (!keepUsername) {
    const f = join(dir, "config", "profile.mjs"), s = readFileSync(f, "utf8");
    assert(s.includes('githubUsername: "Fayren-Projects"'), "config username not found for the test copy");
    writeFileSync(f, s.replace('githubUsername: "Fayren-Projects"', 'githubUsername: "YOUR_GITHUB_USERNAME"'));
  }
  return dir;
}
function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  for (const k of ["PROFILE_USER", "GITHUB_REPOSITORY_OWNER", "GITHUB_STEP_SUMMARY", "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN", "GITHUB_TOKEN", "CONTRIBUTIONS_TOKEN"]) if (!(k in extra)) delete env[k];
  return env;
}
function run(cwd, script, args = [], env = {}) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, env: cleanEnv(env), encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const build = (cwd, env) => run(cwd, "tools/build.mjs", [], env);
const hashDir = (dir, sub) => {
  const h = createHash("sha256");
  for (const f of walk(join(dir, sub)).sort()) h.update(relative(dir, f)).update(readFileSync(f));
  return h.digest("hex");
};

// Minimal XML well-formedness checker (tags nest, attributes quoted, entities valid, ids unique).
export function xmlProblems(src) {
  const problems = [];
  let s = src.replace(/^\uFEFF/, "").replace(/<\?xml[\s\S]*?\?>/, "").replace(/<!--[\s\S]*?-->/g, "");
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  const stack = [], ids = new Set();
  let i = 0, roots = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    const text = s.slice(i, lt === -1 ? s.length : lt);
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(text)) { problems.push(`bare & near "${text.slice(0, 30).trim()}"`); break; }
    if (!stack.length && text.trim()) { problems.push("text outside the root element"); break; }
    if (lt === -1) break;
    if (s.startsWith("<![CDATA[", lt)) { const e = s.indexOf("]]>", lt); if (e < 0) { problems.push("unterminated CDATA"); break; } i = e + 3; continue; }
    tag.lastIndex = lt;
    const m = tag.exec(s);
    if (!m) { problems.push(`malformed tag at offset ${lt}: ${s.slice(lt, lt + 50)}`); break; }
    const [all, close, name, attrs, self] = m;
    if (close) {
      if (stack.pop() !== name) { problems.push(`unexpected </${name}>`); break; }
    } else {
      if (!stack.length) roots++;
      const names = [...attrs.matchAll(/([\w:.-]+)\s*=/g)].map((a) => a[1]);
      if (new Set(names).size !== names.length) problems.push(`duplicate attribute in <${name}>`);
      const id = attrs.match(/\sid\s*=\s*"([^"]*)"/)?.[1];
      if (id) { if (ids.has(id)) problems.push(`duplicate id "${id}"`); ids.add(id); }
      if (!self) stack.push(name);
    }
    i = lt + all.length;
  }
  if (stack.length) problems.push(`unclosed <${stack.at(-1)}>`);
  if (roots !== 1) problems.push(`expected 1 root element, found ${roots}`);
  return problems;
}
const checkSvgs = (dir) => {
  const bad = [];
  const list = walk(dir).filter((f) => f.endsWith(".svg"));
  for (const f of list) {
    const src = readFileSync(f, "utf8");
    const p = xmlProblems(src);
    if (!src.includes('xmlns="http://www.w3.org/2000/svg"')) p.push("missing SVG namespace");
    if (!/<title[\s>]/.test(src) && !/^icons\//.test(relative(dir, f).split("\\").join("/"))) p.push("missing <title>");
    if (p.length) bad.push(`${relative(dir, f)}: ${p[0]}`);
  }
  assert(!bad.length, bad.join("; "));
  return `${list.length} SVG files`;
};

// A tiny valid PNG (4:5 ratio) for the portrait tests.
function png(w, h, rgb = [200, 60, 70]) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from(rgb)))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- imports from the repo (after helpers so a broken module is reported as a failed check) ----------
const prof = await import("../lib/profile.mjs");
const charsLib = await import("../lib/characters.mjs");
const cfgModule = await import("../config/profile.mjs");

// =====================================================================================
// 1-2  configuration
await check("01 config validates (default config has no errors)", () => {
  const chars = charsLib.loadCharacters();
  const r = prof.validateConfig(undefined, { knownSlugs: new Set(chars.list.map((c) => c.slug)) });
  assert(!r.errors.length, r.errors.join("; "));
  return `${r.warnings.length} warning(s): placeholders only`;
});
await check("02 config validation rejects bad values", () => {
  const base = cfgModule.default;
  const bad = (patch) => prof.validateConfig({ ...base, ...patch }).errors.length > 0;
  assert(bad({ profile: { ...base.profile, githubUsername: "Fayren Projects" } }), "username with a space accepted");
  assert(bad({ profile: { ...base.profile, githubUsername: "-bad-" } }), "username starting with - accepted");
  assert(bad({ social: { ...base.social, instagram: "http://insecure.example" } }), "http:// link accepted");
  assert(bad({ social: { ...base.social, discord: "not a url" } }), "bad discord URL accepted");
  assert(!bad({ social: { instagram: "https://www.instagram.com/octo-cat", tiktok: "https://www.tiktok.com/@octo-cat", discord: "https://discord.gg/octo" } }), "valid social URLs rejected");
  assert(bad({ social: { ...base.social, tiktok: "http://www.tiktok.com/@x" } }), "http:// TikTok link accepted");
  assert(bad({ social: { instagram: "https://discord.gg/x", tiktok: "YOUR_TIKTOK_URL", discord: "YOUR_DISCORD_URL" } }), "a Discord URL accepted as Instagram");
  assert(bad({ social: { instagram: "https://www.instagram.com/x", tiktok: "https://www.instagram.com/x", discord: "YOUR_DISCORD_URL" } }), "duplicate / wrong-platform TikTok URL accepted");
  assert(!bad({ social: { instagram: "YOUR_INSTAGRAM_URL", tiktok: "YOUR_TIKTOK_URL", discord: "YOUR_DISCORD_URL" } }), "placeholder social URLs must only warn");
  assert(bad({ theme: { accent: "red" } }), "bad accent accepted");
  assert(bad({ brand: { ...base.brand, logo: "[/>]\u2192" } }), "non-ASCII logo accepted");
  assert(!bad({ profile: { ...base.profile, githubUsername: "octo-cat" } }), "valid username rejected");
  assert(prof.validateConfig(null).errors.length, "null config accepted");
});

await check("03 username resolution order and placeholder handling", () => {
  const r = (env, cfg) => prof.resolveProfile({ env, cfg });
  const cfg = (u) => ({ ...cfgModule.default, profile: { ...cfgModule.default.profile, githubUsername: u } });
  assert(r({}, cfg("YOUR_GITHUB_USERNAME")).username === null, "placeholder resolved to a username");
  assert(r({ GITHUB_REPOSITORY_OWNER: "octo-cat" }, cfg("YOUR_GITHUB_USERNAME")).username === "octo-cat", "repository owner not used");
  assert(r({ PROFILE_USER: "env-user", GITHUB_REPOSITORY_OWNER: "octo-cat" }, cfg("YOUR_GITHUB_USERNAME")).username === "env-user", "PROFILE_USER priority");
  assert(r({ PROFILE_USER: "env-user" }, cfg("cfg-user")).username === "cfg-user", "config priority");
  assert(r({ GITHUB_REPOSITORY_OWNER: "Fayren Projects" }, cfg("YOUR_GITHUB_USERNAME")).username === null, "invalid owner accepted");
  const p = r({}, cfg("octo-cat"));
  assert(p.cardUrl("rank.svg") === "https://raw.githubusercontent.com/octo-cat/octo-cat/output/rank.svg", "card URL");
});

// =====================================================================================
// 4-5  character database
await check("04 character database is structurally valid", () => {
  const c = charsLib.loadCharacters();
  const errs = charsLib.validateCharacters(c);
  assert(!errs.length, errs.slice(0, 3).join("; "));
  const keys = ["id", "name", "slug", "manufacturer", "squad", "class", "weaponType", "element", "rarity", "portrait", "description"];
  for (const ch of c.list) for (const k of keys) assert(k in ch, `${ch.slug} lacks field ${k}`);
  return `${c.list.length} entries, all ${keys.length} fields present (unknown = null)`;
});
await check("05 every default footer/capability/arsenal operator slug exists in the database", () => {
  const c = charsLib.loadCharacters();
  const p = prof.resolveProfile();
  const slugs = [...p.roster.footer, ...p.capabilities.map((x) => x.operator), ...p.skills.categories.map((x) => x.operator)].filter(Boolean);
  const missing = slugs.filter((s) => !c.bySlug.has(s));
  assert(!missing.length, `unknown: ${missing.join(", ")}`);
});

// =====================================================================================
// 6  JavaScript syntax, 7 missing dependencies
await check("06 JavaScript syntax (node --check on every .mjs)", () => {
  const list = ext(".mjs");
  for (const f of list) execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
  return `${list.length} files`;
});
await check("07 no missing dependencies (every import resolves, no npm packages needed)", () => {
  const list = ext(".mjs"), bad = [];
  for (const f of list) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|^import\s+["']([^"']+)["']/gm)) {
      const spec = m[1] || m[2] || m[3];
      if (spec.startsWith("node:")) continue;
      if (!spec.startsWith(".")) { bad.push(`${rel(f)} imports package "${spec}"`); continue; }
      if (!existsSync(resolve(dirname(f), spec))) bad.push(`${rel(f)} imports missing ${spec}`);
    }
  }
  assert(!bad.length, bad.slice(0, 3).join("; "));
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert(!pkg.dependencies && !pkg.devDependencies, "package.json declares dependencies");
  return `${list.length} files, node: built-ins and relative files only`;
});

// =====================================================================================
// 8  workflow YAML
await check("08 workflow YAML syntax and safety", () => {
  const f = join(ROOT, ".github/workflows/cards.yml");
  const src = readFileSync(f, "utf8");
  assert(!/\t/.test(src), "tab characters in YAML");
  for (const need of ["workflow_dispatch", "permissions:", "contents: write", "concurrency:", "node-version: 22", "cron:"]) assert(src.includes(need), `missing ${need}`);
  assert(!/pull_request_target/.test(src), "uses pull_request_target");
  assert(!/permissions:\s*write-all/.test(src), "write-all permissions");
  assert(!/secrets\.[A-Z_]+/.test(src.replace(/secrets\.(GITHUB_TOKEN|CONTRIBUTIONS_TOKEN|SPOTIFY_CLIENT_ID|SPOTIFY_CLIENT_SECRET|SPOTIFY_REFRESH_TOKEN)/g, "")), "unexpected secret name");
  for (const m of src.matchAll(/node\s+([\w./-]+\.mjs)/g)) assert(existsSync(join(ROOT, m[1])), `workflow runs missing script ${m[1]}`);
  const py = spawnSync("python3", ["-c", "import sys,yaml;d=yaml.safe_load(open(sys.argv[1]));assert 'jobs' in d;print('ok')", f], { encoding: "utf8" });
  if (py.status === 0) return "parsed with PyYAML + structural checks";
  return "structural checks only (PyYAML not available, so a full parse was not run)";
});

// =====================================================================================
// 9-12  builds in temporary copies
const T1 = copyRepo();
let first, firstHash;
await check("09 clean build succeeds (placeholder username) and is deterministic", () => {
  rmSync(join(T1, "assets"), { recursive: true, force: true }); // clean: nothing generated is carried over
  cpSync(join(ROOT, "assets", "icons"), join(T1, "assets", "icons"), { recursive: true });
  cpSync(join(ROOT, "assets", "hero-animation.webp"), join(T1, "assets", "hero-animation.webp")); // source files, not generated
  cpSync(join(ROOT, "assets", "logo-mark.svg"), join(T1, "assets", "logo-mark.svg"));
  cpSync(join(ROOT, "assets", "source"), join(T1, "assets", "source"), { recursive: true });
  rmSync(join(T1, "README.md"), { force: true });
  first = build(T1);
  assert(first.code === 0, first.out.split("\n").slice(-4).join(" | "));
  for (const f of ["hero", "abilities", "arsenal", "missions", "divider", "footer", "social/instagram", "social/tiktok", "social/discord", "spacer"]) assert(existsSync(join(T1, "assets", `${f}.svg`)), `assets/${f}.svg missing`);
  for (const f of ["roster", "database", "social/none"]) assert(!existsSync(join(T1, "assets", `${f}.svg`)), `assets/${f}.svg must not exist`);
  assert(existsSync(join(T1, "README.md")), "README.md not generated");
  firstHash = hashDir(T1, "assets") + createHash("sha256").update(readFileSync(join(T1, "README.md"))).digest("hex");
  const second = build(T1);
  assert(second.code === 0, "second build failed");
  const again = hashDir(T1, "assets") + createHash("sha256").update(readFileSync(join(T1, "README.md"))).digest("hex");
  assert(again === firstHash, "two builds produced different output");
  // The committed files are built with the real username from config/profile.mjs: rebuild a copy with it and compare.
  const TR = copyRepo(true);
  rmSync(join(TR, "README.md"), { force: true });
  assert(build(TR).code === 0, "build with the real config failed");
  const hashOf = (d) => hashDir(d, "assets") + createHash("sha256").update(readFileSync(join(d, "README.md"))).digest("hex");
  assert(hashOf(TR) === hashOf(ROOT), "committed assets/README differ from a fresh build of config/profile.mjs: run npm run build");
  assert(hashDir(T1, "assets") === hashDir(ROOT, "assets"), "static assets depend on the username (they must not)");
  return "output identical across runs and equal to the committed files (assets with and without a username are identical)";
});
await check("10 all generated SVGs are valid XML with title, namespace and unique ids", () => checkSvgs(join(T1, "assets")));
await check("11 README: every relative path exists; no placeholder-username URLs", () => {
  const md = readFileSync(join(T1, "README.md"), "utf8");
  const refs = [...md.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert(refs.length > 8, "too few references");
  const missing = refs.filter((r) => !existsSync(join(T1, r)));
  assert(!missing.length, `missing: ${missing.join(", ")}`);
  assert(!/YOUR_GITHUB_USERNAME/.test(md), "README contains the username placeholder");
  assert(!/raw\.githubusercontent\.com/.test(md), "README links to raw URLs although no username is known");
  return `${refs.length} relative references resolve (live cards use assets/fallback/ until a username exists)`;
});
await check("12 README live-card URLs use the configured username", () => {
  const T = copyRepo();
  const r = build(T, { PROFILE_USER: "octo-cat" });
  assert(r.code === 0, r.out.slice(-200));
  const md = readFileSync(join(T, "README.md"), "utf8");
  const urls = [...md.matchAll(/https:\/\/raw\.githubusercontent\.com\/[^"]+/g)].map((m) => m[0]);
  assert(urls.length >= 4, `expected 4+ live URLs, found ${urls.length}`);
  for (const u of urls) assert(u.startsWith("https://raw.githubusercontent.com/octo-cat/octo-cat/output/") && u.endsWith(".svg"), `unexpected URL ${u}`);
  assert(!/page_id=|visitor-badge/.test(md), "the README must not contain the visitor counter pixel any more");
  assert(!md.includes("vercel.app"), "README mentions a Vercel domain although none is configured");
  const rel2 = [...md.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]).filter((x) => !existsSync(join(T, x)));
  assert(!rel2.length, `missing ${rel2.join(", ")}`);
  return `${urls.length} URLs`;
});

// =====================================================================================
// 13-14  portraits
await check("13 portrait fallback: only the hero animation and the monogram source ship as images, every character avatar is a monogram", () => {
  const c = charsLib.loadCharacters();
  const withArt = c.list.filter((ch) => charsLib.portraitFor(ch, ROOT));
  assert(!withArt.length, `artwork found for ${withArt.map((x) => x.slug).join(", ")}`);
  for (const f of ["abilities", "arsenal", "missions", "footer"]) assert(!/<image href="data:image\/(png|webp|jpeg)/.test(readFileSync(join(T1, "assets", `${f}.svg`), "utf8")), `${f}.svg embeds a raster image`);
  const img = ext(".png").concat(ext(".webp"), ext(".jpg"), ext(".jpeg")).map(rel);
  assert(img.length === 2 && img.includes("assets/hero-animation.webp") && img.includes("assets/source/monogram-original.png"), `unexpected image files in repo: ${img.join(", ")}`);
});
await check("14 portrait support: synthetic PNG files are embedded on the operator avatars in a temp copy (wrong ratio only warns)", () => {
  const T = copyRepo();
  mkdirSync(join(T, "characters", "portraits"), { recursive: true });
  writeFileSync(join(T, "characters", "portraits", "scarlet.png"), png(40, 50));
  writeFileSync(join(T, "characters", "portraits", "crown.png"), png(100, 40)); // wrong ratio -> warning, still used
  writeFileSync(join(T, "characters", "portraits", "rapi.png"), png(40, 50));
  writeFileSync(join(T, "characters", "portraits", "rapunzel.png"), png(40, 50)); // a footer plate
  const r = build(T);
  assert(r.code === 0, r.out.slice(-200));
  const count = (f) => (readFileSync(join(T, "assets", f), "utf8").match(/<image href="data:image\/png;base64,/g) || []).length;
  assert(count("abilities.svg") === 2, "scarlet and crown portraits should be embedded in the capabilities panel");
  assert(count("arsenal.svg") === 1, "rapi portrait should be embedded in the arsenal panel");
  assert(count("hero.svg") === 0, "portraits must not appear in the hero");
  assert(count("footer.svg") === 0, "the footer must not draw character cards by default, even when a portrait exists");
  assert(/portrait: crown: 100x40 is not close to the 4:5/.test(r.out), "ratio warning missing");
  assert(!/portrait: (scarlet|rapi)/.test(r.out), "unexpected warning for a correct portrait");
  checkSvgs(join(T, "assets"));
  // the roster.footer option itself still works: listing a slug brings the plate (with its portrait) back
  const cf = join(T, "config", "profile.mjs");
  writeFileSync(cf, readFileSync(cf, "utf8").replace("footer: [],", 'footer: ["rapunzel"],'));
  assert(build(T).code === 0, "build with a footer plate failed");
  assert(count("footer.svg") === 1, "roster.footer: [rapunzel] should draw one plate with its portrait");
  return "3 portraits on avatars (never the hero), none in the footer by default, roster.footer still draws a plate when a slug is listed, ratio warning shown";
});

// =====================================================================================
// 15  optional Spotify
await check("15 Spotify panel is shown by default; without secrets it is a 'not configured' card, and it can still be switched off", async () => {
  const on = readFileSync(join(T1, "README.md"), "utf8");
  assert(on.includes("./assets/fallback/spotify.svg"), "README has no Spotify cell although Spotify is enabled (no username: placeholder card expected)");
  const ph = readFileSync(join(T1, "assets", "fallback", "spotify.svg"), "utf8");
  assert(ph.includes("NOT CONFIGURED") && /SPOTIFY_\*/.test(ph) && /not connected yet/i.test(ph), "placeholder card must say it is not configured and name the secrets");
  assert(!/error|broken|undefined|NaN/i.test(ph.replace(/<style>[\s\S]*?<\/style>/, "").replace(/data:[^"]+/g, "")), "placeholder card shows an error word");
  const T = copyRepo();
  assert(build(T, { PROFILE_USER: "octo-cat" }).code === 0, "build failed");
  assert(readFileSync(join(T, "README.md"), "utf8").includes("https://raw.githubusercontent.com/octo-cat/octo-cat/output/spotify.svg"), "README must point at the live Spotify card once a username is known");
  const out = join(T, "dist");
  let r = run(T, ".github/scripts/generate-cards.mjs", ["--out", out, "--only", "spotify"], { GITHUB_REPOSITORY_OWNER: "octo-cat" });
  assert(r.code === 0 && /spotify\s+unconfigured/.test(r.out), `expected unconfigured, got: ${r.out}`);
  const svg = readFileSync(join(out, "spotify.svg"), "utf8");
  assert(svg.includes("NOT CONFIGURED") && /not connected yet/i.test(svg) && !xmlProblems(svg.replace("<!--fayren:status-->", "")).length, "status card invalid");
  assert(!/SPOTIFY_[A-Z_]+=\S/.test(r.out), "secret printed");
  const cfgFile = join(T, "config", "profile.mjs");
  writeFileSync(cfgFile, readFileSync(cfgFile, "utf8").replace(/(spotify: \{\s*enabled: )true,/, "$1false,"));
  assert(build(T).code === 0, "build failed with Spotify disabled");
  assert(!/spotify/i.test(readFileSync(join(T, "README.md"), "utf8").replace(/Spotify is a trademark of Spotify AB/, "")), "README mentions Spotify while it is disabled");
  rmSync(out, { recursive: true, force: true });
  r = run(T, ".github/scripts/generate-cards.mjs", ["--out", out, "--only", "spotify"], { GITHUB_REPOSITORY_OWNER: "octo-cat" });
  assert(r.code === 0 && /spotify\s+disabled/.test(r.out), "disabled Spotify not reported");
  assert(!existsSync(join(out, "spotify.svg")), "spotify.svg written while disabled");
  return "enabled without secrets: visible 'not configured' card, exit 0; enabled:false still removes it";
});

// =====================================================================================
// 16  every card renderer, from synthetic data
await check("16 live-card renderers produce valid SVG from synthetic data", async () => {
  const { renderRankCard } = await import("../.github/scripts/rank-card.mjs");
  const { renderViewsCard } = await import("../.github/scripts/views-card.mjs");
  const { renderSpotifyCard } = await import("../.github/scripts/spotify-card.mjs");
  const { renderRangeCard } = await import("../.github/scripts/range-card.mjs");
  const { renderCareerCard } = await import("../.github/scripts/career-card.mjs");
  const days = Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), contributionCount: i % 7 === 0 ? 0 : (i * 7) % 11 }));
  const cells = days.slice(-365).map((d, i) => ({ date: d.date, row: i % 7, col: Math.floor(i / 7), level: d.contributionCount ? 1 + (d.contributionCount % 4) : 0 }));
  const cards = {
    rank: await renderRankCard(321),
    "rank-zero": await renderRankCard(0),
    "rank-max": await renderRankCard(5000),
    views: await renderViewsCard(1234),
    spotify: await renderSpotifyCard({ nowPlaying: true, tracks: [{ title: "Sample <track> & more", artist: "Sample artist", art: null, playedAt: null, progressMs: 1000, durationMs: 200000 }, { title: "Second", artist: "B", art: null, playedAt: new Date().toISOString() }] }, { utcOffsetHours: 7 }),
    range: await renderRangeCard({ cells, total: 999 }),
    career: await renderCareerCard({ createdAt: "2025-01-01T00:00:00Z", days, stars: 3, languages: [{ name: "JavaScript", color: "#f1e05a", pct: 70 }, { name: "CSS", color: "#563d7c", pct: 30 }], commits: 100, prs: 5, issues: 2, contributedTo: 4 }, 321),
  };
  for (const [k, svg] of Object.entries(cards)) {
    const p = xmlProblems(svg);
    assert(!p.length, `${k}: ${p[0]}`);
    assert(/<title[\s>]/.test(svg) && /<desc[\s>]|aria-label/.test(svg), `${k}: missing accessible text`);
    assert(/prefers-reduced-motion/.test(svg), `${k}: no reduced-motion block`);
    assert(Buffer.byteLength(svg) < 600 * 1024, `${k}: larger than 600 KB (${(Buffer.byteLength(svg) / 1024).toFixed(0)} KB)`);
  }
  return `${Object.keys(cards).length} cards, all well-formed with title/desc and reduced-motion`;
});

// =====================================================================================
// 17  fallbacks: rate limits, 404, network errors, stale reuse
await check("17 cards degrade gracefully: rate limit, unknown user, bad response, network error, previous-card reuse", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const base = prof.resolveProfile({ env: {}, cfg: { ...cfgModule.default, profile: { ...cfgModule.default.profile, githubUsername: "octo-cat" } } });
  const realFetch = globalThis.fetch;
  const dir = mkdtempSync(join(tmpdir(), "fayren-cards-")); temps.push(dir);
  const logs = [];
  const env = { CONTRIBUTIONS_TOKEN: "tok-AAAA1111BBBB2222" };
  const go = (stub, extra = {}) => { globalThis.fetch = stub; return generateCards({ out: join(dir, "o"), only: ["rank", "views"], profile: base, env, log: (l) => logs.push(l), ...extra }); };
  try {
    const rate = await go(async () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } }));
    assert(rate.every((r) => r.status === "failed" && /rate limit/i.test(r.detail)), `rate limit: ${JSON.stringify(rate)}`);
    assert(readFileSync(join(dir, "o", "rank.svg"), "utf8").includes("Rate limit reached"), "rate-limit card text");
    const nf = await go(async () => new Response("", { status: 404 }));
    assert(nf.every((r) => r.status === "failed" && /not found/i.test(r.detail)), "404 not reported as unknown user");
    const html = await go(async () => new Response("<html>layout changed</html>", { status: 200 }));
    assert(html.every((r) => r.status === "failed"), "unparseable response not treated as failure");
    // previous card reuse: only while the data is younger than 12 hours (details: test 49)
    const prev = join(dir, "prev"); mkdirSync(prev);
    writeFileSync(join(prev, "rank.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><title>old</title></svg>');
    writeFileSync(join(prev, "status.json"), JSON.stringify({ schema: 1, cards: { rank: { status: "fresh", lastFreshAt: new Date(Date.now() - 3600e3).toISOString() } } }));
    const stale = await go(async () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } }), { prev });
    assert(stale.find((r) => r.id === "rank").status === "stale", "previous rank card not reused");
    assert(stale.find((r) => r.id === "views").status === "failed", "missing previous card should give a status card");
    assert(readFileSync(join(dir, "o", "rank.svg"), "utf8").includes("<title>old</title>"), "stale card not copied");
    assert(logs.some((l) => l.startsWith("::warning")), "no ::warning:: annotations");
    // network error (retries use small back-off; one card only)
    const net = await go(async () => { throw new TypeError("fetch failed"); }, { only: ["views"] });
    assert(net[0].status === "failed" && /network error/.test(net[0].detail), "network error not handled");
    // no secret/URL leakage in messages
    assert(!logs.some((l) => /https?:\/\//.test(l)), "log lines contain URLs");
    assert(!logs.some((l) => l.includes(env.CONTRIBUTIONS_TOKEN)), "log lines contain the token");
  } finally { globalThis.fetch = realFetch; }
  return "rate limit, 404, bad response, network error all end in a status card or the previous card (younger than 12 h)";
});

await check("18 Spotify error handling: expired refresh token and API failure", async () => {
  const { fetchTracks } = await import("../.github/scripts/spotify-card.mjs");
  const realFetch = globalThis.fetch;
  const creds = { clientId: "id", clientSecret: "secret-value-123", refreshToken: "refresh-value-456" };
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    let err = await fetchTracks(creds).catch((e) => e);
    assert(/expired or revoked/.test(err.message), `expired token message: ${err.message}`);
    assert(!/secret-value|refresh-value/.test(err.message), "secret leaked in error");
    globalThis.fetch = async (url) => String(url).includes("accounts.spotify.com") ? new Response(JSON.stringify({ access_token: "t" }), { status: 200 }) : new Response("", { status: 429, headers: { "retry-after": "0" } });
    err = await fetchTracks(creds).catch((e) => e);
    assert(err.rateLimited === true, "429 not flagged as rate limit");
    globalThis.fetch = async (url) => String(url).includes("accounts.spotify.com") ? new Response(JSON.stringify({ access_token: "t" }), { status: 200 }) : String(url).includes("currently-playing") ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ items: [] }), { status: 200 });
    const ok = await fetchTracks(creds);
    assert(ok.tracks.length === 0 && ok.nowPlaying === false, "empty history not handled");
  } finally { globalThis.fetch = realFetch; }
});

// =====================================================================================
// 19  secrets scan
await check("19 no secrets or credentials in the repository", () => {
  const patterns = [
    [/gh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"], [/github_pat_[A-Za-z0-9_]{30,}/, "GitHub PAT"], [/AKIA[0-9A-Z]{16}/, "AWS key"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"], [/xox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
    [/SPOTIFY_(CLIENT_SECRET|REFRESH_TOKEN|CLIENT_ID)\s*[=:]\s*["']?[A-Za-z0-9_-]{20,}/, "Spotify credential"],
    [/\b[0-9a-f]{32}\b/, "32-hex string (Spotify-style secret)"],
  ];
  const hits = [];
  for (const f of files) {
    if (/\.(woff|png|jpe?g|webp|zip)$/.test(f)) continue;
    if (/(^|\/)\.env/.test(rel(f))) hits.push(`${rel(f)}: env file`);
    const src = readFileSync(f, "utf8");
    for (const [re, what] of patterns) if (re.test(src)) hits.push(`${rel(f)}: ${what}`);
  }
  assert(!hits.length, hits.slice(0, 4).join("; "));
  return `${files.length} files scanned`;
});

// =====================================================================================
// 20  no hardcoded username anywhere in code / workflow
await check("20 no hardcoded GitHub username in scripts, workflow or docs examples", () => {
  const code = files.filter((f) => /\.(mjs|yml|json)$/.test(f) && !f.endsWith("characters.json"));
  const bad = [];
  for (const f of code) {
    const src = readFileSync(f, "utf8");
    if (/raw\.githubusercontent\.com\/(?!\$\{)[A-Za-z0-9-]+\//.test(src) && !f.endsWith("test.mjs")) bad.push(`${rel(f)}: literal raw URL`);
    if (/github\.com\/(?!users\/\$|\$|actions|crazy-max|settings|cli|orgs|anthropics)[A-Za-z0-9-]+\/[A-Za-z0-9-]+/.test(src) && f.endsWith(".yml")) bad.push(`${rel(f)}: literal repo URL`);
  }
  assert(!bad.length, bad.join("; "));
  // The username is set once, in config/profile.mjs (the README's live links are built from it). No script, workflow or doc repeats it.
  const u = cfgModule.default.profile.githubUsername;
  assert(u && !/^YOUR_/.test(u), "config/profile.mjs has no username, the committed README cannot link the live cards");
  const lit = files.filter((f) => /\.(mjs|yml|json|md)$/.test(f) && !/(config\/profile|tools\/test|README)\.(mjs|md)$/.test(rel(f)) && !f.endsWith("characters.json") && readFileSync(f, "utf8").includes(u));
  assert(!lit.length, `username repeated outside config/profile.mjs: ${lit.map(rel).join(", ")}`);
});

// =====================================================================================
// 21-34  Hero, Social Link, Combat Capabilities and Arsenal moved in; Roster and Character Database removed
const read = (dir, f) => readFileSync(join(dir, f), "utf8");
await check("21 social config: INSTAGRAM, TIKTOK, DISCORD stay in config/profile.mjs (validated, used by the Mission Log); the README shows no Social Links row", async () => {
  const cfg = cfgModule.default;
  assert(JSON.stringify(Object.keys(cfg.social)) === JSON.stringify(["instagram", "tiktok", "discord"]), `social keys: ${Object.keys(cfg.social).join(", ")}`);
  assert(JSON.stringify(Object.keys(prof.SOCIAL)) === JSON.stringify(["instagram", "tiktok", "discord"]), "SOCIAL must define instagram, tiktok, discord in this order");
  const social = readdirSync(join(T1, "assets", "social")).sort();
  assert(JSON.stringify(social) === JSON.stringify(["discord.svg", "instagram.svg", "tiktok.svg"]), `assets/social: ${social.join(", ")}`);
  const md = read(T1, "README.md");
  assert(!/assets\/social\/|spacer\.svg|views\.svg|visitor-badge|Visitors/i.test(md), "README still shows or references Social Links / Visitors");
  assert(!/add (your )?links?|none\.svg/i.test(md), "README still mentions Add Link");
  for (const f of walk(join(T1, "assets"))) if (f.endsWith(".svg")) assert(!/ADD LINKS?/i.test(readFileSync(f, "utf8")), `${rel(f)} still draws ADD LINK`);
  // the original button: 240x60, red 60px block, name at x=76 y=47 that ends before the arrow; all four the same size
  const { textWidth } = await import("../lib/metrics.mjs");
  for (const [k, name] of [["instagram", "INSTAGRAM"], ["tiktok", "TIKTOK"], ["discord", "DISCORD"]]) {
    const svg = read(T1, `assets/social/${k}.svg`);
    assert(/viewBox="0 0 240 60" width="240" height="60"/.test(svg), `${k} is not 240x60`);
    const fs = Number(svg.match(/<text class="d" x="76" y="47" font-size="([\d.]+)"/)[1]);
    assert(fs >= 12 && 76 + textWidth("d", name, fs, 2) <= 206, `${name} label runs into the arrow`);
    assert(svg.includes(`>${name}</text>`) && /COMMS \/\/ 0[123]/.test(svg), `${k} label/caption missing`);
  }
  assert(/<text class="d" x="76" y="47" font-size="19"/.test(read(T1, "assets/social/discord.svg")), "DISCORD label size changed");
  assert(/fill-rule="evenodd"/.test(read(T1, "assets/social/instagram.svg")) && !/>IG</.test(read(T1, "assets/social/instagram.svg")), "Instagram must be the drawn icon, not the old IG text");
  const views = read(T1, "assets/fallback/views.svg");
  assert(/viewBox="0 0 240 60"/.test(views) && />VISITORS</.test(views), "Visitors button must be 240x60 and labelled VISITORS");
  // URL validation: hosts, duplicates, https
  const v = (social) => prof.validateConfig({ ...cfg, social: { ...cfg.social, ...social } }).errors;
  assert(v({ instagram: "https://www.tiktok.com/@x" }).some((e) => /instagram/.test(e)), "a TikTok URL was accepted as Instagram");
  assert(v({ tiktok: "https://www.instagram.com/x" }).some((e) => /tiktok/.test(e)), "an Instagram URL was accepted as TikTok");
  assert(v({ discord: "http://discord.gg/x" }).some((e) => /https/.test(e)), "http accepted");
  assert(v({ instagram: "https://instagram.com/x", discord: "https://discord.gg/x" }).length === 0, "valid URLs rejected");
  // configured URLs are accepted by the build, but the README does not show them any more
  const T = copyRepo();
  const cfgFile = join(T, "config", "profile.mjs");
  writeFileSync(cfgFile, readFileSync(cfgFile, "utf8").replace("YOUR_INSTAGRAM_URL", "https://www.instagram.com/octo-cat").replace("YOUR_TIKTOK_URL", "https://www.tiktok.com/@octo-cat").replace("YOUR_DISCORD_URL", "https://discord.gg/octo-cat"));
  assert(build(T).code === 0, "build with real URLs failed");
  const m2 = read(T, "README.md");
  assert(!/instagram\.com|tiktok\.com|discord\.gg|assets\/social/.test(m2), "README shows social links after URLs are configured");
  assert(/INSTAGRAM · TIKTOK · DISCORD/.test(read(T, "assets/missions.svg")), "Mission Log COMMS no longer lists the configured links");
  for (const f of files.filter((x) => /\.(mjs|yml|json)$/.test(x) && !/characters\.json$|test\.mjs$/.test(x))) assert(!/instagram\.com\/|tiktok\.com\/|discord\.gg\//.test(readFileSync(f, "utf8")) || /^(config\/profile|lib\/profile)\.mjs$/.test(rel(f)), `${rel(f)} hardcodes a social URL`);
  const bad = copyRepo();
  const bf = join(bad, "config", "profile.mjs");
  writeFileSync(bf, readFileSync(bf, "utf8").replace("YOUR_INSTAGRAM_URL", "https://www.tiktok.com/@octo-cat"));
  assert(run(bad, "tools/validate.mjs").code !== 0, "validate must fail on a URL of the wrong platform");
  return "social config kept and validated, button files kept, Mission Log reads it; README shows no Social Links row";
});
await check("22 ROSTER and CHARACTER DATABASE are gone (panels, files, README, code, config)", () => {
  const all = walk(join(T1, "assets")).filter((f) => f.endsWith(".svg") && !f.includes("/icons/"));
  for (const f of all) {
    const src = readFileSync(f, "utf8");
    assert(!/ROSTER|STANDBY SQUAD|Character database|DATABASE<|ALL CHARACTERS|FEATURED \/\//.test(src), `${rel(f)} still draws a removed section`);
  }
  for (const f of ["assets/roster.svg", "assets/database.svg"]) assert(!existsSync(join(ROOT, f)), `${f} still exists`);
  const hero = read(T1, "assets/hero.svg");
  assert(!/>(RAPI|ANIS|NEON)</.test(hero) && !hero.includes('id="ps"'), "hero still draws the old standby squad plates");
  const md = read(T1, "README.md");
  assert(!/roster\.svg|database\.svg|Roster:|Character database index/i.test(md), "README still references roster/database");
  const code = files.filter((f) => /\.(mjs|yml)$/.test(f) && !f.endsWith("test.mjs")).map((f) => [rel(f), readFileSync(f, "utf8")]);
  for (const [f, src] of code) assert(!/\b(MANUFACTURERS|panels\.(roster|database)|p\.roster\.(featured|hero|database))\b/.test(src.replace(/for \(const old of \[[^\]]*\]\)/, "")), `${f} still references removed code`); // build.mjs may still delete stale roster.svg/database.svg left by older builds
  assert(!/export async function (roster|database)\b/.test(read(ROOT, "tools/panels.mjs")), "roster/database renderer still defined");
  const r = cfgModule.default.roster || {};
  assert(JSON.stringify(Object.keys(r)) === JSON.stringify(["footer"]), `config roster section must only keep the footer plates, has: ${Object.keys(r).join(", ")}`);
  return "no ROSTER/DATABASE panel, file, README line or renderer; the footer plates (old footer) are untouched";
});
await check("23 hero: monogram logo, status ONLINE, animated WebP embedded behind the logo", () => {
  const cfg = cfgModule.default;
  assert(cfg.brand.name === "Fayren Projects" && cfg.brand.signature === "Fayren", "brand identity changed");
  const hero = read(T1, "assets/hero.svg");
  assert(!/>F<\/text>/.test(hero), "the plain text F is still drawn instead of the monogram");
  assert(!hero.includes("[/&gt;]") && !/\[\/>\]/.test(hero), "old logo still present");
  assert(/<text class="d b2"[^>]*>ONLINE<\/text>/.test(hero) && !/COMMANDER ONLINE/.test(hero), "button status text wrong");
  const m = hero.match(/<image href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"/);
  assert(m, "animated WebP not embedded in the hero");
  const webp = Buffer.from(m[1], "base64");
  assert(webp.equals(readFileSync(join(ROOT, "assets", "hero-animation.webp"))), "embedded data differs from assets/hero-animation.webp");
  assert(webp.toString("ascii", 0, 4) === "RIFF" && webp.toString("ascii", 8, 12) === "WEBP", "not a WebP");
  assert(webp.includes("ANIM") && (webp.toString("latin1").match(/ANMF/g) || []).length > 1, "WebP is not animated");
  // draw order: the image comes before the logo, so the F sits on top of it
  assert(hero.indexOf("<image href=\"data:image/webp") < hero.indexOf("<path d=\"M", hero.indexOf("<image href=\"data:image/webp")), "animation must be drawn behind the logo");
  assert(!/<image[^>]*data:image\/webp[^>]*>/.test(read(T1, "assets/footer.svg")), "animation leaked into the footer");
  assert(!/COMMANDER ONLINE/.test(read(T1, "assets/footer.svg") + read(T1, "README.md")), "old status text elsewhere");
  return `animated WebP, ${(webp.length / 1024).toFixed(0)} KB, ${(webp.toString("latin1").match(/ANMF/g) || []).length} frames, behind the logo`;
});
await check("24 capabilities and arsenal: required content, five categories x three items, no status labels", () => {
  const p = prof.resolveProfile();
  assert(JSON.stringify(p.capabilities.map((c) => c.name)) === JSON.stringify(["Frontend Development", "Web Engineering", "UI Implementation", "Project Development"]), "capability names");
  assert(p.capabilities.every((c) => c.description && !prof.isPlaceholder(c.description)), "capability without description");
  const want = {
    FRONTEND: ["HTML", "CSS", "JavaScript"], CORE: ["TypeScript", "Python", "Node.js"], BACKEND: ["Supabase", "Firebase", "REST API"],
    DATA: ["PostgreSQL", "MySQL", "SQLite"], DEPLOYMENT: ["Git", "GitHub", "Cloudflare"],
  };
  assert(p.skills.categories.length === 5, "arsenal must have 5 categories");
  const svg = read(T1, "assets/arsenal.svg");
  const labels = { html: "HTML", css: "CSS", js: "JavaScript", ts: "TypeScript", nodejs: "Node.js", postgres: "PostgreSQL", mysql: "MySQL", git: "Git", firebase: "Firebase", cloudflare: "Cloudflare" };
  for (const c of p.skills.categories) {
    assert(c.items.length === 3, `${c.label} has ${c.items.length} items`);
    assert(JSON.stringify(c.items.map((i) => i.label || labels[i.id])) === JSON.stringify(want[c.label]), `${c.label}: ${c.items.map((i) => i.id).join(",")}`);
  }
  assert(JSON.stringify(p.skills.categories.map((c) => c.label)) === JSON.stringify(Object.keys(want)), "category order");
  assert(!/beginner|intermediate|advanced|learning|expert|\d+\s?%|level/i.test(svg.replace(/<style>[\s\S]*?<\/style>/, "").replace(/data:[^"]+/g, "")), "status/level label in the arsenal");
  assert(/<text[^>]*>15<\/text>/.test(svg), "ITEMS EQUIPPED should be 15");
  return "5 categories x 3 items, 15 equipped";
});
await check("25 character assignment: the 9 chosen characters fill the 4 capability and 5 arsenal slots once each, with valid database entries", () => {
  const c = charsLib.loadCharacters();
  const p = prof.resolveProfile();
  const slots = [...p.capabilities.map((x) => x.operator), ...p.skills.categories.map((x) => x.operator)];
  const want = ["rapi", "marciana", "label", "scarlet", "dorothy", "prika", "crown", "nayuta", "quency"];
  assert(p.capabilities.length === 4 && p.skills.categories.length === 5, "slot count changed");
  assert(JSON.stringify([...slots].sort()) === JSON.stringify([...want].sort()), `slots: ${slots.join(", ")}`);
  const names = { rapi: "Rapi", marciana: "Marciana", label: "Label", scarlet: "Scarlet", dorothy: "Dorothy", prika: "Prika", crown: "Crown", nayuta: "Nayuta", quency: "Quency" };
  for (const s of want) { const ch = c.get(s); assert(ch && ch.name === names[s] && ch.slug === s && ch.id === s, `database entry for ${s}`); }
  for (const s of ["label", "prika", "nayuta"]) { const ch = c.get(s); assert(ch.status === "sourced" && ch.sources.length && ch.rarity === "SSR", `${s} entry incomplete`); }
  const d = JSON.parse(readFileSync(join(ROOT, "characters", "data", "characters.json"), "utf8"));
  assert(d.characters.length === 143, `expected 143 characters, found ${d.characters.length}`);
  const tick = read(T1, "assets/divider.svg");
  for (const n of ["LABEL", "PRIKA", "NAYUTA"]) assert(tick.includes(n), `${n} missing from the divider ticker`);
  const abilities = read(T1, "assets/abilities.svg"), arsenal = read(T1, "assets/arsenal.svg");
  for (const s of p.capabilities.map((x) => x.operator)) assert(abilities.includes(`>${names[s].toUpperCase()}<`), `${s} not drawn in capabilities`);
  for (const s of p.skills.categories.map((x) => x.operator)) assert(arsenal.includes(`>${names[s].toUpperCase()}<`), `${s} not drawn in arsenal`);
  return `slots: ${slots.join(", ")}`;
});
await check("26 every Arsenal item has a real icon file (no monogram fallback)", () => {
  const p = prof.resolveProfile();
  const items = p.skills.categories.flatMap((c) => c.items);
  assert(items.length === 15, `${items.length} items`);
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
  const missing = items.filter((i) => !existsSync(join(ROOT, "assets", "icons", `${norm(i.id)}.svg`)));
  assert(!missing.length, `no icon file for: ${missing.map((i) => i.id).join(", ")}`);
  for (const f of ["python", "supabase", "restapi", "sqlite", "github"]) {
    const svg = readFileSync(join(ROOT, "assets", "icons", `${f}.svg`), "utf8");
    assert(!xmlProblems(svg).length && /viewBox="0 0 256 256"/.test(svg) && /<path /.test(svg), `${f}.svg invalid`);
  }
  return "15/15 items use icon files";
});

await check("27 hero logo is the traced monogram from assets/logo-mark.svg, scaled uniformly and fully local", () => {
  const mark = read(T1, "assets/logo-mark.svg");
  const d = mark.match(/<path[^>]* d="([^"]+)"/)[1];
  const [vw, vh] = mark.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  assert(Math.abs(vw / vh - 891.4 / 670.3) < 0.001, "monogram ratio changed");
  assert((d.match(/M/g) || []).length === 3 && !/[acqst]/i.test(d.replace(/[MZ]/g, "")), "monogram must be three straight-edged pieces");
  const hero = read(T1, "assets/hero.svg");
  const m = hero.match(/<path d="([^"]+)" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)" fill="#fff(?:fff)?"/i);
  assert(m && m[1] === d, "hero does not draw the monogram path in white");
  const w = vw * Number(m[4]);
  assert(Math.abs(w - 88 * 1.06) < 0.2 && Math.abs(Number(m[2]) + w / 2 - 940) < 0.2, "monogram is not centred in the logo slot");
  assert(!/<(image|use)[^>]*href="(https?:)?\/\//.test(hero), "hero loads an external resource");
  assert(!/(https?:)?\/\/[^"' )]+\.(png|svg|jpe?g|webp)/.test(mark), "logo references an external file");
  return `monogram ${w.toFixed(0)}px wide, ratio ${(vw / vh).toFixed(3)}`;
});
await check("28 hero: ID label, ONLINE indicator, its dot and the barcode are gone; emblem and DEPLOY stay centred inside the panel", () => {
  const hero = read(T1, "assets/hero.svg");
  assert(!/ID \/\//.test(hero) && !/YOUR GITHUB/.test(hero), "ID label still in the hero");
  assert(!/class="[^"]*blink/.test(hero) && !/@keyframes blink/.test(hero), "blinking indicator or its animation is still there");
  assert((hero.match(/>ONLINE</g) || []).length === 1 && /<text class="d b2"[^>]*>ONLINE<\/text>/.test(hero), "ONLINE text outside the DEPLOY button animation");
  assert(!/<g fill="#[0-9a-f]{6}" opacity="0\.45">/.test(hero), "barcode is still in the hero");
  const btn = hero.match(/<g transform="translate\(([\d.]+) (\d+)\)">\s*<path class="bbg" d="[^"]*"/);
  assert(btn, "DEPLOY button not found");
  const bx = Number(btn[1]) + 106, by = Number(btn[2]);
  assert(Math.abs(bx - 940) < 0.5, "DEPLOY is not centred under the emblem");
  assert(Number(btn[1]) > 700 && Number(btn[1]) + 212 < 1190 && by + 47 < 355, "DEPLOY leaves the panel or touches the bottom bar");
  return `emblem/DEPLOY centred at x=${bx}`;
});
await check("29 hero shows INDEPENDENT DEVELOPER, CLASS PROMPT ENGINEER, SQUAD FOUN, SECTOR WEB DEVELOPMENT", () => {
  const hero = read(T1, "assets/hero.svg");
  for (const t of ["INDEPENDENT DEVELOPER", "PROMPT ENGINEER", "FOUN", "WEB DEVELOPMENT", "CLASS", "SQUAD", "SECTOR"]) assert(hero.includes(`>${t}<`) || hero.includes(`${t}</`), `hero lacks ${t}`);
  assert(!/YOUR_|YOUR FOCUS AREA|YOUR TITLE/.test(hero), "hero still shows a placeholder");
  return "4 requested values drawn";
});
await check("30 hero monogram is WHITE and is the shipped monogram (compared with the original image)", async () => {
  const hero = read(T1, "assets/hero.svg");
  const mark = read(T1, "assets/logo-mark.svg");
  const d = mark.match(/<path[^>]* d="([^"]+)"/)[1];
  assert(/<path[^>]*fill="#fff(fff)?"/i.test(mark), "logo-mark.svg must be white");
  const draw = hero.match(new RegExp(`<path d="${d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*fill="(#[0-9a-fA-F]+)"`));
  assert(draw && /^#f{3}(f{3})?$/i.test(draw[1]), `hero draws the monogram in ${draw?.[1]}, expected white`);
  // fidelity: rasterise the path and compare with the original PNG (white pixels), intersection over union
  const { inflateSync } = await import("node:zlib");
  const buf = readFileSync(join(ROOT, "assets", "source", "monogram-original.png"));
  let o = 8, W = 0, H = 0, ct = 0; const idat = [];
  while (o < buf.length) { const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8); if (type === "IHDR") { W = buf.readUInt32BE(o + 8); H = buf.readUInt32BE(o + 12); ct = buf[o + 17]; } if (type === "IDAT") idat.push(buf.subarray(o + 8, o + 8 + len)); o += 12 + len; }
  const bpp = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct]; assert(bpp, `unsupported PNG type ${ct}`);
  const raw = inflateSync(Buffer.concat(idat)), stride = W * bpp, px = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      const pr = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (() => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; })();
      px[y * stride + x] = (line[x] + pr) & 255;
    }
  }
  const lit = (x, y) => px[y * stride + x * bpp] > 128;
  let x0 = W, y0 = H; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lit(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); }
  const polys = d.split("M").filter(Boolean).map((p) => { const n = p.replace(/Z/gi, " ").trim().split(/[\s,]+/).map(Number); const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]); return pts; });
  const inside = (x, y) => polys.some((pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > y) !== (pts[j][1] > y) && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; });
  let inter = 0, uni = 0;
  for (let y = 0; y < 671; y += 2) for (let x = 0; x < 892; x += 2) { const a = inside(x + 1.5, y + 1.5), b = x0 + x + 1 < W && y0 + y + 1 < H && lit(x0 + x + 1, y0 + y + 1); if (a && b) inter++; if (a || b) uni++; }
  const iou = inter / uni;
  assert(iou > 0.985, `monogram differs from the original image (IoU ${iou.toFixed(4)})`);
  return `white, IoU with the original image ${(iou * 100).toFixed(1)}%`;
});
await check("31 footer: MISSION COMPLETE, VICTORY and the signature FAYREN without [/>]; no character cards in the footer", () => {
  const f = read(T1, "assets/footer.svg");
  const cfg = cfgModule.default;
  assert(f.includes(`>${cfg.brand.signature.toUpperCase()}</text>`), "footer signature must be brand.signature only");
  assert(!f.includes("[/&gt;]") && !/\[\/>\]/.test(f), "the [/>] symbol is still in the footer");
  assert(/MISSION COMPLETE/.test(f) && />VICTORY</.test(f) && /THANKS FOR STOPPING BY/.test(f), "footer text changed");
  for (const n of ["RAPUNZEL", "HARRAN", "ISABEL", "ALICE", "LUDMILLA", "CINDERELLA"]) assert(!f.includes(`>${n}<`), `footer card ${n} is still drawn`);
  assert(!/id="pl[a-z0-9-]*"|class="plate/.test(f) && (cfg.roster.footer || []).length === 0, "footer still carries plate markup or config");
  return "footer signature FAYREN, no character cards";
});
await check("32 Mission Log lists a comms link only when its URL is really set (no URL configured = NO LINKS SET)", () => {
  const m = read(T1, "assets/missions.svg");
  assert(m.includes("NO LINKS SET") && !/INSTAGRAM|TIKTOK|DISCORD/.test(m), "Mission Log claims links that are not configured");
  const T = copyRepo();
  const cfgFile = join(T, "config", "profile.mjs");
  writeFileSync(cfgFile, readFileSync(cfgFile, "utf8").replace("YOUR_DISCORD_URL", "https://discord.gg/octo-cat"));
  assert(build(T).code === 0, "build failed");
  const m2 = read(T, "assets/missions.svg");
  assert(m2.includes(">DISCORD<") && !m2.includes("NO LINKS SET") && !/INSTAGRAM|TIKTOK/.test(m2), "Mission Log should list only DISCORD");
  return "NO LINKS SET until a URL exists, then only the configured platform";
});
await check("33 the VISITORS button is the original eye design with the moving pupil, in every state (live, not set, no data)", async () => {
  const { renderViewsCard } = await import("../.github/scripts/views-card.mjs");
  const { renderStatusButton } = await import("../lib/status-card.mjs");
  const live = await renderViewsCard(1234), unset = await renderStatusButton({ title: "VISITORS", state: "unconfigured" }), none = await renderStatusButton({ title: "VISITORS", state: "unavailable" });
  for (const [k, svg] of Object.entries({ live, unset, none })) {
    assert(!xmlProblems(svg.replace("<!--fayren:status-->", "")).length, `${k}: invalid SVG`);
    assert(/viewBox="0 0 240 60" width="240" height="60"/.test(svg) && />VISITORS</.test(svg), `${k}: not a 240x60 VISITORS button`);
    // the eye: white almond clipped, red iris + dark pupil inside the "look" group that glances left and right
    assert(svg.includes('<clipPath id="eye">') && /<g clip-path="url\(#eye\)"><g class="look"><circle cx="30" cy="30" r="6.5"[^>]*\/><circle cx="30" cy="30" r="2.6"/.test(svg), `${k}: eye/pupil missing`);
    assert(/\.look\{transform-origin:30px 30px;animation:look 4s ease-in-out infinite\}/.test(svg) && /@keyframes look\{0%,40%,100%\{transform:translateX\(0\)\}50%,60%\{transform:translateX\(-3px\)\}70%,80%\{transform:translateX\(3px\)\}\}/.test(svg), `${k}: pupil animation changed`);
    assert(!/COMMS \/\/ 04|class="go"/.test(svg), `${k}: still the link-button design`);
    assert(!/<(image|script|foreignObject)|href="https?:/.test(svg), `${k}: uses something GitHub does not render inside an image`);
    assert(/prefers-reduced-motion/.test(svg), `${k}: no reduced-motion block`);
  }
  assert(live.includes(">1,234<") && /VIEWS<\/tspan>/.test(live) && />LIVE</.test(live) && /<animate attributeName="x"/.test(live), "live: count, VIEWS, LIVE tag or shine missing");
  assert(/aria-label="1,234 profile views"/.test(live), "live: accessible name");
  for (const [k, svg] of Object.entries({ unset, none })) assert(!/>LIVE<|VIEWS</.test(svg) && !/>\d[\d,]*</.test(svg.replace(/<style>[\s\S]*?<\/style>/, "")), `${k}: fallback shows a count or LIVE tag`);
  assert(unset.includes(">NOT SET<") && none.includes(">NO DATA<"), "fallback words");
  // the README placeholder keeps working while nothing is configured
  const ph = read(T1, "assets/fallback/views.svg");
  assert(ph.includes(">NOT SET<") && ph.includes('class="look"'), "placeholder Visitors button must be the eye button");
  // a huge number must stay inside the button
  const big = await renderViewsCard(123456789);
  const fs = Number(big.match(/<text class="d" x="76" y="47" font-size="([\d.]+)"/)[1]);
  const { textWidth } = await import("../lib/metrics.mjs");
  assert(76 + textWidth("d", "123,456,789", fs, fs / 20) + 7 + textWidth("h6", "VIEWS", 13, 2) <= 226, "large count overflows the button");
  return "eye + moving pupil in live, NOT SET and NO DATA; count, VIEWS and LIVE only when live";
});
await check("34 Class, Squad and Sector each appear exactly once (hero only, not in the README), one consistent gap between them in every scenario", async () => {
  const hero = read(T1, "assets/hero.svg"), md = read(T1, "README.md");
  for (const t of ["CLASS", "SQUAD", "SECTOR", "PROMPT ENGINEER", "FOUN", "WEB DEVELOPMENT"]) assert((hero.match(new RegExp(`>${t}<`, "g")) || []).length === 1, `${t} is not drawn exactly once in the hero`);
  assert(!/Class<\/b>|Squad<\/b>|Sector<\/b>|PROMPT ENGINEER|WEB DEVELOPMENT/.test(md), "README repeats Class/Squad/Sector");
  const panels = await import("../tools/panels.mjs"), uiLib = await import("../lib/ui.mjs"), nk = await import("../lib/nikke.mjs"), { textWidth } = await import("../lib/metrics.mjs");
  const chars = charsLib.loadCharacters(), ui = uiLib.makeUi({ root: ROOT, chars });
  const LONG = ["SENIOR PROMPT ENGINEERING ARCHITECT", "THE FOUNDATION OF INDEPENDENT DEVELOPERS GUILD", "SOUTH TANGERANG, BANTEN, INDONESIA"];
  const cases = { current: [], short: ["DEV", "AB", "ID"], long: LONG, "short+long+short": ["DEV", LONG[1], "ID"], "long+short+long": [LONG[0], "FOUN", LONG[2]], wide: ["W".repeat(20), "W".repeat(20), "W".repeat(20)], "two columns": ["PROMPT ENGINEER", "", "JAKARTA, ID"] };
  const out = [];
  for (const [name, v] of Object.entries(cases)) {
    const c = cfgModule.default, pr = v.length ? { ...c.profile, title: v[0], organization: v[1], location: v[2] } : c.profile;
    const p = prof.resolveProfile({ env: {}, cfg: { ...c, profile: pr } });
    nk.applyTheme(p.theme);
    const svg = await panels.hero({ p, ui, chars, root: ROOT });
    assert(!xmlProblems(svg).length, `${name}: invalid SVG`);
    // every column: label and value share x; drawn end = wider of the two (font size and letter spacing as rendered)
    const cols = [...svg.matchAll(/<text class="h6" x="(\d+)" y="304" font-size="13" letter-spacing="3"[^>]*>(CLASS|SQUAD|SECTOR)<\/text><text class="h7" x="\1" y="329" font-size="([\d.]+)" letter-spacing="1"[^>]*>([^<]*)<\/text>/g)]
      .map((m) => ({ x: +m[1], label: m[2], fs: +m[3], text: m[4].replace(/&amp;/g, "&") }))
      .map((c2) => ({ ...c2, end: c2.x + Math.max(textWidth("h6", c2.label, 13, 3) - 3, textWidth("h7", c2.text, c2.fs, 1) - 1) }));
    assert(cols.length === (name === "two columns" ? 2 : 3), `${name}: expected ${name === "two columns" ? 2 : 3} columns, got ${cols.length}`);
    const gaps = cols.slice(1).map((c2, i) => c2.x - cols[i].end);
    assert(gaps.every((g) => Math.abs(g - 40) <= 1.5), `${name}: gaps ${gaps.map((g) => g.toFixed(1))} are not all 40`);
    const seps = [...svg.matchAll(/<line x1="(\d+)" x2="\1" y1="290" y2="334"/g)].map((m) => +m[1]);
    assert(seps.length === gaps.length && seps.every((s, i) => s > cols[i].end && s < cols[i + 1].x && Math.abs(s - cols[i + 1].x + 20) < 1), `${name}: separator not centred in the gap`);
    assert(cols[0].x === 64 && cols.at(-1).end <= 598, `${name}: ends at ${cols.at(-1).end.toFixed(1)} (limit 598, the red stripe)`);
    assert(cols.every((c2) => c2.fs >= 13 && c2.fs <= 21), `${name}: font size out of range`);
    if (name === "current") assert(cols.map((c2) => c2.fs).join() === "17,21,16.5", `font sizes of the current values changed: ${cols.map((c2) => c2.fs)}`);
    if (name === "short+long+short") assert(!cols[1].text.includes("…"), "a long value was shortened although room was free");
    out.push(`${name}: gaps ${gaps.map((g) => g.toFixed(0)).join("/")} end ${cols.at(-1).end.toFixed(0)}`);
  }
  return out.join("; ");
});

// =====================================================================================
// 35-38  Visitors / Spotify / Social finalisation
await check("35 Spotify goes live once the three secrets exist (stubbed Spotify API), and no secret reaches the output", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const base = prof.resolveProfile({ env: {}, cfg: { ...cfgModule.default, profile: { ...cfgModule.default.profile, githubUsername: "octo-cat" } } });
  assert(base.spotify.enabled === true, "Spotify must be enabled by default");
  const realFetch = globalThis.fetch;
  const dir = mkdtempSync(join(tmpdir(), "fayren-spotify-")); temps.push(dir);
  const env = { SPOTIFY_CLIENT_ID: "cid-AAAA1111", SPOTIFY_CLIENT_SECRET: "csec-BBBB2222", SPOTIFY_REFRESH_TOKEN: "rtok-CCCC3333" };
  const logs = [];
  const item = (name, artist, at) => ({ played_at: at, track: { name, artists: [{ name: artist }], duration_ms: 200000, album: { images: [] } } });
  try {
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("accounts.spotify.com")) return new Response(JSON.stringify({ access_token: "atok-DDDD4444" }), { status: 200 });
      if (u.includes("currently-playing")) return new Response(null, { status: 204 });
      if (u.includes("recently-played")) return new Response(JSON.stringify({ items: [item("Midnight Sortie", "Test Artist", new Date().toISOString()), item("Second Wave", "Other Artist", new Date(Date.now() - 36e5).toISOString())] }), { status: 200 });
      return new Response("", { status: 404 });
    };
    const res = await generateCards({ out: join(dir, "o"), only: ["spotify"], profile: base, env, log: (l) => logs.push(l) });
    assert(res[0].status === "fresh", `expected fresh, got ${JSON.stringify(res)}`);
    const svg = readFileSync(join(dir, "o", "spotify.svg"), "utf8");
    assert(svg.includes("Midnight Sortie") && svg.includes("Test Artist") && !svg.includes("NOT CONFIGURED"), "live card does not show the track data");
    assert(!xmlProblems(svg).length, "live card is not valid SVG");
    for (const v of [...Object.values(env), "atok-DDDD4444"]) assert(!svg.includes(v) && !logs.join("\n").includes(v), "a secret value leaked into the card or the log");
    // only one of the three secrets set -> still the visible 'not connected' card, never a crash
    const partial = await generateCards({ out: join(dir, "p"), only: ["spotify"], profile: base, env: { SPOTIFY_CLIENT_ID: "x" }, log: () => {} });
    assert(partial[0].status === "unconfigured" && readFileSync(join(dir, "p", "spotify.svg"), "utf8").includes("NOT CONFIGURED"), "partial secrets must give the not-configured card");
  } finally { globalThis.fetch = realFetch; }
  // the workflow passes the three secrets to the card step and nowhere else
  const wf = readFileSync(join(ROOT, ".github/workflows/cards.yml"), "utf8");
  for (const s of ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"]) assert(new RegExp(`${s}: \\$\\{\\{ secrets\\.${s} \\}\\}`).test(wf), `workflow does not pass ${s}`);
  return "unset: NOT CONFIGURED card; three secrets + stubbed API: real card; nothing leaked";
});
await check("36 README row and panels are GitHub-safe: only relative local files or the repo's own raw URLs, no scripts, no external images inside SVGs", () => {
  const md = readFileSync(join(T1, "README.md"), "utf8");
  assert(!/<script|<iframe|<style|javascript:|onerror=|onclick=/i.test(md), "README uses markup GitHub strips");
  const T = copyRepo();
  assert(build(T, { PROFILE_USER: "octo-cat" }).code === 0, "build failed");
  const live = readFileSync(join(T, "README.md"), "utf8");
  for (const m of live.matchAll(/<img src="(https?:[^"]+)"/g)) assert(/^https:\/\/raw\.githubusercontent\.com\/octo-cat\/octo-cat\/output\/[a-z]+\.svg$/.test(m[1]), `unexpected remote image ${m[1]}`);
  const bad = [];
  for (const f of walk(join(T, "assets")).filter((x) => x.endsWith(".svg") && !x.includes(`${"/"}icons${"/"}`))) {
    const s = readFileSync(f, "utf8").replace(/data:[^"')]+/g, "data:");
    if (/<script|<foreignObject|<iframe/i.test(s)) bad.push(`${rel(f)}: script/foreignObject`);
    if (/(href|src)=["']https?:/i.test(s) || /url\(["']?https?:/i.test(s)) bad.push(`${rel(f)}: external resource`);
    if (/@import/.test(s)) bad.push(`${rel(f)}: @import`);
  }
  assert(!bad.length, bad.join("; "));
  return "no script, no external resource inside any generated SVG";
});
await check("37 Social Link config: the three URLs live only in config/profile.mjs; the README never links them, set or not", () => {
  const cfg = readFileSync(join(ROOT, "config", "profile.mjs"), "utf8");
  assert(/instagram: "YOUR_INSTAGRAM_URL"/.test(cfg) && /tiktok: "YOUR_TIKTOK_URL"/.test(cfg) && /discord: "YOUR_DISCORD_URL"/.test(cfg), "social placeholders missing from the config");
  const T = copyRepo();
  const f = join(T, "config", "profile.mjs");
  writeFileSync(f, readFileSync(f, "utf8").replace("YOUR_INSTAGRAM_URL", "https://www.instagram.com/octo-cat").replace("YOUR_TIKTOK_URL", "").replace("YOUR_DISCORD_URL", "https://discord.gg/octo"));
  const r = build(T);
  assert(r.code === 0, r.out.slice(-300));
  const m2 = read(T, "README.md");
  assert(!/<a href="https:\/\/(www\.instagram|discord)/.test(m2) && !/assets\/social/.test(m2), "a social URL or button leaked into the README");
  assert(existsSync(join(T, "assets", "social", "tiktok.svg")), "TikTok button file missing");
  return "only config/profile.mjs holds URLs; the README never links them";
});
await check("38 no secrets or tokens in any generated or shipped file (README, SVGs, config, workflow)", () => {
  const hits = [];
  for (const f of files) {
    if (/\.(woff|png|jpe?g|webp|zip)$/.test(f) || f.endsWith("test.mjs")) continue; // test.mjs holds obvious dummy values
    const s = readFileSync(f, "utf8").replace(/data:[^"')]+/g, "data:"); // embedded fonts/images are base64, not credentials
    if (/(SPOTIFY_[A-Z_]+|client[_-]?secret|refresh[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_-]{16,}["']/i.test(s)) hits.push(rel(f));
    if (/\b(BQ|AQ)[A-Za-z0-9_-]{100,}\b/.test(s)) hits.push(`${rel(f)} (Spotify-style token)`);
  }
  assert(!hits.length, hits.join("; "));
  const cfg = cfgModule.default;
  assert(!Object.keys(cfg.spotify).some((k) => /secret|token|client/i.test(k)), "config/profile.mjs has a credential field");
  return "no credential-like value found";
});

// =====================================================================================
// 39-41  workflow without commits to the default branch, README live URLs
await check("39 workflow: validates, draws live cards, publishes only the output branch; no git add/commit/push, no bot commits to main", async () => {
  const src = readFileSync(join(ROOT, ".github/workflows/cards.yml"), "utf8");
  const code = src.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n"); // ignore comments
  assert(!/\bgit\s+(add|commit|push|config|tag|merge|rebase|reset)\b/.test(code), "workflow runs a git write command");
  assert(!/\[skip ci\]|github-actions\[bot\]|users\.noreply\.github\.com|stefanzweifel|EndBug|git-auto-commit|peter-evans|create-pull-request/i.test(code), "workflow still has commit/bot identity or an auto-commit action");
  assert(!/--author|user\.name|user\.email/.test(code), "workflow sets a commit identity");
  const py = spawnSync("python3", ["-c", "import sys,json,yaml;d=yaml.safe_load(open(sys.argv[1]));print(json.dumps(d,default=str))", join(ROOT, ".github/workflows/cards.yml")], { encoding: "utf8" });
  assert(py.status === 0, "PyYAML needed to inspect the workflow");
  const d = JSON.parse(py.stdout), on = d.on ?? d["true"], steps = d.jobs.generate.steps;
  assert(on.schedule && on.workflow_dispatch !== undefined && on.push && on.push.branches.join() === "main", "triggers changed (schedule, manual, push to main)");
  assert(!on.push.paths.some((x) => /README|assets/.test(x)), "push trigger lists README/assets");
  assert(d.permissions.contents === "write" && Object.keys(d.permissions).length === 1, "permissions: only contents: write (for the output branch) expected");
  assert(d.concurrency && d.concurrency["cancel-in-progress"] === false, "concurrency changed");
  const names = steps.map((s) => s.name || s.uses);
  for (const need of ["Validate configuration", "Generate live cards", "Verify generated cards", "Publish to the output branch"]) assert(names.includes(need), `missing step: ${need}`);
  const pub = steps.find((s) => s.name === "Publish to the output branch");
  assert(/^crazy-max\/ghaction-github-pages@/.test(pub.uses) && pub.with.target_branch === "output" && pub.with.build_dir === "dist", "publish step must send dist/ to the output branch");
  assert(names.indexOf("Generate live cards") < names.indexOf("Publish to the output branch"), "cards must be generated before publishing");
  const gen = steps.find((s) => s.name === "Generate live cards");
  for (const k of ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN", "CONTRIBUTIONS_TOKEN"]) assert(k in gen.env, `${k} not passed to the card step`);
  assert(!("GITHUB_TOKEN" in gen.env), "the card step must not receive the built-in GITHUB_TOKEN");
  assert(/--prev previous/.test(gen.run) && steps.some((s) => s.with && s.with.ref === "output"), "previous-card reuse (output branch) missing");
  // the read-only freshness check must work in a scratch copy and never fail the run
  const chk = steps.find((s) => /out of date|were built/.test(s.name || ""));
  assert(chk && chk["continue-on-error"] === true && /RUNNER_TEMP/.test(chk.run) && /::warning/.test(chk.run) && !/>\s*README|>\s*assets|\bcp\b[^\n]*\$RUNNER_TEMP\/check\s+\./.test(chk.run), "freshness check must be a warning-only comparison in a temp copy");
  // the scripts the workflow runs cannot push either
  for (const f of walk(join(ROOT, ".github", "scripts")).filter((x) => !x.endsWith("spotify-auth.mjs"))) assert(!/\bgit\b[^\n]*\b(push|commit)\b|child_process/.test(readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n")), `${rel(f)} can run git or spawn processes`);
  // docs must not claim that Actions updates main
  const doc = readFileSync(join(ROOT, "INSTALLATION.md"), "utf8");
  assert(/never writes to your default branch/i.test(doc) && /does not rebuild or commit/i.test(doc), "INSTALLATION.md does not state that the workflow leaves main alone");
  assert(!/commits them for you|rebuilds `README\.md` by itself|let the GitHub workflow build for you|let GitHub do it/i.test(doc), "INSTALLATION.md still claims the workflow commits to main");
  return "no git write, no commit identity, publishes dist/ to output only; schedule/manual/push triggers, secrets and previous-card reuse intact";
});
await check("40 committed README: live cards come from the output branch of the configured user; the placeholder build still uses local fallbacks", async () => {
  const md = readFileSync(join(ROOT, "README.md"), "utf8"), u = cfgModule.default.profile.githubUsername;
  assert(/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(u), "config username is not a valid GitHub username");
  const base = `https://raw.githubusercontent.com/${u}/${u}/output/`;
  for (const f of ["rank", "career", "range", "spotify"]) assert(md.includes(`src="${base}${f}.svg"`), `README does not read ${f}.svg from the output branch`);
  assert(!md.includes("views.svg"), "README must not show the Visitors card");
  assert(!/assets\/fallback\//.test(md), "committed README still points at fallback cards although a username is configured");
  const fb = read(T1, "README.md");
  for (const f of ["rank", "career", "range", "spotify"]) assert(fb.includes(`./assets/fallback/${f}.svg`) && existsSync(join(ROOT, "assets", "fallback", `${f}.svg`)), `fallback ${f}.svg missing`);
  assert(!/raw\.githubusercontent\.com/.test(fb), "placeholder build must not contain live URLs");
  // the workflow still draws all five cards; the README reads four of them (views.svg is no longer shown)
  const { CARD_SPECS } = await import("../lib/status-card.mjs");
  assert(Object.values(CARD_SPECS).map((s) => s.file).sort().join() === "career.svg,range.svg,rank.svg,spotify.svg,views.svg", "card files published to output changed");
  return `4 live cards from ${base}; placeholder build keeps assets/fallback/`;
});

await check("41 README: About Me title and text, and the short disclaimer, are exact; the old texts are gone", () => {
  const md = readFileSync(join(ROOT, "README.md"), "utf8");
  const ABOUT = "Yoo, I'm Fayren. Just a random kid bored with life, creating projects, still learning, still building, and always using AI.";
  assert(/<summary><b>About Me<\/b><\/summary>/.test(md) && !/About this profile/.test(md), "section title must be exactly About Me");
  const m = md.match(/<summary><b>About Me<\/b><\/summary>\s*<p align="left">\s*([\s\S]*?)\s*<\/p>\s*<\/details>/);
  assert(m && m[1] === ABOUT, `About Me body differs: ${m && m[1]}`);
  assert(cfgModule.default.profile.about === ABOUT, "config profile.about differs from the requested text");
  const sub = md.match(/<sub>([\s\S]*?)<\/sub>/g) || [];
  assert(sub.length === 1 && sub[0] === "<sub>Fan-made and unofficial. Not affiliated with Shift Up.</sub>", `disclaimer must be exactly the short text, found: ${sub.join(" ")}`);
  assert(!/GODDESS OF VICTORY|endorsed by|Spotify AB|trademarks belong/.test(md), "old disclaimer text is still in the README");
  const T = copyRepo(); const cf = join(T, "config", "profile.mjs");
  writeFileSync(cf, readFileSync(cf, "utf8").replace(/ {4}about: "[^\n]*\n/, '    about: "",\n'));
  assert(build(T).code === 0 && !/About Me/.test(readFileSync(join(T, "README.md"), "utf8")), "empty profile.about must hide the About Me section");
  return "About Me title/body and disclaimer match character for character; empty about hides the section";
});
await check("42 hero: ONLINE is drawn with the DEPLOY style (same font class, size, letter spacing, anchor and position), behaviour unchanged", () => {
  const hero = read(T1, "assets/hero.svg");
  const tag = (t) => { const m = hero.match(new RegExp(`<text class="([^"]*)" x="([^"]*)" y="([^"]*)" text-anchor="([^"]*)" font-size="([^"]*)" letter-spacing="([^"]*)" fill="([^"]*)">${t}</text>`)); assert(m, `${t} text not found`); return { cls: m[1].split(" "), x: m[2], y: m[3], anchor: m[4], size: m[5], ls: m[6], fill: m[7] }; };
  const D = tag("DEPLOY"), O = tag("ONLINE");
  assert(D.cls[0] === O.cls[0], `font class differs: ${D.cls[0]} vs ${O.cls[0]}`);
  for (const k of ["x", "y", "anchor", "size", "ls"]) assert(D[k] === O[k], `${k} differs: ${D[k]} vs ${O[k]}`);
  assert(D.cls[1] === "b1" && O.cls[1] === "b2", "DEPLOY/ONLINE swap animation classes changed");
  assert(/@keyframes b1\{0%,70%\{opacity:1\}72%,100%\{opacity:0\}\}/.test(hero) && /@keyframes b2\{0%,70%\{opacity:0\}72%,100%\{opacity:1\}\}/.test(hero), "swap timing changed");
  assert(/@keyframes bbg/.test(hero), "button background animation missing");
  return `both: class ${D.cls[0]}, ${D.size}px, letter-spacing ${D.ls}, centred at ${D.x},${D.y}; ONLINE keeps the dark fill on the white state of the button`;
});

await check("43 README starts HERO -> DIVIDER -> CAPABILITIES with the same block pattern as every other pair (no Social row, no Visitors, no special spacing)", () => {
  const md = readFileSync(join(ROOT, "README.md"), "utf8");
  const blocks = md.split(/\n{2,}/).map((b) => b.trim()).filter((b) => b && !b.startsWith("<!--"));
  const kind = (b) => (b.match(/<img src="\.\/assets\/([a-z]+)\.svg"/) || [])[1] || (/^<div/.test(b) ? "div" : "other");
  assert(kind(blocks[0]) === "div" && JSON.stringify(blocks.slice(1, 5).map(kind)) === JSON.stringify(["hero", "divider", "abilities", "divider"]), `README start: ${blocks.slice(0, 6).map(kind).join(" > ")}`);
  assert(JSON.stringify(blocks.slice(5, 8).map(kind)) === JSON.stringify(["arsenal", "divider", "missions"]), "Capabilities, Arsenal, Mission Log order changed");
  // hero, divider and capabilities are plain one-image paragraphs: identical markup to every other panel/divider pair
  assert(blocks[1] === '<img src="./assets/hero.svg" width="100%" alt="' + blocks[1].match(/alt="([^"]*)"/)[1] + '" />', "hero block is not a plain full-width image");
  assert(blocks[2] === '<img src="./assets/divider.svg" width="100%" alt="" />' && blocks[4].startsWith('<img src="./assets/arsenal.svg" width="100%"') || blocks[3].startsWith('<img src="./assets/abilities.svg" width="100%"'), "divider/capabilities blocks differ from the other pairs");
  assert(!/style=|margin|<br|&nbsp;|spacer/i.test(blocks.slice(0, 5).join("\n")), "extra spacing markup around hero/divider/capabilities");
  assert(!/social|views\.svg|visitor|Visitors|INSTAGRAM|TIKTOK|DISCORD/i.test(md.replace(/alt="[^"]*"/g, "")), "README still has Social Links or Visitors");
  return "div > hero > divider > capabilities > divider > arsenal > divider > mission log; no Social row, no Visitors";
});

// =====================================================================================
// 44-53  contributions: one shared GraphQL source (public + private counts, aggregate only), validation, 12-hour stale limit, publish gate
const DAYMS = 864e5, isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const NOW = new Date("2026-12-14T00:30:00.000Z"), TODAY = "2026-12-14", ROLL_FROM = "2025-12-14";
const LEVEL_NAMES = ["FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
const ord = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAYMS);
const defaultPub = (d) => (ord(d) % 11 === 0 ? 2 : ord(d) % 29 === 0 ? 5 : 0);
const defaultPriv = (d) => (ord(d) % 13 === 0 ? 3 : 0);
// A GitHub-shaped contribution calendar for [from, to]: Sunday-aligned weeks, cells outside the range carry outside(date).
function calendar(from, to, countOf, outside = () => 0, partial = false) {
  const s = new Date(`${from}T00:00:00Z`), e = new Date(`${to}T00:00:00Z`);
  const raw = [];
  // partial: GitHub-style cut ends (the first week starts on `from`, the last one stops on `to`) instead of whole Sunday..Saturday weeks
  for (let t = partial ? +s : +s - s.getUTCDay() * DAYMS; t <= (partial ? +e : +e + (6 - e.getUTCDay()) * DAYMS); t += DAYMS) {
    const date = isoDay(t), inR = date >= from && date <= to;
    raw.push({ date, weekday: new Date(t).getUTCDay(), n: inR ? countOf(date) : outside(date), inR });
  }
  const max = Math.max(1, ...raw.map((d) => d.n));
  const weeks = [];
  raw.forEach((d, i) => {
    if (i === 0 || d.weekday === 0) weeks.push({ contributionDays: [] });
    weeks.at(-1).contributionDays.push({ date: d.date, weekday: d.weekday, contributionCount: d.n, contributionLevel: d.n === 0 ? "NONE" : LEVEL_NAMES[Math.min(3, Math.ceil((4 * d.n) / max) - 1)] });
  });
  return { totalContributions: raw.filter((d) => d.inR).reduce((a, d) => a + d.n, 0), weeks };
}
// Stubbed api.github.com/graphql for one account. Records every request.
function githubWorld(opts = {}) {
  const w = { login: "octo-cat", viewer: "octo-cat", created: "2025-03-02T10:00:00Z", visiblePrivate: true, leak: false, outside: () => 0, pub: defaultPub, priv: defaultPriv, tamper: null, fail: null, scopes: "read:user", rollFrom: ROLL_FROM, now: NOW, partial: false, repoPages: 1, calls: [], bodies: [], headers: [], restHeaders: [], ...opts };
  w.today = w.now.toISOString().slice(0, 10);
  const count = (d) => (d < w.created.slice(0, 10) || d > w.today ? 0 : w.pub(d) + (w.visiblePrivate ? w.priv(d) : 0));
  w.count = count;
  const sumOver = (from, to) => { let n = 0; for (let t = ord(from); t <= ord(to); t++) n += count(isoDay(t * DAYMS)); return n; };
  w.expectedRolling = sumOver(w.rollFrom, w.today);
  w.expectedAll = sumOver(w.created.slice(0, 10), w.today);
  w.expectedActiveRolling = (() => { let n = 0; for (let t = ord(w.rollFrom); t <= ord(w.today); t++) if (count(isoDay(t * DAYMS))) n++; return n; })();
  const decorate = (cal) => {
    if (w.leak) for (const wk of cal.weeks) for (const d of wk.contributionDays) { d.repository = { nameWithOwner: "octo-cat/SECRET-PRIVATE-REPO", url: "https://github.com/octo-cat/SECRET-PRIVATE-REPO" }; d.message = "SECRET commit message"; }
    return cal;
  };
  w.fetch = async (url, init = {}) => {
    const u = String(url);
    w.calls.push(u);
    if (w.fail) { const r = w.fail(u, init); if (r) return r; }
    if (u === "https://api.github.com/user") {
      w.restHeaders.push(init.headers);
      const h = { "content-type": "application/json" };
      if (w.scopes !== null) h["x-oauth-scopes"] = w.scopes;
      return new Response(JSON.stringify({ login: w.viewer, id: 1, email: "private@example.invalid" }), { status: 200, headers: h });
    }
    if (!u.endsWith("/graphql")) return new Response("", { status: 404 });
    const body = JSON.parse(init.body), q = body.query;
    w.bodies.push(body); w.headers.push(init.headers);
    let data;
    const repo = (n) => ({ stargazerCount: n, languages: { edges: [{ size: 100, node: { name: "JavaScript", color: "#f1e05a" } }] } });
    if (q.includes("repositoriesContributedTo")) {
      data = { user: { repositories: { nodes: [repo(2)], pageInfo: { hasNextPage: w.repoPages > 1, endCursor: "c1" } }, repositoriesContributedTo: { totalCount: 1 }, contributionsCollection: { totalCommitContributions: 3 } }, prs: { issueCount: 1 }, issues: { issueCount: 0 } };
    } else if (q.includes("$after")) {
      const page = Number(body.variables.after.slice(1)) + 1;
      data = { user: { repositories: { nodes: [repo(10)], pageInfo: { hasNextPage: page < w.repoPages, endCursor: `c${page}` } } } };
    } else if (q.includes("viewer")) {
      data = { viewer: { login: w.viewer }, user: { createdAt: w.created, contributionsCollection: { startedAt: `${w.rollFrom}T00:30:00Z`, endedAt: w.now.toISOString(), contributionCalendar: decorate(calendar(w.rollFrom, w.today, count, w.outside, w.partial)) } } };
    } else {
      const user = {};
      for (const m of q.matchAll(/y(\d{4}): contributionsCollection\(from:"([^"]+)", to:"([^"]+)"\)/g)) user[`y${m[1]}`] = { startedAt: m[2], endedAt: m[3], contributionCalendar: decorate(calendar(m[2].slice(0, 10), m[3].slice(0, 10), count, w.outside, w.partial)) };
      data = { user };
    }
    if (w.tamper) data = w.tamper(q, data) ?? data;
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
  };
  return w;
}
const TOKEN = "ghp" + "_TESTTOKEN0123456789abcdefghijklm";
const PAT = "github" + "_pat_" + "A".repeat(40);
const octoProfile = () => prof.resolveProfile({ env: {}, cfg: { ...cfgModule.default, profile: { ...cfgModule.default.profile, githubUsername: "octo-cat" } } });
async function withFetch(fn, impl, body) {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await body(); } finally { globalThis.fetch = real; }
}
const tmpDir = (p) => { const d = mkdtempSync(join(tmpdir(), p)); temps.push(d); return d; };
const hitsOfSvg = (svg) => svg.match(/>([\d,]+)<\/text><text class="h6"[^>]*>HITS</)?.[1];
const statOfSvg = (svg, k) => svg.match(new RegExp(`>([\\d,]+)</text><text class="h6"[^>]*>${k}<`))?.[1];
const rejects = async (fn, re, msg) => { let e = null; try { await fn(); } catch (x) { e = x; } assert(e, `${msg}: nothing was rejected`); assert(re.test(e.message), `${msg}: unexpected message "${e.message}"`); return e; };

await check("44 one shared source: rank, career and range read the same GraphQL snapshot (2 calendar queries, no HTML page), and show the same number", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const w = githubWorld(), dir = tmpDir("fayren-shared-");
  const res = await withFetch(null, w.fetch, () => generateCards({ out: join(dir, "o"), only: ["rank", "career", "range"], profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: () => {}, now: NOW }));
  assert(res.every((r) => r.status === "fresh" && !r.blocking), `statuses: ${JSON.stringify(res.map((r) => r.status))}`);
  assert(!w.calls.some((u) => /github\.com\/users\//.test(u) || /contributions$/.test(u)), "a contributions HTML page was fetched");
  const cal = w.bodies.filter((b) => b.query.includes("viewer")).length, yrs = w.bodies.filter((b) => /y2025:/.test(b.query)).length;
  assert(cal === 1 && yrs === 1, `calendar queries: ${cal} last-year, ${yrs} yearly (expected 1 and 1)`);
  assert(w.calls.length === 4 && w.calls[0] === "https://api.github.com/user", `${w.calls.length} requests, expected 4 (token check, calendar, history, repository stats)`);
  const E = w.expectedRolling;
  assert(E > 0, "fixture has no contributions");
  const rank = readFileSync(join(dir, "o", "rank.svg"), "utf8"), range = readFileSync(join(dir, "o", "range.svg"), "utf8"), career = readFileSync(join(dir, "o", "career.svg"), "utf8");
  assert(rank.includes(`>${E.toLocaleString("en-US")} CONTRIBUTIONS<`), "rank total differs from the snapshot");
  assert(hitsOfSvg(range) === E.toLocaleString("en-US"), `range HITS ${hitsOfSvg(range)} != ${E}`);
  assert(statOfSvg(range, "TARGETS") === String(w.expectedActiveRolling), `range TARGETS ${statOfSvg(range, "TARGETS")} != ${w.expectedActiveRolling}`);
  assert(career.includes(`${w.expectedAll} total contributions (public and private counts) since`), `career total is not ${w.expectedAll}`);
  return `rank, range and career all drawn from one snapshot: ${E} in the last year, ${w.expectedAll} since the account was created`;
});

await check("45 public and private contributions are both counted, exactly once (boundary cells and overlapping years cannot double count)", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const get = (w) => withFetch(null, w.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW }));
  const both = githubWorld(), pubOnly = githubWorld({ visiblePrivate: false }), privOnly = githubWorld({ pub: () => 0 });
  const a = await get(both), b = await get(pubOnly), c = await get(privOnly);
  assert(a.rolling.total === both.expectedRolling && a.total === both.expectedAll, `public+private: ${a.rolling.total}/${a.total} != ${both.expectedRolling}/${both.expectedAll}`);
  assert(b.rolling.total < a.rolling.total && c.rolling.total < a.rolling.total && b.rolling.total + c.rolling.total === a.rolling.total, "public and private parts do not add up to the total");
  assert(a.rolling.total === a.rolling.cells.reduce((n, x) => n + x.count, 0), "last-year total differs from its own days");
  // GitHub-style boundary weeks that carry REAL counts for the neighbouring year: still no double counting
  const leaky = githubWorld({ outside: (d) => (d < "2025-03-02" ? 0 : defaultPub(d) + defaultPriv(d)) });
  const d = await get(leaky);
  assert(d.total === leaky.expectedAll && d.rolling.total === leaky.expectedRolling, `boundary cells changed the totals: ${d.total} vs ${leaky.expectedAll}`);
  const dates = d.days.map((x) => x.date);
  assert(new Set(dates).size === dates.length && dates.every((x, i) => !i || x > dates[i - 1]), "days are not unique and ordered");
  assert(dates[0] === "2025-01-01" && dates.at(-1) === TODAY, `history runs ${dates[0]}..${dates.at(-1)}`);
  return `${a.rolling.total} = ${b.rolling.total} public + ${c.rolling.total} private; boundary cells with real counts: still ${d.total}`;
});

await check("46 empty data is valid zero, a structurally empty response is rejected (never turned into 0)", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const none = githubWorld({ pub: () => 0, priv: () => 0 }), dir = tmpDir("fayren-empty-");
  const snap = await withFetch(null, none.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW }));
  assert(snap.rolling.total === 0 && snap.total === 0 && snap.rolling.activeDays === 0 && snap.rolling.cells.every((c) => c.level === 0), "an empty profile must be a valid all-zero snapshot");
  const res = await withFetch(null, none.fetch, () => generateCards({ out: join(dir, "o"), only: ["rank", "career", "range"], profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: () => {}, now: NOW }));
  assert(res.every((r) => r.status === "fresh"), `empty profile cards: ${res.map((r) => r.status)}`);
  assert(hitsOfSvg(readFileSync(join(dir, "o", "range.svg"), "utf8")) === "0", "range does not show 0 for an empty profile");
  const emptyResponse = githubWorld({ tamper: (q, data) => (q.includes("viewer") ? { ...data, user: { ...data.user, contributionsCollection: { contributionCalendar: { totalContributions: 0, weeks: [] } } } } : data) });
  await rejects(() => withFetch(null, emptyResponse.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW })), /missing or empty/, "empty calendar");
  const nullCal = githubWorld({ tamper: (q, data) => (q.includes("viewer") ? { ...data, user: { ...data.user, contributionsCollection: null } } : data) });
  await rejects(() => withFetch(null, nullCal.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW })), /missing or empty/, "null calendar");
  return "a profile with no contributions renders 0; an empty or null calendar is a rejected response, not a zero";
});

await check("47 duplicates and inconsistent data are rejected before anything is drawn", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const go = (opts) => { const w = githubWorld(opts); return () => withFetch(null, w.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW })); };
  const edit = (pick, fn) => (q, data) => { const cal = pick(q, data); if (cal) fn(cal); return data; };
  const roll = (q, data) => (q.includes("viewer") ? data.user.contributionsCollection.contributionCalendar : null);
  const y26 = (q, data) => data.user?.y2026?.contributionCalendar ?? null;
  await rejects(go({ tamper: edit(roll, (c) => c.weeks[3].contributionDays.push({ ...c.weeks[3].contributionDays[0] })) }), /same date appears twice/, "duplicate date");
  await rejects(go({ tamper: edit(y26, (c) => { c.weeks = c.weeks.slice(0, -3); }) }), /last day of the window .* is missing/, "truncated year");
  await rejects(go({ tamper: edit(y26, (c) => { c.totalContributions += 4; }) }), /do not add up/, "inflated total");
  await rejects(go({ tamper: edit(roll, (c) => { const d = c.weeks.slice(1).flatMap((x) => x.contributionDays).find((x) => x.contributionCount > 0); d.contributionCount += 1; c.totalContributions += 1; }) }), /differ between/, "calendars disagree on a day");
  await rejects(go({ tamper: edit(roll, (c) => { const d = c.weeks[10].contributionDays.find((x) => x.contributionCount === 0); d.contributionLevel = "FOURTH_QUARTILE"; }) }), /level disagrees/, "level without count");
  await rejects(go({ tamper: edit(roll, (c) => { c.weeks[5].contributionDays[1].contributionCount = -2; }) }), /invalid daily count/, "negative count");
  await rejects(go({ tamper: edit(roll, (c) => { c.weeks[5].contributionDays[1].date = "2026-02-31"; }) }), /invalid date/, "impossible date");
  await rejects(go({ tamper: edit(y26, (c) => { c.weeks[2].contributionDays[0].weekday = 3; }) }), /weekday does not match/, "wrong weekday");
  await rejects(go({ viewer: "someone-else" }), /different account/, "token of another account");
  const none = githubWorld();
  await rejects(() => withFetch(null, none.fetch, () => fetchContributions({ user: "octo-cat", token: "  ", now: NOW })), /CONTRIBUTIONS_TOKEN is not set/, "missing token");
  assert(none.calls.length === 0, "a request was made without a token");
  return "duplicate dates, truncated/inflated totals, disagreeing calendars, bad level/count/date/weekday, a foreign token and a missing token are all rejected";
});

await check("48 privacy: only counts are requested; private repository details can never reach the SVGs, status.json, the log or the README", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const w = githubWorld({ leak: true, visiblePrivate: true }), dir = tmpDir("fayren-privacy-"), logs = [];
  const res = await withFetch(null, w.fetch, () => generateCards({ out: join(dir, "o"), only: ["rank", "career", "range"], profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: (l) => logs.push(l), now: NOW }));
  assert(res.every((r) => r.status === "fresh"), "cards not drawn");
  for (const b of w.bodies) {
    const q = b.query;
    for (const bad of ["nameWithOwner", "commitContributionsByRepository", "pullRequestContributions", "issueContributions", "repositoryContributions", "restrictedContributionsCount", "commitCount", "message", "url", "isPrivate", "owner", "privacy:PRIVATE"]) assert(!new RegExp(`\\b${bad}\\b`).test(q.replace(/privacy:PUBLIC/g, "")), `a query asks for "${bad}"`);
    assert(!JSON.stringify(b).includes(TOKEN), "the token travels in a request body");
  }
  assert(w.headers.every((h) => h.Authorization === `bearer ${TOKEN}`), "the token is not sent as the Authorization header");
  assert(!w.calls.some((u) => u !== "https://api.github.com/graphql" && u !== "https://api.github.com/user"), "a request went somewhere else than the GraphQL endpoint or the token check");
  assert(w.restHeaders.length === 1 && w.restHeaders.every((h) => h.Authorization === `bearer ${TOKEN}`), "the token check must send the token only as the Authorization header");
  const stats = w.bodies.find((b) => b.query.includes("repositoriesContributedTo"));
  assert(/privacy:PUBLIC/.test(stats.query) && /is:public/.test(stats.variables.prs) && /is:public/.test(stats.variables.issues), "repository statistics must stay public-only");
  const all = readdirSync(join(dir, "o")).map((f) => readFileSync(join(dir, "o", f), "utf8")).join("\n") + logs.join("\n");
  for (const secret of ["SECRET-PRIVATE-REPO", "SECRET commit message", TOKEN, "TESTTOKEN"]) assert(!all.includes(secret), `"${secret}" reached an output file or the log`);
  assert(!/github\.com\/octo-cat\//.test(all.replace(/raw\.githubusercontent\.com\/octo-cat\/octo-cat\/output/g, "")), "a repository URL reached an output file");
  const st = JSON.parse(readFileSync(join(dir, "o", "status.json"), "utf8"));
  assert(Object.keys(st).sort().join() === "cards,generatedAt,schema,source,staleLimitHours", "status.json has unexpected fields");
  assert(JSON.stringify(st.source) === JSON.stringify({ accountVerified: true, tokenScopeVerified: true, window: { from: ROLL_FROM, to: TODAY }, history: { from: "2025-01-01", to: TODAY } }), `status.json source: ${JSON.stringify(st.source)}`);
  // the shipped sources never print the token and never request private details
  const src = [".github/scripts/generate-cards.mjs", "lib/contributions.mjs", ".github/scripts/career-card.mjs", "tools/verify-dist.mjs"].map((f) => [f, readFileSync(join(ROOT, f), "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")]);
  for (const [f, s] of src) assert(!/console\.\w+\([^)]*(TOKEN|token|secret)/.test(s), `${f} prints a token variable`);
  return "queries ask for dates, weekdays, counts and levels only; planted repo names, URLs, messages and the token never appear in any output or log";
});

await check("49 API failures: 12-hour stale limit, status.json states, never a zero, blocking failures exit 1", async () => {
  const { generateCards, blockingFailures } = await import("../.github/scripts/generate-cards.mjs");
  const only = ["rank", "career", "range"], profile = octoProfile(), env = { CONTRIBUTIONS_TOKEN: TOKEN };
  const good = githubWorld(), base = tmpDir("fayren-stale-");
  const run = (w, out, extra = {}) => withFetch(null, w.fetch, () => generateCards({ out: join(base, out), only, profile, env, log: () => {}, now: NOW, ...extra }));
  // 1. a good run, then identical data -> unchanged, changed data -> fresh
  const first = await run(good, "a");
  assert(first.every((r) => r.status === "fresh") && JSON.parse(readFileSync(join(base, "a", "status.json"), "utf8")).cards.rank.lastFreshAt === NOW.toISOString(), "first run not fresh");
  const second = await run(good, "b", { prev: join(base, "a") });
  assert(second.every((r) => r.status === "unchanged"), `second run: ${second.map((r) => r.status)}`);
  const more = githubWorld({ pub: (d) => defaultPub(d) + (d === "2026-12-10" ? 4 : 0) });
  const third = await run(more, "c", { prev: join(base, "b") });
  assert(third.find((r) => r.id === "rank").status === "fresh" && third.find((r) => r.id === "range").status === "fresh", "changed data not reported as fresh");
  // 2. failure kinds; the previous publication is `a`, 1 hour old
  const hoursAgo = (h) => new Date(NOW.getTime() - h * 3600e3);
  const publication = (name, lastFresh) => { const d = join(base, name); mkdirSync(d); for (const f of ["rank.svg", "career.svg", "range.svg"]) writeFileSync(join(d, f), readFileSync(join(base, "a", f))); if (lastFresh) writeFileSync(join(d, "status.json"), JSON.stringify({ schema: 1, cards: Object.fromEntries(only.map((id) => [id, { status: "fresh", lastFreshAt: lastFresh.toISOString() }])) })); return d; };
  const kinds = {
    "401 bad token": () => new Response("{}", { status: 401 }),
    "rate limit": () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }),
    "GraphQL error": () => new Response(JSON.stringify({ errors: [{ type: "FORBIDDEN", message: "Resource not accessible" }] }), { status: 200 }),
    "no data": () => new Response("{}", { status: 200 }),
    "HTML instead of JSON": () => new Response("<html>blocked</html>", { status: 200 }),
    "server error": () => new Response("", { status: 502, headers: { "retry-after": "0" } }),
  };
  const prevA = join(base, "a"), keepGood = readFileSync(join(prevA, "range.svg"), "utf8");
  for (const [name, mk] of Object.entries(kinds)) {
    const w = githubWorld({ fail: (u) => (u.endsWith("/graphql") ? mk() : null) });
    const young = publication(`young-${name.replace(/\W/g, "")}`, hoursAgo(11.9));
    const r = await run(w, `f-${name.replace(/\W/g, "")}`, { prev: young });
    assert(r.every((x) => x.status === "stale" && !x.blocking), `${name}, data 11.9 h old: ${r.map((x) => x.status)}`);
    assert(readFileSync(join(base, `f-${name.replace(/\W/g, "")}`, "range.svg"), "utf8") === keepGood, `${name}: the previous card was not kept byte for byte (a failure must never become a zero)`);
    assert(!/>0<\/text><text class="h6"[^>]*>HITS/.test(readFileSync(join(base, `f-${name.replace(/\W/g, "")}`, "range.svg"), "utf8")), `${name}: HITS 0 shown`);
  }
  const w = githubWorld({ fail: (u) => (u.endsWith("/graphql") ? kinds["401 bad token"]() : null) });
  const old = await run(w, "old", { prev: publication("p-old", hoursAgo(12.1)) });
  assert(old.every((x) => x.status === "failed" && x.blocking) && blockingFailures(old).length === 3, `12.1 h old: ${old.map((x) => x.status)}`);
  assert(/over the 12 h limit/.test(old[0].detail), "the limit is not explained");
  assert(readFileSync(join(base, "old", "range.svg"), "utf8").includes("<!--fayren:status-->"), "an expired card was kept instead of a status card");
  const noStatus = await run(w, "nostatus", { prev: publication("p-nostatus", null) });
  assert(noStatus.every((x) => x.status === "failed" && x.blocking) && /unknown age/.test(noStatus[0].detail), "a previous card of unknown age must not be kept");
  const future = await run(w, "future", { prev: publication("p-future", new Date(NOW.getTime() + 3 * 3600e3)) });
  assert(future.every((x) => x.status === "failed"), "a timestamp in the future was trusted");
  const nothing = await run(w, "nothing");
  assert(nothing.every((x) => x.status === "failed" && x.blocking), "no previous card: must be blocking");
  const noToken = await withFetch(null, githubWorld().fetch, () => generateCards({ out: join(base, "notoken"), only, profile, env: {}, log: () => {}, now: NOW, prev: publication("p-notoken", hoursAgo(2)) }));
  assert(noToken.every((x) => x.status === "stale" && /CONTRIBUTIONS_TOKEN is not set/.test(x.detail)), "a missing token must be a clear, tolerated failure within the limit");
  const st = JSON.parse(readFileSync(join(base, "old", "status.json"), "utf8"));
  assert(st.cards.rank.status === "failed" && st.staleLimitHours === 12 && !JSON.stringify(st).includes(TOKEN), "status.json after a failure");
  const net = await withFetch(null, async () => { throw new TypeError("fetch failed"); }, () => generateCards({ out: join(base, "net"), only, profile, env, log: () => {}, now: NOW, prev: publication("p-net", hoursAgo(1)) }));
  assert(net.every((x) => x.status === "stale"), "network error within 12 h must keep the previous cards");
  return "11.9 h: previous card kept byte for byte (6 failure kinds); 12.1 h, unknown or future age, nothing before: blocking failure; unchanged/fresh told apart";
});

await check("50 the CLI exits 1 on a blocking failure and 0 otherwise, without publishing anything itself", () => {
  const T = copyRepo(true);
  const driver = join(T, "driver.mjs");
  writeFileSync(driver, `process.argv[1] = ${JSON.stringify(join(T, ".github/scripts/generate-cards.mjs"))}; globalThis.fetch = async () => new Response("{}", { status: 401 }); await import(${JSON.stringify(pathToFileURL(join(T, ".github/scripts/generate-cards.mjs")).href)});`);
  const r = spawnSync(process.execPath, [driver, "--out", join(T, "dist"), "--only", "rank,career,range"], { cwd: T, env: cleanEnv({ CONTRIBUTIONS_TOKEN: TOKEN }), encoding: "utf8" });
  assert(r.status === 1, `exit code ${r.status}: ${(r.stdout + r.stderr).slice(-300)}`);
  assert(/::error title=Cards not published::/.test(r.stdout) && !r.stdout.includes(TOKEN) && !r.stderr.includes(TOKEN), "error annotation missing or token printed");
  // Views reads the outside visitor counter, so this child process gets a stub for it (a network error, i.e. "unreachable"):
  // the run must still exit 0, and the stub proves the card really asked for the counter without the test touching the network.
  const gen = join(T, ".github/scripts/generate-cards.mjs"), driver2 = join(T, "driver-views.mjs");
  writeFileSync(driver2, `process.argv[1] = ${JSON.stringify(gen)}; globalThis.fetch = async (url) => { const h = new URL(String(url)).host; console.log((h === "visitor-badge.laobi.icu" ? "STUB-HIT " : "STUB-MISS ") + h); throw new TypeError("fetch failed"); }; await import(${JSON.stringify(pathToFileURL(gen).href)});`);
  const ok = spawnSync(process.execPath, [driver2, "--out", join(T, "dist2"), "--only", "spotify,views"], { cwd: T, env: cleanEnv({ CONTRIBUTIONS_TOKEN: TOKEN }), encoding: "utf8" });
  const okOut = (ok.stdout || "") + (ok.stderr || "");
  assert(ok.status === 0, `an unreachable visitor counter must not block publishing: ${okOut.slice(-200)}`);
  assert(/STUB-HIT visitor-badge\.laobi\.icu/.test(okOut) && !/STUB-MISS/.test(okOut), `the Views card must ask for the visitor counter, and for nothing else: ${okOut.slice(-200)}`);
  assert(/^views\s+failed\b/m.test(okOut) && /^spotify\s+unconfigured\b/m.test(okOut), `views must fail without blocking and spotify stay unconfigured: ${okOut.slice(-300)}`);
  return "exit 1 + ::error on a blocking failure; exit 0 when only Spotify/Views have problems (visitor counter stubbed inside the child process)";
});

await check("51 publish gate (tools/verify-dist.mjs): valid dist passes; placeholders, old data, missing files and leaked secrets stop publishing", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const { verifyDist } = await import("../tools/verify-dist.mjs");
  const profile = octoProfile(), env = { CONTRIBUTIONS_TOKEN: TOKEN }, base = tmpDir("fayren-gate-");
  const w = githubWorld();
  const make = async (name, extra = {}) => { await withFetch(null, w.fetch, () => generateCards({ out: join(base, name), profile, env, log: () => {}, now: NOW, ...extra })); return join(base, name); };
  const ok = await make("ok");
  const v = (dir, e = env, now = NOW) => verifyDist({ dir, profile, env: e, now });
  const errs = await v(ok);
  assert(!errs.length, `valid dist rejected: ${errs.join("; ")}`);
  assert((await v(join(base, "nope"))).length === 1, "missing dist/ accepted");
  const missing = await make("missing"); rmSync(join(missing, "range.svg"));
  assert((await v(missing)).some((e) => /range\.svg is missing/.test(e)), "missing card accepted");
  const holder = await make("holder"); writeFileSync(join(holder, "rank.svg"), readFileSync(join(holder, "rank.svg"), "utf8").replace("<svg", "<!--fayren:status-->\n<svg"));
  assert((await v(holder)).some((e) => /placeholder card/.test(e)), "placeholder rank card accepted");
  const broken = await make("broken"); writeFileSync(join(broken, "career.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"><text>NaN</text>");
  assert((await v(broken)).some((e) => /career\.svg is not a complete SVG/.test(e)), "truncated SVG accepted");
  const nan = await make("nan"); writeFileSync(join(nan, "career.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"><text>NaN</text></svg>");
  assert((await v(nan)).some((e) => /draws NaN/.test(e)), "NaN card accepted");
  assert((await v(ok, env, new Date(NOW.getTime() + 0))).length === 0, "sanity");
  // stale data: previous publication 13 h old cannot reach a published dist
  const oldStatus = JSON.parse(readFileSync(join(ok, "status.json"), "utf8"));
  for (const id of ["rank", "career", "range"]) { oldStatus.cards[id].status = "stale"; oldStatus.cards[id].lastFreshAt = new Date(NOW.getTime() - 13 * 3600e3).toISOString(); }
  const staleDir = await make("stale"); writeFileSync(join(staleDir, "status.json"), JSON.stringify(oldStatus));
  assert((await v(staleDir)).filter((e) => /older than 12 h/.test(e)).length === 3, "13 h old data accepted");
  for (const id of ["rank"]) { oldStatus.cards[id].status = "failed"; }
  writeFileSync(join(staleDir, "status.json"), JSON.stringify(oldStatus));
  assert((await v(staleDir)).some((e) => /state is "failed"/.test(e)), "failed state accepted");
  const noStatus = await make("nostatus"); rmSync(join(noStatus, "status.json"));
  assert((await v(noStatus)).some((e) => /status\.json is missing/.test(e)), "missing status.json accepted");
  // leaks: the exact token, and any GitHub token format, in any published file
  const leak1 = await make("leak1"); writeFileSync(join(leak1, "range.svg"), readFileSync(join(leak1, "range.svg"), "utf8").replace("</svg>", `<!-- ${TOKEN} --></svg>`));
  assert((await v(leak1)).some((e) => /range\.svg contains a secret/.test(e) && !e.includes(TOKEN)), "token in an SVG accepted (or echoed in the error)");
  const leak2 = await make("leak2"); writeFileSync(join(leak2, "status.json"), readFileSync(join(leak2, "status.json"), "utf8").replace("schema", PAT));
  assert((await v(leak2, {})).some((e) => /status\.json contains a secret/.test(e)), "a github_pat_ token format was accepted");
  // the same gate as a command
  const cli = spawnSync(process.execPath, [join(ROOT, "tools", "verify-dist.mjs"), leak1], { cwd: ROOT, env: cleanEnv({ CONTRIBUTIONS_TOKEN: TOKEN }), encoding: "utf8" });
  assert(cli.status === 1 && /::error title=Cards not published::/.test(cli.stdout) && !cli.stdout.includes(TOKEN), "CLI must exit 1 without echoing the token");
  return "valid dist passes; missing/placeholder/truncated/NaN/old/failed/no-status/leaked variants each stop publishing; the token is never echoed";
});

await check("52 workflow: CONTRIBUTIONS_TOKEN secret, verify gate before publish, GITHUB_TOKEN only publishes; contribution HTML scraping is gone", () => {
  const src = readFileSync(join(ROOT, ".github/workflows/cards.yml"), "utf8");
  const py = spawnSync("python3", ["-c", "import sys,json,yaml;print(json.dumps(yaml.safe_load(open(sys.argv[1])),default=str))", join(ROOT, ".github/workflows/cards.yml")], { encoding: "utf8" });
  assert(py.status === 0, "PyYAML needed to inspect the workflow");
  const steps = JSON.parse(py.stdout).jobs.generate.steps, names = steps.map((s) => s.name || s.uses);
  const gen = steps.find((s) => s.name === "Generate live cards"), ver = steps.find((s) => s.name === "Verify generated cards"), pub = steps.find((s) => s.name === "Publish to the output branch");
  assert(gen && ver && pub, "steps missing");
  assert(gen.env.CONTRIBUTIONS_TOKEN === "${{ secrets.CONTRIBUTIONS_TOKEN }}" && !("GITHUB_TOKEN" in gen.env), "generate step must use CONTRIBUTIONS_TOKEN and not GITHUB_TOKEN");
  assert(/verify-dist\.mjs/.test(ver.run) && ver.env.CONTRIBUTIONS_TOKEN, "verify step wrong");
  assert(!ver["continue-on-error"] && !gen["continue-on-error"] && !pub["continue-on-error"] && !pub.if && !ver.if && !gen.if, "the gate steps must stop the run on failure (no continue-on-error / if)");
  assert(names.indexOf("Generate live cards") < names.indexOf("Verify generated cards") && names.indexOf("Verify generated cards") < names.indexOf("Publish to the output branch"), "order: generate, verify, publish");
  assert(/target_branch: output/.test(src) && !/target_branch:\s*(main|master)/.test(src), "publishing target changed");
  const secretsUsed = [...src.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]);
  assert(secretsUsed.every((s) => ["GITHUB_TOKEN", "CONTRIBUTIONS_TOKEN", "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"].includes(s)), "unexpected secret");
  const scrape = files.filter((f) => /\.(mjs|yml)$/.test(f) && !f.endsWith("test.mjs")).filter((f) => /js-contribution-activity-description|users\/\$\{[^}]*\}\/contributions|contribution-day-component/.test(readFileSync(f, "utf8")));
  assert(!scrape.length, `contribution HTML scraping still present in: ${scrape.map(rel).join(", ")}`);
  const inline = files.filter((f) => /\.(mjs|yml|json|md)$/.test(f) && !f.endsWith("test.mjs")).filter((f) => /(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(readFileSync(f, "utf8")));
  assert(!inline.length, `token-like string in: ${inline.map(rel).join(", ")}`);
  return "generate (CONTRIBUTIONS_TOKEN) -> verify gate -> publish to output only; no HTML scraping; no token-like string in the repository";
});

await check("53 rendering is independent of the new data source: cells with an extra count field draw the same Simulation Room as before", async () => {
  const { renderRangeCard } = await import("../.github/scripts/range-card.mjs");
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const w = githubWorld();
  const snap = await withFetch(null, w.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now: NOW }));
  const cells = snap.rolling.cells.filter((c) => c.date <= TODAY);
  const withCount = await renderRangeCard({ cells, total: snap.rolling.total });
  const bare = await renderRangeCard({ cells: cells.map(({ date, row, col, level }) => ({ date, row, col, level })), total: snap.rolling.total });
  assert(withCount === bare, "the extra count field changes the drawing");
  assert(xmlProblems(withCount).length === 0 && statOfSvg(withCount, "CORE HITS") === String(snap.rolling.coreDays), "range card invalid or CORE HITS wrong");
  return `${cells.length} cells, ${snap.rolling.activeDays} targets, ${snap.rolling.coreDays} core hits`;
});

// =====================================================================================
// 54-59  hardening: token scope proof, calendar completeness, Personnel Record labels, regression pins
const readCard = (dir, id) => readFileSync(join(dir, "o", `${id}.svg`), "utf8");
const noteOf = (svg, label) => svg.match(new RegExp(`>${label}<tspan[^>]*>([^<]*)</tspan></text>`))?.[1];

await check("54 token: the right account with read:user passes; another account, no token, wrong or unreported scopes, and denied access are refused before any data is read; the token never leaks", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const { generateCards, blockingFailures } = await import("../.github/scripts/generate-cards.mjs");
  const REST = "https://api.github.com/user";
  const go = (opts, token = TOKEN) => { const w = githubWorld(opts); return [w, () => withFetch(null, w.fetch, () => fetchContributions({ user: "octo-cat", token, now: NOW }))]; };
  // accepted: read:user, its parent `user`, and harmless profile scopes next to it
  for (const scopes of ["read:user", "user", "read:user, user:email"]) {
    const [w, f] = go({ scopes }); const snap = await f();
    assert(snap.warnings.length === 0 && snap.source.tokenScopeVerified === true && snap.source.accountVerified === true && snap.rolling.total === w.expectedRolling, `scopes "${scopes}" should pass cleanly`);
  }
  // a token that also has `repo` works but is reported as over-privileged
  const [, over] = go({ scopes: "read:user, repo" }); const o = await over();
  assert(o.warnings.length === 1 && /more scopes than needed \(repo\)/.test(o.warnings[0]) && !o.warnings[0].includes(TOKEN), `repo scope warning: ${o.warnings}`);
  // refused: nothing but the token check may be requested
  const refuse = async (opts, re, msg, token) => { const [w, f] = go(opts, token); const e = await rejects(f, re, msg); assert(w.calls.length === (token === "  " ? 0 : 1) && (token === "  " || w.calls[0] === REST), `${msg}: data was requested after a failed token check (${w.calls.join(", ")})`); assert(!e.message.includes(TOKEN), `${msg}: the message contains the token`); };
  await refuse({ viewer: "someone-else" }, /different account/, "token of another account");
  await refuse({ scopes: "public_repo" }, /lacks the read:user scope \(it has: public_repo\)/, "insufficient scope");
  await refuse({ scopes: "user:email" }, /lacks the read:user scope/, "user:email is not read:user");
  await refuse({ scopes: "" }, /lacks the read:user scope \(it has: no scopes\)/, "classic token without scopes");
  await refuse({ scopes: null }, /did not report the token's scopes/, "fine-grained token: no X-OAuth-Scopes header");
  await refuse({}, /CONTRIBUTIONS_TOKEN is not set/, "missing token", "  ");
  const reply = (status, headers = {}, body = "{}") => () => new Response(body, { status, headers });
  await refuse({ fail: (u) => (u === REST ? reply(401)() : null) }, /not authorised/, "REST 401 (revoked or wrong token)");
  await refuse({ fail: (u) => (u === REST ? reply(403)() : null) }, /access denied/, "REST 403 (SSO / blocked)");
  await refuse({ fail: (u) => (u === REST ? reply(403, { "x-ratelimit-remaining": "0" })() : null) }, /rate limit/, "REST rate limit");
  await refuse({ fail: (u) => (u === REST ? reply(200, { "x-oauth-scopes": "read:user" }, "<html>")() : null) }, /did not name an account/, "REST answer is not JSON");
  // GitHub refusing the GraphQL query itself (token check passed): clear messages
  for (const [type, re] of [["INSUFFICIENT_SCOPES", /lacks a required scope/], ["FORBIDDEN", /access denied/]]) {
    const [, f] = go({ fail: (u) => (u.endsWith("/graphql") ? new Response(JSON.stringify({ errors: [{ type, message: "SECRET detail" }] }), { status: 200 }) : null) });
    const e = await rejects(f, re, `GraphQL ${type}`); assert(!/SECRET detail/.test(e.message), "GraphQL error text was passed on");
  }
  // end to end: a failing token never reaches the log, an SVG or status.json, and the run is blocking once the previous cards are too old
  const base = tmpDir("fayren-token-"), logs = [], only = ["rank", "career", "range"];
  const hoursAgo = (h) => new Date(NOW.getTime() - h * 3600e3);
  const prev = join(base, "prev"); mkdirSync(prev);
  const good = githubWorld(); await withFetch(null, good.fetch, () => generateCards({ out: join(base, "seed"), only, profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: () => {}, now: NOW }));
  for (const f of ["rank.svg", "career.svg", "range.svg"]) writeFileSync(join(prev, f), readFileSync(join(base, "seed", f)));
  const publication = (h) => writeFileSync(join(prev, "status.json"), JSON.stringify({ schema: 1, cards: Object.fromEntries(only.map((id) => [id, { status: "fresh", lastFreshAt: hoursAgo(h).toISOString() }])) }));
  const weak = githubWorld({ scopes: "public_repo" });
  publication(1);
  const young = await withFetch(null, weak.fetch, () => generateCards({ out: join(base, "o1"), only, profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: (l) => logs.push(l), now: NOW, prev }));
  assert(young.every((r) => r.status === "stale" && /lacks the read:user scope/.test(r.detail)), `1 h old: ${young.map((r) => r.status)}`);
  publication(13);
  const old = await withFetch(null, weak.fetch, () => generateCards({ out: join(base, "o2"), only, profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: (l) => logs.push(l), now: NOW, prev }));
  assert(old.every((r) => r.status === "failed" && r.blocking) && blockingFailures(old).length === 3, `13 h old: ${old.map((r) => r.status)}`);
  assert(weak.calls.every((u) => u === REST), "after the failed token check something else was requested");
  const text = ["o1", "o2"].flatMap((d) => readdirSync(join(base, d)).map((f) => readFileSync(join(base, d, f), "utf8"))).join("\n") + logs.join("\n");
  assert(!text.includes(TOKEN) && !text.includes("TESTTOKEN"), "the token reached an output file or the log");
  assert(!("source" in JSON.parse(readFileSync(join(base, "o2", "status.json"), "utf8"))), "status.json claims a verified source after a failed token check");
  return "read:user / user pass; repo scope warns; other account, no token, wrong / empty / unreported scopes, REST 401 / 403 / rate limit / junk and GraphQL INSUFFICIENT_SCOPES / FORBIDDEN are refused after at most one request; failing runs keep <12 h cards and block after; no token in any output";
});

await check("55 calendar completeness: complete calendars pass (whole-week and cut-end shapes, leap years); missing, duplicate, unordered, invalid, wrong-weekday, mismatched or inconsistent data stops the run", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const run = (opts, now = NOW) => { const w = githubWorld({ now, ...opts }); return () => withFetch(null, w.fetch, () => fetchContributions({ user: "octo-cat", token: TOKEN, now })); };
  const T = (pick, fn) => (q, data) => { const c = pick(q, data); if (c) fn(c); return data; };
  const roll = (q, data) => (q.includes("viewer") ? data.user.contributionsCollection : null);
  const yr = (y) => (q, data) => data.user?.[`y${y}`] ?? null;
  const cellsOf = (c) => c.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const bad = (opts, re, msg, now) => rejects(run(opts, now), re, msg);
  const dayCount = (a, b) => ord(b) - ord(a) + 1;

  // complete calendars
  for (const [name, opts] of [["whole Sunday..Saturday weeks", {}], ["cut-end weeks (first week starts on the window start, last stops on its end)", { partial: true }]]) {
    const w = githubWorld(opts), snap = await run(opts)();
    assert(snap.rolling.total === w.expectedRolling && snap.total === w.expectedAll, `${name}: totals ${snap.rolling.total}/${snap.total}`);
    assert(snap.days.length === dayCount("2025-01-01", TODAY) && snap.window.from === ROLL_FROM && snap.window.to === TODAY, `${name}: history ${snap.days.length} days, window ${snap.window.from}..${snap.window.to}`);
  }
  // a young account: GitHub may start the window at the creation date instead of exactly one year back
  const young = githubWorld({ created: "2026-06-01T00:00:00Z", rollFrom: "2026-06-01" }), ys = await run({ created: "2026-06-01T00:00:00Z", rollFrom: "2026-06-01" })();
  assert(ys.rolling.total === young.expectedRolling && ys.days[0].date === "2026-01-01", "young account (window clamped to the creation date) rejected");
  // leap years: Feb 29 inside the window, and a window that spans a whole 366-day year
  for (const [now, from, label] of [[new Date("2028-03-01T00:30:00Z"), "2027-03-01", "window containing 2028-02-29"], [new Date("2028-12-31T10:00:00Z"), "2027-12-31", "366-day year 2028"]]) {
    const o = { rollFrom: from }, w = githubWorld({ now, ...o }), snap = await run(o, now)();
    const ds = snap.days.map((d) => d.date), td = now.toISOString().slice(0, 10);
    assert(ds.includes("2028-02-29") && ds.length === dayCount("2025-01-01", td) && ds.every((d, i) => !i || ord(d) === ord(ds[i - 1]) + 1), `${label}: history is not one unbroken run`);
    assert(snap.rolling.total === w.expectedRolling && snap.rolling.cells.some((c) => c.date === "2028-02-29"), `${label}: last-year total/cells wrong`);
  }
  const leapRoll = (d) => T((q, data) => (q.includes("viewer") ? data.user.contributionsCollection : null), (c) => { for (const wk of c.contributionCalendar.weeks) wk.contributionDays = wk.contributionDays.filter((x) => x.date !== d); });
  const leapNow = new Date("2028-03-01T00:30:00Z");
  await bad({ rollFrom: "2027-03-01", tamper: leapRoll("2028-02-29") }, /1 day\(s\) missing between 2028-02-28 and 2028-03-01/, "leap day missing from the last-year calendar", leapNow);
  await bad({ rollFrom: "2027-03-01", tamper: T(yr(2028), (c) => { for (const wk of c.contributionCalendar.weeks) wk.contributionDays = wk.contributionDays.filter((x) => x.date !== "2028-02-29"); }) }, /1 day\(s\) missing between 2028-02-28 and 2028-03-01/, "leap day missing from the yearly calendar", leapNow);
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[5].contributionDays[1].date = "2027-02-29"; }) }, /invalid date/, "2027-02-29 does not exist");

  // missing dates
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[10].contributionDays.splice(3, 1); }) }, /1 day\(s\) missing between/, "missing middle date");
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[0].contributionDays.shift(); }) }, /first day of the window \(2025-12-14\) is missing/, "missing first date");
  await bad({ partial: true, tamper: T(roll, (c) => { c.contributionCalendar.weeks.at(-1).contributionDays.pop(); }) }, /last day of the window \(2026-12-14\) is missing/, "missing last date");
  await bad({ tamper: T(yr(2026), (c) => { c.contributionCalendar.weeks = c.contributionCalendar.weeks.slice(0, -3); }) }, /last day of the window .* is missing/, "yearly calendar cut short");
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[4].contributionDays = []; }) }, /week without days/, "empty week");
  // duplicate, order, validity, weekday
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[3].contributionDays.push({ ...c.contributionCalendar.weeks[3].contributionDays[0] }); }) }, /same date appears twice/, "duplicate date");
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks.reverse(); }) }, /not in ascending order/, "weeks in reverse order");
  await bad({ tamper: T(roll, (c) => { const d = c.contributionCalendar.weeks[5].contributionDays; [d[1], d[2]] = [d[2], d[1]]; }) }, /missing between|not in ascending order/, "two days swapped");
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.weeks[5].contributionDays[1].date = "2026-02-31"; }) }, /invalid date/, "invalid date");
  await bad({ tamper: T(yr(2026), (c) => { c.contributionCalendar.weeks[2].contributionDays[0].weekday = 3; }) }, /weekday does not match/, "wrong weekday");
  await bad({ tamper: T(roll, (c) => { const a = c.contributionCalendar.weeks[5].contributionDays, b = c.contributionCalendar.weeks[6].contributionDays; b.unshift(a.pop()); }) }, /a week ends before Saturday/, "weeks cut at the wrong weekday");
  // totals
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.totalContributions += 1; }) }, /do not add up to the calendar total \(total \d+, window days \d+, all days \d+\)/, "total one too high");
  await bad({ tamper: T(roll, (c) => { c.contributionCalendar.totalContributions -= 1; }) }, /do not add up/, "total one too low");
  await bad({ tamper: T(yr(2025), (c) => { c.contributionCalendar.totalContributions += 4; }) }, /do not add up/, "yearly total inflated");
  // the window itself
  await bad({ rollFrom: "2026-09-14" }, /not one year long/, "a three-month window presented as the last year");
  await bad({ now: new Date(NOW.getTime() - 3 * DAYMS) }, /not today .* stale or cached/, "an answer whose window ended three days ago");
  await bad({ tamper: T(roll, (c) => { delete c.startedAt; }) }, /window start \(startedAt\) is missing or invalid/, "no window start");
  await bad({ tamper: T(roll, (c) => { c.endedAt = "garbage"; }) }, /window end \(endedAt\) is missing or invalid/, "invalid window end");
  await bad({ tamper: T(roll, (c) => { [c.startedAt, c.endedAt] = [c.endedAt, c.startedAt]; }) }, /ends before it starts/, "reversed window");
  await bad({ tamper: T(yr(2026), (c) => { c.endedAt = "2026-12-13T00:00:00Z"; }) }, /not the whole requested period/, "a yearly answer that stops before the period asked for");
  // rolling vs yearly
  const edgePub = (d) => (d === ROLL_FROM ? 3 : defaultPub(d));
  const bump = (day, by) => T(roll, (c) => { const d = cellsOf(c).find((x) => x.date === day); d.contributionCount += by; c.contributionCalendar.totalContributions += by; });
  await bad({ tamper: T(roll, (c) => { const d = cellsOf(c).filter((x) => x.date > "2026-01-10" && x.contributionCount > 0)[0]; d.contributionCount += 1; c.contributionCalendar.totalContributions += 1; }) }, /differ between/, "a day inside the window differs");
  await bad({ pub: edgePub, tamper: bump(ROLL_FROM, 1) }, /differ between/, "the first day of the window is higher in the last-year calendar");
  assert((await run({ pub: edgePub, tamper: bump(ROLL_FROM, -1) })()).rolling.total > 0, "a first window day that GitHub cut at the exact timestamp (lower, never higher) must be accepted");
  return "complete calendars (both shapes, young account, 2028-02-29, 366-day year) pass; 26 kinds of missing/duplicate/unordered/invalid/wrong-weekday/total/window/rolling-vs-yearly damage are each rejected with their own message";
});

await check("56 Personnel Record: every label matches the data it shows; periods are the ones queried; no private repository detail", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const { fetchStats } = await import("../.github/scripts/career-card.mjs");
  const w = githubWorld({ leak: true, repoPages: 3 }), dir = tmpDir("fayren-personnel-"), logs = [];
  const res = await withFetch(null, w.fetch, () => generateCards({ out: join(dir, "o"), only: ["career"], profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: (l) => logs.push(l), now: NOW }));
  assert(res[0].status === "fresh", `career: ${res[0].status} ${res[0].detail}`);
  const svg = readCard(dir, "career");
  // 1. labels
  const notes = { COMMITS: "LAST YEAR · PUBLIC + PRIVATE", "PULL REQUESTS": "ALL TIME · PUBLIC", ISSUES: "ALL TIME · PUBLIC", "STARS EARNED": "PUBLIC REPOS", "CONTRIBUTED TO": "RECENT · PUBLIC" };
  for (const [label, note] of Object.entries(notes)) assert(noteOf(svg, label) === note, `${label}: "${noteOf(svg, label)}" instead of "${note}"`);
  assert(svg.includes(">COMBAT LOG // ACTIVITY: PUBLIC + PRIVATE // REPOS: PUBLIC<") && !svg.includes("COMBAT LOG // PUBLIC REPOS"), "header does not state the real scopes");
  assert(/\/\/ ARMAMENT \/\/ LANGUAGES<tspan[^>]*>PUBLIC REPOS<\/tspan>/.test(svg), "languages panel does not say public repositories");
  assert((svg.match(/PRIVATE/g) || []).length === 2, "PRIVATE must appear exactly twice: the header and the COMMITS note (neither query is filtered to public)");
  for (const label of ["PULL REQUESTS", "ISSUES", "STARS EARNED", "CONTRIBUTED TO"]) assert(!/PRIVATE/.test(noteOf(svg, label)), `${label} is public-only and must not claim private data`);
  assert(/aria-label="Personnel record: \d+ total contributions \(public and private counts\) since .*3 commits last year \(public and private\)\. Public repositories only: 1 pull requests, 0 issues, 22 stars, 1 repositories recently contributed to\./.test(svg), "aria-label does not describe the scopes");
  assert(/<desc>[^<]*a last-year commit count \(public and private\), public pull request, issue, star and contributed-to counts/.test(svg), "desc does not describe the scopes");
  // 2. periods and scopes are what the queries ask for
  const stats = w.bodies.find((b) => b.query.includes("repositoriesContributedTo")), calBody = w.bodies.find((b) => b.query.includes("viewer"));
  assert(stats.variables.from === `${ROLL_FROM}T00:30:00Z` && stats.variables.to === NOW.toISOString(), `COMMITS window ${stats.variables.from}..${stats.variables.to} is not the last-year window`);
  assert(/contributionsCollection\(from:\$from, to:\$to\)/.test(stats.query) && !/contributionsCollection \{/.test(stats.query), "COMMITS must ask for an explicit window");
  // the label says PUBLIC + PRIVATE, so the COMMITS part of the query must not be filtered to public (or ask for private detail)
  const commitsPart = stats.query.match(/contributionsCollection\(from:\$from, to:\$to\)\s*\{[^}]*\}/)[0];
  assert(/^contributionsCollection\(from:\$from, to:\$to\) \{ totalCommitContributions \}$/.test(commitsPart) && !/privacy|restricted|PUBLIC/.test(commitsPart), `the COMMITS query changed and no longer matches its label: ${commitsPart}`);
  assert(!/LAST YEAR/.test(noteOf(svg, "CONTRIBUTED TO")) && /repositoriesContributedTo\(first:1, privacy:PUBLIC/.test(stats.query) && !/from:|to:/.test(stats.query.match(/repositoriesContributedTo\([^)]*\)/)[0]), "CONTRIBUTED TO must not claim a period its query does not have");
  assert(/is:public/.test(stats.variables.prs) && /is:public/.test(stats.variables.issues) && !/privacy:PRIVATE|isPrivate/.test(stats.query), "PRs/issues/repositories must stay public-only");
  assert(calBody && !calBody.query.includes("repositoriesContributedTo"), "calendar query changed");
  // 3. every public repository is counted (3 pages: 2 + 10 + 10 stars), pages are followed with the cursor
  assert(statOfSvg(svg, "STARS EARNED") === "22" || />22<\/text>/.test(svg), "stars of paged repositories are not all counted");
  const after = w.bodies.filter((b) => b.query.includes("$after")).map((b) => b.variables.after);
  assert(JSON.stringify(after) === JSON.stringify(["c1", "c2"]), `repository pages: ${after}`);
  const many = githubWorld({ repoPages: 25 }), snap = { createdAt: "2025-03-02T10:00:00Z", days: [], window: { startedAt: `${ROLL_FROM}T00:30:00Z`, endedAt: NOW.toISOString() } };
  await rejects(() => withFetch(null, many.fetch, () => fetchStats("octo-cat", TOKEN, snap)), /more than 1000 public repositories/, "more repositories than can be counted");
  // 4. a missing number is a failed fetch, never "undefined" or 0
  for (const k of ["prs", "issues"]) {
    const t = githubWorld({ tamper: (q, data) => (q.includes("repositoriesContributedTo") ? { ...data, [k]: null } : data) });
    await rejects(() => withFetch(null, t.fetch, () => fetchStats("octo-cat", TOKEN, snap)), new RegExp(`no valid ${k} count`), `${k} missing`);
  }
  const noCount = githubWorld({ tamper: (q, data) => (q.includes("repositoriesContributedTo") ? { ...data, user: { ...data.user, contributionsCollection: {} } } : data) });
  await rejects(() => withFetch(null, noCount.fetch, () => fetchStats("octo-cat", TOKEN, snap)), /no valid commits count/, "commits missing");
  // 5. nothing private
  const all = svg + logs.join("\n");
  for (const secret of ["SECRET-PRIVATE-REPO", "SECRET commit message", TOKEN]) assert(!all.includes(secret), `"${secret}" reached the card or the log`);
  return "header, 5 stat notes and the languages note state their real scope; COMMITS is asked for GitHub's own last-year window; CONTRIBUTED TO claims no period; repository pages are followed; missing numbers fail instead of drawing 0";
});

await check("57 status.json proves its source (account + scope verified, data window) and the publish gate requires that proof for fresh cards", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const { verifyDist } = await import("../tools/verify-dist.mjs");
  const profile = octoProfile(), env = { CONTRIBUTIONS_TOKEN: TOKEN }, base = tmpDir("fayren-source-"), w = githubWorld();
  await withFetch(null, w.fetch, () => generateCards({ out: join(base, "ok"), profile, env, log: () => {}, now: NOW }));
  const file = join(base, "ok", "status.json"), st = JSON.parse(readFileSync(file, "utf8"));
  assert(st.source.accountVerified === true && st.source.tokenScopeVerified === true && st.source.window.from === ROLL_FROM && st.source.window.to === TODAY, `source: ${JSON.stringify(st.source)}`);
  assert(!JSON.stringify(st).includes(TOKEN) && !/scope|login|octo-cat/i.test(JSON.stringify(st.source).replace(/tokenScopeVerified/, "")), "status.json source holds more than booleans and dates");
  const v = (s) => { writeFileSync(file, JSON.stringify(s)); return verifyDist({ dir: join(base, "ok"), profile, env, now: NOW }); };
  assert(!(await v(st)).length, "a valid status.json was refused");
  const clone = () => JSON.parse(JSON.stringify(st));
  let s = clone(); delete s.source;
  assert((await v(s)).some((e) => /does not prove that the account and the token scope were verified/.test(e)), "fresh cards without a source were accepted");
  s = clone(); s.source.tokenScopeVerified = false;
  assert((await v(s)).some((e) => /does not prove/.test(e)), "tokenScopeVerified:false accepted");
  s = clone(); s.source.accountVerified = "yes";
  assert((await v(s)).some((e) => /does not prove/.test(e)), "a non-boolean proof accepted");
  s = clone(); s.source.window = { from: "2026-12-14", to: "2025-12-14" };
  assert((await v(s)).some((e) => /no valid data window/.test(e)), "a reversed window accepted");
  s = clone(); delete s.source; for (const id of ["rank", "career", "range"]) { s.cards[id].status = "stale"; s.cards[id].lastFreshAt = new Date(NOW.getTime() - 3600e3).toISOString(); }
  assert(!(await v(s)).length, "cards that are all stale (previous cards, under 12 h) need no fresh proof");
  return "fresh/unchanged cards need source.accountVerified and source.tokenScopeVerified === true plus a valid window; all-stale publications do not; source holds booleans and dates only";
});

await check("58 regression pins: Rank, Simulation Room and status cards render byte for byte as before; the Personnel Record differs from the previous design only in its label texts", () => {
  const driver = `
    import { createHash } from "node:crypto";
    import { pathToFileURL } from "node:url";
    const L = (f) => import(pathToFileURL(process.argv[1] + "/" + f).href);
    const rank = await L(".github/scripts/rank-card.mjs"), range = await L(".github/scripts/range-card.mjs"), career = await L(".github/scripts/career-card.mjs"), status = await L("lib/status-card.mjs");
    const h = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
    const days = Array.from({ length: 700 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), contributionCount: i % 6 === 0 ? 0 : (i * 7) % 11 }));
    const cells = days.slice(-365).map((d, i) => ({ date: d.date, row: i % 7, col: Math.floor(i / 7), level: d.contributionCount ? 1 + (d.contributionCount % 4) : 0 }));
    const stats = { createdAt: "2025-01-01T00:00:00Z", days, stars: 3, languages: [{ name: "JavaScript", color: "#f1e05a", pct: 70 }, { name: "CSS", color: "#563d7c", pct: 30 }], commits: 100, prs: 5, issues: 2, contributedTo: 4 };
    const svg = await career.renderCareerCard(stats, 321);
    const norm = svg.replace(/aria-label="[^"]*"/, 'aria-label=""').replace(/<desc>[\\s\\S]*?<\\/desc>/, "<desc></desc>")
      .replace(/<tspan font-size="1[12]"[^>]*letter-spacing="2" fill="#767d88">[^<]*<\\/tspan>/g, "")
      .replace(/(font-size="14" letter-spacing="4" fill="#767d88">)COMBAT LOG \\/\\/ [^<]*/, "$1COMBAT LOG");
    console.log(JSON.stringify({
      rank0: h(await rank.renderRankCard(0)), rank321: h(await rank.renderRankCard(321)), rank5000: h(await rank.renderRankCard(5000)),
      range: h(await range.renderRangeCard({ cells, total: 999 })), rangeEmpty: h(await range.renderRangeCard({ cells: cells.map((c) => ({ ...c, level: 0 })), total: 0 })),
      careerLayout: h(norm), career: h(svg),
      statusUnconfigured: h(await status.renderStatusCard({ title: "SIMULATION ROOM", state: "unconfigured", message: "m", hint: "h", W: 1200, H: 430 })),
      statusUnavailable: h(await status.renderStatusCard({ title: "SIMULATION ROOM", state: "unavailable", message: "m", hint: "h", W: 1200, H: 430 })),
    }));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", driver, ROOT], { cwd: tmpdir(), encoding: "utf8" });
  assert(r.status === 0, `driver failed: ${r.stderr.slice(-300)}`);
  const got = JSON.parse(r.stdout);
  // pinned from the previous release (rank, range, status, and the Personnel Record with its label texts removed)
  const pins = { rank0: "8fb873a90bad4142", rank321: "01f4bb1896eaaaa2", rank5000: "bc6b3761dc733665", range: "a90491cdbb8c81ce", rangeEmpty: "cc3a52aad81f0269", careerLayout: "bf74916cbeffab01", statusUnconfigured: "976469138a8dd64f", statusUnavailable: "bf9ea344ca91415a" };
  for (const [k, v] of Object.entries(pins)) assert(got[k] === v, `${k} changed: ${got[k]} (was ${v})`);
  assert(got.career !== "47780ee273229be6", "the Personnel Record should carry the new labels");
  return "rank (0/321/5000), range (data/empty), status (2 states) identical to the previous release; Personnel Record identical once its label texts are removed";
});

// =====================================================================================
// 59-63  migration audit: streaks from the combined calendar, daily numbers, aggregate vs repository detail, explicit date ranges,
//        the first calendar of a young account, and the limits of the reference method (yongkya23)
const snapOf = (w, now = NOW) => withFetch(null, w.fetch, async () => (await import("../lib/contributions.mjs")).fetchContributions({ user: "octo-cat", token: TOKEN, now }));
// An oracle written differently from the code under test: walks real dates through Date arithmetic.
function oracleStreaks(countOf, from, to, todayIso) {
  const dates = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAYMS) dates.push(new Date(t).toISOString().slice(0, 10));
  let longest = 0, run = 0;
  for (const d of dates) { run = countOf(d) > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let end = dates.length - 1; if (dates[end] === todayIso && countOf(dates[end]) === 0) end--;
  let current = 0; for (let i = end; i >= 0 && countOf(dates[i]) > 0; i--) current++;
  return { longest, current };
}

await check("59 streaks: current and longest come from the combined public + private calendar (year change, leap day, empty today)", async () => {
  const { streaks } = await import("../.github/scripts/career-card.mjs");
  const inWin = (a, b) => (d) => d >= a && d <= b;
  // every other day public, the days in between private: a streak exists only when both are counted
  const mix = (win) => ({ pub: (d) => (win(d) && ord(d) % 2 === 0 ? 1 : 0), priv: (d) => (win(d) && ord(d) % 2 !== 0 ? 2 : 0) });
  const w1 = inWin("2025-12-20", "2026-01-12"), w2 = inWin("2026-12-08", "2026-12-13");
  const both = githubWorld(mix((d) => w1(d) || w2(d)));
  const s = streaks((await snapOf(both)).days);
  assert(JSON.stringify(s.longest) === JSON.stringify({ len: 24, start: "2025-12-20", end: "2026-01-12" }), `longest across the year change: ${JSON.stringify(s.longest)}`);
  assert(JSON.stringify(s.current) === JSON.stringify({ len: 6, start: "2026-12-08", end: "2026-12-13" }), `current (today still empty must not break it): ${JSON.stringify(s.current)}`);
  const o = oracleStreaks(both.count, "2025-01-01", TODAY, TODAY);
  assert(o.longest === s.longest.len && o.current === s.current.len, `oracle ${JSON.stringify(o)} disagrees`);
  const pubOnly = githubWorld({ ...mix((d) => w1(d) || w2(d)), visiblePrivate: false });
  const sp = streaks((await snapOf(pubOnly)).days);
  assert(sp.longest.len === 1, `public-only data must not show the combined streak (got ${sp.longest.len})`);
  // today with a contribution counts; two empty days end the streak
  const todayOn = streaks((await snapOf(githubWorld(mix(inWin("2026-12-08", "2026-12-14"))))).days);
  assert(todayOn.current.len === 7 && todayOn.current.end === TODAY && todayOn.current.start === "2026-12-08", `today counted: ${JSON.stringify(todayOn.current)}`);
  const gone = streaks((await snapOf(githubWorld(mix(inWin("2026-12-06", "2026-12-12"))))).days);
  assert(gone.current.len === 0 && gone.current.start === null, `yesterday and today empty: ${JSON.stringify(gone.current)}`);
  // leap day (2028-02-29), a non-leap February and the 31 Dec -> 1 Jan change, in one account
  const L = (a, b) => inWin(a, b);
  const A = L("2028-02-27", "2028-03-02"), B = L("2027-02-27", "2027-03-02"), C = L("2026-12-30", "2027-01-02");
  const leapNow = new Date("2028-03-10T10:00:00Z");
  const leap = githubWorld({ now: leapNow, rollFrom: "2027-03-10", created: "2026-01-05T10:00:00Z", pub: (d) => (A(d) || B(d) || C(d) ? 1 : 0), priv: () => 0 });
  const ls = await snapOf(leap, leapNow);
  const ds = ls.days.map((x) => x.date);
  assert(new Set(ds).size === ds.length && ds.includes("2028-02-29") && !ds.includes("2027-02-29") && ds.length === ord("2028-03-10") - ord("2026-01-01") + 1, "the history lost or invented a day around a leap year");
  const cnt = (d) => ls.days.find((x) => x.date === d).contributionCount;
  assert(cnt("2028-02-28") > 0 && cnt("2028-02-29") > 0 && cnt("2028-03-01") > 0, "the leap day is not counted");
  const lsr = streaks(ls.days);
  assert(lsr.longest.len === 5 && lsr.longest.start === "2028-02-27" && lsr.longest.end === "2028-03-02", `leap streak: ${JSON.stringify(lsr.longest)}`);
  for (const [name, win, len] of [["non-leap February", B, 4], ["year change", C, 4]]) {
    const part = ls.days.filter((x) => win(x.date));
    assert(part.length === len && part.every((x) => x.contributionCount > 0) && streaks(part).longest.len === len, `${name}: ${part.length} days`);
  }
  const lo = oracleStreaks(leap.count, "2026-01-01", "2028-03-10", "2028-03-10");
  assert(lo.longest === lsr.longest.len && lo.current === lsr.current.len, "leap-year oracle disagrees");
  return `longest 24 days across 2025-12-20..2026-01-12 only with private days included (public-only: ${sp.longest.len}); current 6 with an empty today; leap streak 27 Feb..2 Mar 2028 = 5 days; non-leap 4; year change 4`;
});

await check("60 daily calendar: every day equals public + private, nothing lost, nothing counted twice", async () => {
  const both = await snapOf(githubWorld()), pub = await snapOf(githubWorld({ visiblePrivate: false })), priv = await snapOf(githubWorld({ pub: () => 0 }));
  const w = githubWorld();
  assert(both.days.length === pub.days.length && both.days.length === priv.days.length, "calendars differ in length");
  let mixed = 0;
  both.days.forEach((d, i) => {
    assert(d.date === pub.days[i].date && d.date === priv.days[i].date, `day ${i} is not the same date in all three`);
    assert(d.contributionCount === w.count(d.date), `${d.date}: ${d.contributionCount} != ${w.count(d.date)}`);
    assert(d.contributionCount === pub.days[i].contributionCount + priv.days[i].contributionCount, `${d.date}: ${d.contributionCount} != public ${pub.days[i].contributionCount} + private ${priv.days[i].contributionCount}`);
    if (pub.days[i].contributionCount && priv.days[i].contributionCount) mixed++;
  });
  assert(mixed > 0, "the fixture has no day with both public and private work");
  for (const c of both.rolling.cells) assert(c.count === w.count(c.date), `last-year cell ${c.date}: ${c.count} != ${w.count(c.date)}`);
  const yearSum = both.days.filter((d) => d.date >= ROLL_FROM).reduce((a, d) => a + d.contributionCount, 0);
  assert(yearSum === both.rolling.total, `yearly history over the last-year window (${yearSum}) != profile graph total (${both.rolling.total})`);
  return `${both.days.length} days checked one by one (${mixed} with both kinds); last-year cells and yearly history agree`;
});

await check("61 aggregate data vs repository detail: the total never derives from, or is replaced by, repository-level numbers", async () => {
  const { generateCards } = await import("../.github/scripts/generate-cards.mjs");
  const tamper = (q, data) => (q.includes("repositoriesContributedTo") ? { ...data, user: { ...data.user, contributionsCollection: { totalCommitContributions: 999999 }, repositoriesContributedTo: { totalCount: 777777 } }, prs: { issueCount: 555555 } } : data);
  const w = githubWorld({ tamper }), dir = tmpDir("fayren-aggregate-");
  const res = await withFetch(null, w.fetch, () => generateCards({ out: join(dir, "o"), only: ["rank", "career", "range"], profile: octoProfile(), env: { CONTRIBUTIONS_TOKEN: TOKEN }, log: () => {}, now: NOW }));
  assert(res.every((r) => r.status === "fresh"), `statuses ${res.map((r) => r.status)}`);
  const career = readCard(dir, "career"), rank = readCard(dir, "rank"), range = readCard(dir, "range");
  assert(career.includes(`>${w.expectedAll.toLocaleString("en-US")}<`) && career.includes(`${w.expectedAll} total contributions`), "TOTAL CONTRIBUTIONS changed when repository-level numbers changed");
  assert(rank.includes(`>${w.expectedRolling.toLocaleString("en-US")} CONTRIBUTIONS<`) && hitsOfSvg(range) === w.expectedRolling.toLocaleString("en-US"), "rank/range totals changed when repository-level numbers changed");
  for (const v of [999999, 555555, 777777]) assert(career.includes(`>${v}<`), `the repository-level row ${v} is not shown as its own number`);
  assert(w.expectedAll !== 999999 && !career.includes(`>${(w.expectedAll + 999999).toLocaleString("en-US")}<`), "an aggregate and a repository-level number were added together");
  const repoQ = w.bodies.filter((b) => b.query.includes("repositories(") || b.query.includes("repositoriesContributedTo"));
  assert(repoQ.length >= 1 && repoQ.every((b) => !/contributionCalendar/.test(b.query)), "the repository query also asks for the calendar");
  const calQ = w.bodies.filter((b) => b.query.includes("contributionCalendar"));
  assert(calQ.length === 2 && calQ.every((b) => !/repositories|nameWithOwner|totalCommitContributions/.test(b.query)), "a calendar query asks for repository-level data");
  return "calendar totals (rank, range, career) stay 'aggregate'; commits / pull requests / issues / contributed-to keep their own public sources and are never added to, or used as, the total";
});

await check("62 explicit date ranges, and the first calendar of an account created mid-year", async () => {
  const { fetchContributions } = await import("../lib/contributions.mjs");
  const w = githubWorld(); const snap = await snapOf(w);
  const y = (n) => w.bodies.find((b) => new RegExp(`y${n}:`).test(b.query)).query;
  assert(y(2025).includes('y2025: contributionsCollection(from:"2025-01-01T00:00:00Z", to:"2025-12-31T23:59:59Z")'), "2025 asks for another range");
  assert(y(2026).includes(`y2026: contributionsCollection(from:"2026-01-01T00:00:00Z", to:"${NOW.toISOString()}")`), "the current year does not end at the run time");
  const stats = githubWorld(); const { fetchStats } = await import("../.github/scripts/career-card.mjs");
  await withFetch(null, stats.fetch, () => fetchStats("octo-cat", TOKEN, { createdAt: w.created, days: [], window: snap.window }));
  const sv = stats.bodies.find((b) => b.query.includes("repositoriesContributedTo")).variables;
  assert(sv.from === snap.window.startedAt && sv.to === snap.window.endedAt && Date.parse(sv.to) - Date.parse(sv.from) <= 366 * DAYMS, "COMMITS window is not the proven last-year window");
  assert(!/viewer/.test(y(2025)) && !w.bodies.some((b) => /contributionsCollection\s*\{/.test(b.query.replace(/contributionsCollection\(from:\$from, to:\$to\)/g, "")) && !/startedAt/.test(b.query)), "a query uses an implicit (undated) contributionsCollection");
  // account created on a Wednesday in March: GitHub may begin the first calendar on the creation day instead of 1 January
  const created = "2025-03-05T10:00:00Z", cdate = "2025-03-05";
  const clampTo = (start) => (q, data) => {
    const c = data.user?.y2025; if (!c) return data;
    c.startedAt = `${start}T00:00:00Z`;
    for (const wk of c.contributionCalendar.weeks) wk.contributionDays = wk.contributionDays.filter((x) => x.date >= start);
    c.contributionCalendar.weeks = c.contributionCalendar.weeks.filter((wk) => wk.contributionDays.length);
    c.contributionCalendar.totalContributions = c.contributionCalendar.weeks.flatMap((wk) => wk.contributionDays).reduce((n, x) => n + x.contributionCount, 0); // GitHub's total matches what it sends
    return data;
  };
  const full = githubWorld({ created }), cut = githubWorld({ created, tamper: clampTo(cdate) });
  const a = await snapOf(full), b = await snapOf(cut);
  assert(b.total === cut.expectedAll && b.total === a.total && b.days.length === a.days.length && b.days[0].date === "2025-01-01" && b.days.every((d, i) => d.date === a.days[i].date && d.contributionCount === a.days[i].contributionCount), "a first calendar that starts on the creation day changed the numbers");
  assert(b.days.filter((d) => d.date < cdate).every((d) => d.contributionCount === 0), "days before the account existed are not zero");
  await rejects(() => snapOf(githubWorld({ created, tamper: clampTo("2025-04-01") })), /not the whole requested period 2025-03-05 to 2025-12-31/, "first calendar starting after the creation day");
  const hole = (q, data) => { clampTo(cdate)(q, data); const c = data.user?.y2025; if (c) for (const wk of c.contributionCalendar.weeks) wk.contributionDays = wk.contributionDays.filter((x) => x.date !== "2025-06-15"); return data; };
  await rejects(() => snapOf(githubWorld({ created, tamper: hole })), /day\(s\) missing between 2025-06-14 and 2025-06-16/, "a day missing after the creation day");
  void fetchContributions;
  return "queries carry explicit from/to (1 Jan..31 Dec, the current year up to the run instant); the first calendar may start on the creation day (same numbers), but a later start or a missing day after it is rejected";
});

await check("63 reference limits (yongkya23 method): boundary cells counted twice, no calendar validation; Fayren counts each day once", async () => {
  // The reference (.github/scripts/career-card.mjs) flattens every week of every yearly calendar and only filters by date range.
  const referenceDays = async (w) => {
    const years = [2025, 2026], parts = years.map((yr) => `y${yr}: contributionsCollection(from:"${yr}-01-01T00:00:00Z", to:"${yr}-12-31T23:59:59Z") { contributionCalendar { weeks { contributionDays { date contributionCount } } } }`);
    const res = await w.fetch("https://api.github.com/graphql", { method: "POST", headers: { Authorization: `bearer ${TOKEN}` }, body: JSON.stringify({ query: `query { user { ${parts.join("\n")} } }`, variables: {} }) });
    const cal = (await res.json()).data.user;
    return Object.values(cal).flatMap((c) => c.contributionCalendar.weeks.flatMap((x) => x.contributionDays)).filter((d) => d.date >= w.created.slice(0, 10) && d.date <= w.today).sort((a, b) => a.date.localeCompare(b.date));
  };
  const boundary = (d) => d >= "2025-12-28" && d <= "2026-01-03";
  // GitHub-shaped boundary weeks that carry the neighbouring year's real counts (not verifiable live from here)
  const leaky = githubWorld({ pub: (d) => (boundary(d) ? 3 : defaultPub(d)) });
  leaky.outside = (d) => leaky.count(d);
  const ref = (await referenceDays(leaky)), refTotal = ref.reduce((a, d) => a + d.contributionCount, 0), dup = ref.length - new Set(ref.map((d) => d.date)).size;
  const mine = await snapOf(leaky);
  assert(refTotal > leaky.expectedAll && dup === 7, `fixture: the reference method should double count the 7 boundary days (total ${refTotal} vs ${leaky.expectedAll}, ${dup} duplicates)`);
  assert(mine.total === leaky.expectedAll && new Set(mine.days.map((d) => d.date)).size === mine.days.length, "Fayren double counted");
  // and without a calendar check the reference would draw whatever a damaged answer contains
  const damaged = githubWorld({ tamper: (q, data) => { const c = data.user?.y2026?.contributionCalendar; if (c) c.weeks = c.weeks.slice(0, -4); return data; } });
  const refDamaged = await referenceDays(damaged);
  assert(refDamaged.length < ord(TODAY) - ord("2025-03-02") + 1, "fixture: the damaged answer should be shorter");
  await rejects(() => snapOf(damaged), /missing/, "Fayren must refuse a truncated calendar");
  return `reference: ${refTotal} (${dup} days counted twice, truncated data accepted); Fayren: ${mine.total}, damaged data refused`;
});

// =====================================================================================
// 64  determinism: the run never reached an outside service
await check("64 no test used the network: nothing reached the real fetch, in this process or in any child process", () => {
  const seen = existsSync(NET_LOG) ? readFileSync(NET_LOG, "utf8").split("\n").filter(Boolean) : [];
  assert(!seen.length, `${seen.length} request(s) reached the real fetch: ${[...new Set(seen)].join(", ")}`);
  return "every request in the run came from a test stub (in-process and child processes)";
});

// ---------- report ----------
for (const d of temps) rmSync(d, { recursive: true, force: true });
const w = Math.max(...results.map((r) => r[1].length));
for (const [s, n, note] of results) console.log(`${s.padEnd(4)}  ${n.padEnd(w)}${note ? `  - ${note}` : ""}`);
const failed = results.filter((r) => r[0] === "FAIL").length, skipped = results.filter((r) => r[0] === "SKIP").length;
console.log(`\n${results.length - failed - skipped} passed, ${failed} failed, ${skipped} skipped`);
process.exit(failed ? 1 : 0);
