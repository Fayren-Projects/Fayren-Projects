// Drawing helpers shared by the static panels (tools/panels.mjs): icons, character avatars/plates,
// frames and headings. Everything degrades to a visible fallback instead of throwing:
//   * unknown icon id        -> monogram tile
//   * missing portrait       -> monogram / hatched dossier slot
//   * unknown character slug -> empty "slot" plate
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { accentFor, portraitFor } from "./characters.mjs";
import { textWidth } from "./metrics.mjs";
import { C, cut, esc, hex, plus } from "./nikke.mjs";
import { isPlaceholder } from "./profile.mjs";

// Friendly labels + common spellings for the icons in assets/icons.
export const ICON_LABELS = {
  bun: "Bun", cloudflare: "Cloudflare", css: "CSS", docker: "Docker", figma: "Figma", firebase: "Firebase", git: "Git",
  html: "HTML", js: "JavaScript", linux: "Linux", lua: "Luau", mysql: "MySQL", nestjs: "NestJS", nginx: "Nginx",
  nodejs: "Node.js", php: "PHP", postgres: "PostgreSQL", prisma: "Prisma", proxmox: "Proxmox", react: "React",
  tailwind: "Tailwind", threejs: "Three.js", ts: "TypeScript", vite: "Vite", vitest: "Vitest",
  github: "GitHub", python: "Python", restapi: "REST API", sqlite: "SQLite", supabase: "Supabase",
};
const ALIASES = {
  typescript: "ts", javascript: "js", node: "nodejs", tailwindcss: "tailwind", postgresql: "postgres", postgre: "postgres",
  reactjs: "react", nest: "nestjs", luau: "lua", three: "threejs", html5: "html", css3: "css",
};
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

export function makeUi({ root, chars }) {
  const warnings = [];
  const iconCache = new Map();
  let uid = 0;
  const nid = (p) => `${p}${++uid}`;

  // Resolves "TypeScript", "ts", "Node.js" ... to an icon id that exists in assets/icons, or null.
  const iconId = (name) => {
    const n = norm(name);
    const id = ALIASES[n] || n;
    return existsSync(join(root, "assets", "icons", `${id}.svg`)) ? id : null;
  };
  const icon = (id) => {
    if (!id) return null;
    if (!iconCache.has(id)) {
      const svg = readFileSync(join(root, "assets", "icons", `${id}.svg`), "utf8").replace(/>\s+</g, "><").trim();
      iconCache.set(id, `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
    }
    return iconCache.get(id);
  };
  // Square monogram used when no icon exists for an item.
  const monogram = (x, y, s, text, color = C.white) =>
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${C.bg}" stroke="${C.line2}"/><text class="d" x="${x + s / 2}" y="${(y + s * 0.68).toFixed(1)}" text-anchor="middle" font-size="${(s * 0.42).toFixed(1)}" fill="${color}">${esc(String(text).slice(0, 2).toUpperCase())}</text>`;

  const charOf = (slug) => (slug ? chars.get(slug) : null);
  const portrait = (ch) => {
    if (!ch) return null;
    const p = portraitFor(ch, root);
    if (p) for (const w of p.warnings) if (!warnings.includes(w)) warnings.push(w);
    return p?.uri || null;
  };
  const initial = (ch) => esc((ch?.name || "?")[0].toUpperCase());

  // Hex avatar: portrait when one exists, else a monogram, else an empty slot.
  function avatar(cx, cy, r, ch) {
    const id = nid("av"), p = portrait(ch), accent = accentFor(ch);
    return `<g><clipPath id="${id}"><path d="${hex(cx, cy, r)}"/></clipPath><path d="${hex(cx, cy, r)}" fill="${C.panel2}" stroke="${ch ? accent : C.line2}" stroke-width="1.5"${ch ? "" : ` stroke-dasharray="3 3"`}/>${
      p ? `<image href="${p}" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" preserveAspectRatio="xMidYMin slice" clip-path="url(#${id})"/>`
        : `<text class="d" x="${cx}" y="${(cy + r * 0.36).toFixed(1)}" text-anchor="middle" font-size="${(r * 1.05).toFixed(1)}" fill="${C.white}" fill-opacity="${ch ? 0.85 : 0.3}">${ch ? initial(ch) : "-"}</text>`}</g>`;
  }

  // Roster ID plate. Art area = portrait, or a hatched dossier slot with a monogram.
  function plate(x, y, w, h, ch, { showNo = true } = {}) {
    const id = nid("pl"), p = portrait(ch), nameH = 30, ah = h - nameH, accent = accentFor(ch);
    const art = p
      ? `<image href="${p}" x="${x}" y="${y}" width="${w}" height="${ah}" preserveAspectRatio="xMidYMin slice" clip-path="url(#${id})"/><rect x="${x}" y="${y}" width="${w}" height="${ah}" fill="url(#ps)" clip-path="url(#${id})"/>`
      : `<rect x="${x}" y="${y}" width="${w}" height="${ah}" fill="url(#hatch)" opacity=".55" clip-path="url(#${id})"/>
  <text class="d" x="${x + w / 2}" y="${y + ah / 2 + w * 0.3}" text-anchor="middle" font-size="${(w * 0.8).toFixed(0)}" fill="${C.white}" fill-opacity=".05" stroke="${C.line2}" stroke-width="1" clip-path="url(#${id})">${ch ? initial(ch) : "?"}</text>
  ${plus(x + w - 12, y + 16, 3.5, C.muted, 0.6)}`;
    const name = ch ? ch.name.toUpperCase() : "EMPTY SLOT";
    const fs = w < 100 ? 13 : 15, avail = w - 18 - (showNo && w >= 100 ? 32 : 0);
    return `<g><clipPath id="${id}"><path d="${cut(x, y, w, h, 10)}"/></clipPath>
  <path d="${cut(x, y, w, h, 10)}" fill="${C.panel2}" stroke="${C.line2}"/>
  ${art}
  <rect x="${x + 8}" y="${y}" width="26" height="3" fill="${ch ? accent : C.line2}"/>
  <rect x="${x}" y="${y + ah}" width="${w}" height="1" fill="${C.line2}"/>
  <text class="h7" x="${x + 9}" y="${y + h - 11}" font-size="${fs}" letter-spacing="1.2" fill="${ch ? C.white : C.muted}"${ch && textWidth("h7", name, fs, 1.2) > avail ? ` textLength="${avail}" lengthAdjust="spacingAndGlyphs"` : ""}>${esc(name)}</text>
  ${ch && showNo && w >= 100 ? `<text class="m" x="${x + w - 8}" y="${y + h - 11}" text-anchor="end" font-size="11" fill="${C.muted}">${ch.no}</text>` : ""}</g>`;
  }
  const plateDefs = `<linearGradient id="ps" x1="0" x2="0" y1="0" y2="1"><stop offset=".55" stop-color="${C.bg}" stop-opacity="0"/><stop offset="1" stop-color="${C.bg}" stop-opacity=".85"/></linearGradient>`;

  const frame = (W, H, c = 28) => `<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, c)}" fill="${C.bg}"/>
<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, c)}" fill="url(#grid)"/>
<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, c)}" fill="url(#scan)"/>`;
  const frameLine = (W, H, c = 28) => `<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, c)}" fill="none" stroke="${C.line}" stroke-width="1.5"/>`;
  const sectionHead = (title, sub, code, size = 36) => `<rect x="48" y="52" width="8" height="34" fill="${C.red}"/>
<text class="d" x="68" y="85" font-size="${size}" letter-spacing=".5" fill="${C.white}">${esc(title)}</text>
${sub ? `<text class="h7" x="69" y="112" font-size="14" letter-spacing="4" fill="${C.muted}">${esc(sub)}</text>` : ""}
${code ? `<text class="h6" x="1152" y="48" text-anchor="end" font-size="12" letter-spacing="3" fill="${C.muted}">${esc(code)}</text>` : ""}`;
  // Accessible root: role=img + aria-label, <title> and a longer <desc>.
  const svgOpen = (W, H, label, title, desc = label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<title>${esc(title)}</title>
<desc>${esc(desc)}</desc>`;

  return { warnings, iconId, icon, monogram, charOf, avatar, plate, plateDefs, frame, frameLine, sectionHead, svgOpen };
}

// ---------- text helpers ----------
export function wrap(text, max) {
  const out = [];
  let cur = "";
  for (const w of String(text).split(" ")) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > max && cur) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
// Wrap a " · "-separated list without a dangling separator at a line start.
export function wrapItems(text, max) {
  const out = [];
  let cur = "";
  for (const it of String(text).split(" · ")) {
    const next = cur ? `${cur} · ${it}` : it;
    if (next.length > max && cur) { out.push(`${cur} ·`); cur = it; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
// Text to draw for a config value: placeholders (YOUR_X) are shown dimmed and readable.
export const show = (v, fallback = "") => {
  const s = String(v ?? "").trim();
  if (!s) return { text: fallback, dim: true };
  return isPlaceholder(s) ? { text: s.replace(/_/g, " "), dim: true } : { text: s, dim: false };
};
