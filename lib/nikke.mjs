// Shared NIKKE design system for every card and static asset in this repository.
// Palette, typography and panel geometry live here so the hourly cards (.github/scripts/*-card.mjs)
// and the static assets (tools/build.mjs) stay visually identical. Character data lives in
// characters/data/characters.json (see lib/characters.mjs); profile data in config/profile.mjs.
//
// Fonts are three open-licence (SIL OFL) faces subset to ASCII and shipped in lib/fonts, so the
// cards never need Google Fonts or any other network call to draw text. Re-create them with
// tools/fonts/make-fonts.py. Characters outside ASCII (e.g. a Japanese Spotify title) fall back to
// the viewer's system font.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---------- palette ----------
export const C = {
  bg: "#0a0b0d", // deep black
  panel: "#13151a",
  panel2: "#1a1d23",
  line: "#2a2e36", // dark gray hairlines
  line2: "#3a3f48",
  red: "#e5343d", // tactical red
  redDim: "#6e1d22",
  white: "#f2f3f5",
  soft: "#c4c9d0",
  silver: "#aab1ba", // metallic silver
  muted: "#767d88",
  gold: "#cfae5f", // achievements only
  live: "#6fd0dc", // "online" status only: live indicators, now playing
  // Aliases so older call sites keep working.
  get cream() { return this.white; },
  get teal() { return this.live; },
};

// Applies config.theme: accent colour override and scanline switch. Call once before rendering.
const THEME = { scan: 0.05 };
export function applyTheme(theme = {}) {
  if (typeof theme.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(theme.accent)) {
    C.red = theme.accent;
    C.redDim = theme.accent + "55";
  }
  THEME.scan = theme.scanlines === false ? 0 : 0.05;
}

// ---------- typography ----------
export const DISPLAY = "Archivo Black";
export const HUD = "Roboto Condensed";
export const MONO = "Anonymous Pro";

const FONT_DIR = join(dirname(fileURLToPath(import.meta.url)), "fonts");
const FILES = {
  [DISPLAY]: { 400: "archivo-black-400" },
  [HUD]: { 500: "roboto-condensed-500", 700: "roboto-condensed-700" },
  [MONO]: { 400: "anonymous-pro-400", 700: "anonymous-pro-700" },
};
const faceCache = new Map();

// Same signature as the old Google-Fonts helper (`text` is ignored: the shipped files already hold
// all of ASCII). Returns "" if a font file is missing so a card still draws with the system stack.
export async function fontFace(family, weight, _text) {
  const name = FILES[family]?.[weight];
  if (!name) return "";
  const key = `${family}${weight}`;
  if (!faceCache.has(key)) {
    try {
      const buf = await readFile(join(FONT_DIR, `${name}.woff`));
      faceCache.set(key, `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff;base64,${buf.toString("base64")}) format('woff')}`);
    } catch {
      faceCache.set(key, "");
    }
  }
  return faceCache.get(key);
}

const CLASS = {
  d: [DISPLAY, 400, `.d{font-family:'${DISPLAY}','Arial Black',Impact,sans-serif;font-weight:400}`],
  h6: [HUD, 500, `.h6{font-family:'${HUD}','Arial Narrow',sans-serif;font-weight:500}`],
  h7: [HUD, 700, `.h7{font-family:'${HUD}','Arial Narrow',sans-serif;font-weight:700}`],
  m: [MONO, 400, `.m{font-family:'${MONO}',ui-monospace,Consolas,monospace;font-weight:400}`],
  mb: [MONO, 700, `.mb{font-family:'${MONO}',ui-monospace,Consolas,monospace;font-weight:700}`],
};

// CSS for the classes you ask for, e.g. await fontStyle(["d", "h6", "h7"]) -> embedded faces + rules.
//   .d  display (Archivo Black)      .h6 HUD label (Roboto Condensed 500)   .h7 HUD bold (700)
//   .m  data (Anonymous Pro 400)     .mb data bold (700)
export async function fontStyle(keys) {
  let css = "";
  for (const k of keys) css += (await fontFace(CLASS[k][0], CLASS[k][1])) + CLASS[k][2];
  return css;
}

// ---------- small helpers ----------
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const uniq = (strings) => [...new Set(strings.join("").split(""))].join("");
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const f = (n) => +n.toFixed(4);
export const reducedMotion = (extra = "") => `@media (prefers-reduced-motion: reduce){*{animation:none!important}${extra}}`;

// ---------- geometry ----------
// NIKKE-style panel: top-right and bottom-left corners are cut (the old theme cut the other pair).
export const cut = (x, y, w, h, c = 12) => `M${x} ${y}H${x + w - c}L${x + w} ${y + c}V${y + h}H${x + c}L${x} ${y + h - c}Z`;
export const cham = cut; // name the older scripts import

// Corner brackets around a rectangle.
export function brackets(x, y, w, h, len, color = C.white, sw = 1.5, opacity = 0.4) {
  const p = [
    `M${x} ${y + len}V${y}H${x + len}`,
    `M${x + w - len} ${y}H${x + w}V${y + len}`,
    `M${x + w} ${y + h - len}V${y + h}H${x + w - len}`,
    `M${x + len} ${y + h}H${x}V${y + h - len}`,
  ];
  return `<path d="${p.join("")}" fill="none" stroke="${color}" stroke-width="${sw}" opacity="${opacity}"/>`;
}

// Registration "+" mark.
export const plus = (x, y, s = 4, color = C.muted, opacity = 0.7) =>
  `<path d="M${x - s} ${y}h${2 * s}M${x} ${y - s}v${2 * s}" stroke="${color}" stroke-width="1" opacity="${opacity}"/>`;

// Pointy-top hexagon path centred on (cx, cy).
export function hex(cx, cy, r) {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
  });
  return `M${pts.join("L")}Z`;
}

// Tiny barcode-ish strip used as a technical flourish.
export function barcode(x, y, h, seed = 7, n = 18, color = C.muted, opacity = 0.5) {
  let s = seed, px = x, out = "";
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    const w = 1 + (s % 3);
    if (i % 2 === 0) out += `<rect x="${px}" y="${y}" width="${w}" height="${h}"/>`;
    px += w + 1;
  }
  return `<g fill="${color}" opacity="${opacity}">${out}</g>`;
}

// Reusable <defs> patterns. Ids are scoped to one SVG, so every file can include them.
//   #scan   horizontal scanlines   #grid   technical grid   #hatch   diagonal hatch
export const patterns = () => `
  <pattern id="scan" width="6" height="3" patternUnits="userSpaceOnUse"><rect width="6" height="1" fill="#fff" fill-opacity="${THEME.scan}"/></pattern>
  <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#fff" stroke-opacity=".04"/></pattern>
  <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="${C.line}" stroke-width="1"/></pattern>`;

// Vector rank insignia, centred on (0,0) and about 2r tall. Replaces the old PNG rank icons.
//   t        tier index 0..8        division  1..3 (0 for the top tier)
//   chevrons stack 1 / 2 / 3 high by tier group; pips under it show the division.
export function rankEmblem(t, division, color, r = 54) {
  const top = division === 0;
  const k = r / 54;
  const stack = 1 + Math.floor(t / 3);
  let chev = "";
  for (let i = 0; i < stack; i++) {
    const y = (-8 - (stack - 1) * 7 + i * 14) * k;
    chev += `<path d="M${-22 * k} ${y + 8 * k}L0 ${y - 10 * k}L${22 * k} ${y + 8 * k}" fill="none" stroke="${color}" stroke-width="${5 * k}" stroke-linejoin="miter" stroke-linecap="square"/>`;
  }
  const pips = top
    ? ""
    : [1, 2, 3].map((d, i) => `<rect x="${(-4 + (i - 1) * 14) * k}" y="${30 * k}" width="${8 * k}" height="${8 * k}" transform="rotate(45 ${(i - 1) * 14 * k} ${34 * k})" fill="${color}" fill-opacity="${d <= division ? 1 : 0.2}"/>`).join("");
  const star = top
    ? `<path d="M0 ${-26 * k}L${6 * k} ${-6 * k}L${26 * k} 0L${6 * k} ${6 * k}L0 ${26 * k}L${-6 * k} ${6 * k}L${-26 * k} 0L${-6 * k} ${-6 * k}Z" fill="${color}"/>`
    : "";
  return `<g>
  <path d="${hex(0, 0, r)}" fill="${C.bg}" stroke="${color}" stroke-width="${2.5 * k}"/>
  <path d="${hex(0, 0, r * 0.8)}" fill="${color}" fill-opacity=".1" stroke="${color}" stroke-opacity=".45" stroke-width="${k}"/>
  ${top ? `<path d="${hex(0, 0, r + 6 * k)}" fill="none" stroke="${color}" stroke-opacity=".5" stroke-width="${k}"/>${star}` : chev + pips}
</g>`;
}
