// Reads config/profile.mjs, fills in defaults, resolves the GitHub username and derives every URL.
// Every generator (build, cards, API) goes through resolveProfile(), so no personal data is ever
// hardcoded elsewhere.
import config from "../config/profile.mjs";

export const isPlaceholder = (v) => typeof v === "string" && /^YOUR_[A-Z0-9_]+$/.test(v.trim());
// GitHub usernames: 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen.
export const USERNAME_RE = /^(?!-)(?!.*--)[A-Za-z0-9-]{1,39}(?<!-)$/;

// Social links: exactly three, always in this order (INSTAGRAM, TIKTOK, DISCORD). The README no longer shows the button
// row; the config still feeds the Mission Log COMMS line and the button files. The URLs live in config/profile.mjs (`social`).
// `icon` = brand mark shipped as assets/icons/<icon>-path.txt (a 24x24 path); `rule` = its fill rule;
// `hosts` = the domains a URL for this platform may use (a TikTok link pasted into `instagram` is an error).
export const SOCIAL = {
  instagram: { label: "INSTAGRAM", icon: "instagram", rule: "evenodd", hosts: ["instagram.com", "instagr.am"] },
  tiktok: { label: "TIKTOK", icon: "tiktok", rule: "nonzero", hosts: ["tiktok.com"] },
  discord: { label: "DISCORD", icon: "discord", rule: "nonzero", hosts: ["discord.gg", "discord.com", "discordapp.com"] },
};
export const hostMatches = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v, d = "") => (typeof v === "string" ? v : d);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

export function normalize(cfg = config) {
  const b = obj(cfg.brand), p = obj(cfg.profile), sp = obj(cfg.spotify), st = obj(cfg.stats), ro = obj(cfg.roster), th = obj(cfg.theme);
  const stat = (k, extra = {}) => ({ enabled: obj(st[k]).enabled !== false, ...extra });
  return {
    brand: { name: str(b.name, "Fayren Projects"), signature: str(b.signature, "Fayren"), logo: str(b.logo, "[/>]"), edition: str(b.edition, "NIKKE EDITION") },
    profile: {
      displayName: str(p.displayName, "Fayren"), githubUsername: str(p.githubUsername, "YOUR_GITHUB_USERNAME"), title: str(p.title, "YOUR_TITLE"),
      organization: str(p.organization), location: str(p.location, "YOUR_LOCATION"), bio: str(p.bio, "YOUR_BIO"), about: str(p.about).trim(), focus: arr(p.focus).map(String).slice(0, 4),
    },
    social: Object.fromEntries(Object.keys(SOCIAL).map((k) => [k, str(obj(cfg.social)[k]).trim()])),
    projects: arr(cfg.projects).map((x) => ({ name: str(obj(x).name), url: str(obj(x).url) })).filter((x) => x.name),
    interests: arr(cfg.interests).map(String).filter(Boolean),
    capabilities: arr(cfg.capabilities).slice(0, 4).map((x) => ({ name: str(obj(x).name), description: str(obj(x).description), technologies: arr(obj(x).technologies).map(String), operator: str(obj(x).operator), icon: str(obj(x).icon) })),
    skills: { categories: arr(obj(cfg.skills).categories).slice(0, 5).map((c) => ({ label: str(obj(c).label), weapon: str(obj(c).weapon), operator: str(obj(c).operator), items: arr(obj(c).items).slice(0, 6).map((i) => (typeof i === "string" ? { id: i, label: "" } : { id: str(obj(i).id), label: str(obj(i).label) })).filter((i) => i.id) })) },
    combatFeed: arr(cfg.combatFeed).slice(0, 4).map((x) => ({ text: str(obj(x).text), icon: str(obj(x).icon), operator: str(obj(x).operator) })).filter((x) => x.text),
    roster: { footer: arr(ro.footer).map(String).slice(0, 6) }, // only the footer plates still use this section
    stats: { views: stat("views", { pageId: str(obj(st.views).pageId) }), rank: stat("rank"), career: stat("career"), range: stat("range") },
    spotify: { enabled: sp.enabled === true, deploymentUrl: str(sp.deploymentUrl).replace(/\/+$/, ""), utcOffsetHours: Number.isFinite(sp.utcOffsetHours) ? sp.utcOffsetHours : 0 },
    readme: { generate: obj(cfg.readme).generate !== false },
    theme: { accent: str(th.accent, "#e5343d"), scanlines: th.scanlines !== false },
  };
}

// Username priority: config -> PROFILE_USER -> GITHUB_REPOSITORY_OWNER (inside Actions).
export function resolveProfile({ env = process.env, cfg = config } = {}) {
  const c = normalize(cfg);
  const candidates = [["config", c.profile.githubUsername], ["env", env.PROFILE_USER], ["github-actions", env.GITHUB_REPOSITORY_OWNER]];
  let username = null, source = "unset";
  for (const [src, v] of candidates) {
    if (v && !isPlaceholder(v) && USERNAME_RE.test(v)) { username = v; source = src; break; }
  }
  const base = username ? `https://raw.githubusercontent.com/${username}/${username}/output` : null;
  // All three buttons always exist. `url` is null until a real https:// URL replaces the placeholder in the config,
  // so a button is never linked to a made-up address.
  const links = Object.entries(SOCIAL).map(([k, d]) => ({ key: k, ...d, url: c.social[k] && !isPlaceholder(c.social[k]) ? c.social[k] : null }));
  return {
    ...c,
    username, usernameSource: source, configured: !!username,
    outputBase: base,
    cardUrl: (file) => (base ? `${base}/${file}` : null),
    spotifyUrl: c.spotify.deploymentUrl ? `${c.spotify.deploymentUrl}/spotify.svg` : base ? `${base}/spotify.svg` : null,
    viewsPageId: c.stats.views.pageId || (username ? `${username}.fayren-projects` : null),
    links,
    // The name used in SVG labels: the configured one, else the placeholder text.
    idLabel: (username || c.profile.githubUsername).toUpperCase(),
  };
}

// Returns { errors, warnings }. Errors must be fixed; warnings are reminders (placeholders etc.).
export function validateConfig(cfg = config, { knownSlugs = null } = {}) {
  const errors = [], warnings = [];
  if (!cfg || typeof cfg !== "object") return { errors: ["config/profile.mjs must export a default object"], warnings };
  const c = normalize(cfg);
  const need = (cond, msg) => { if (!cond) errors.push(msg); };
  need(c.brand.name.trim(), "brand.name is empty");
  need(/^[\x20-\x7e]+$/.test(c.brand.logo), "brand.logo must be plain ASCII (the embedded fonts only contain ASCII)");
  need(c.profile.displayName.trim(), "profile.displayName is empty");
  const u = c.profile.githubUsername;
  if (isPlaceholder(u)) warnings.push("profile.githubUsername is still a placeholder (inside GitHub Actions the repository owner is used instead)");
  else {
    need(USERNAME_RE.test(u), `profile.githubUsername "${u}" is not a valid GitHub username (letters, digits and single hyphens, max 39, no spaces)`);
    if (u.toLowerCase().replace(/[^a-z0-9]/g, "") === c.brand.name.toLowerCase().replace(/[^a-z0-9]/g, "")) warnings.push("profile.githubUsername equals the brand name; make sure this is really your GitHub account name");
  }
  const seen = new Map();
  for (const [k, v] of Object.entries(c.social)) {
    if (!v) { warnings.push(`social.${k} is empty (the ${SOCIAL[k].label} button is drawn but not clickable)`); continue; }
    if (isPlaceholder(v)) { warnings.push(`social.${k} is still a placeholder (the ${SOCIAL[k].label} button is drawn but not clickable)`); continue; }
    let url = null; try { url = new URL(v); } catch {}
    if (!url || url.protocol !== "https:" || url.username || url.password) { errors.push(`social.${k} must be a full https:// URL`); continue; }
    if (!hostMatches(url.hostname.toLowerCase(), SOCIAL[k].hosts)) { errors.push(`social.${k} must point to ${SOCIAL[k].hosts.join(" or ")} (got ${url.hostname})`); continue; }
    const key = `${url.hostname.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}`.toLowerCase();
    if (seen.has(key)) errors.push(`social.${k} duplicates social.${seen.get(key)}`);
    seen.set(key, k);
  }
  need(/^#[0-9a-fA-F]{6}$/.test(c.theme.accent), "theme.accent must be a 6-digit hex colour like #e5343d");
  if (c.spotify.deploymentUrl) { let ok = false; try { ok = new URL(c.spotify.deploymentUrl).protocol === "https:"; } catch {} need(ok, "spotify.deploymentUrl must be an https:// URL"); }
  need(Math.abs(c.spotify.utcOffsetHours) <= 14, "spotify.utcOffsetHours must be between -14 and 14");
  const ph = [["profile.title", c.profile.title], ["profile.location", c.profile.location], ["profile.bio", c.profile.bio]].filter(([, v]) => isPlaceholder(v)).map(([k]) => k);
  if (ph.length) warnings.push(`placeholders still set: ${ph.join(", ")}`);
  if (c.capabilities.length !== 4) warnings.push(`capabilities has ${c.capabilities.length} entries (4 expected; missing slots show as empty)`);
  if (knownSlugs) {
    const slugs = new Set([...c.roster.footer, ...c.capabilities.map((x) => x.operator), ...c.skills.categories.map((x) => x.operator), ...c.combatFeed.map((x) => x.operator)].filter(Boolean));
    const bad = [...slugs].filter((s) => !knownSlugs.has(s));
    if (bad.length) warnings.push(`unknown character slugs (ignored): ${bad.join(", ")}`);
  }
  return { errors, warnings };
}
