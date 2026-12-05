// Character database + portrait loader. Data lives in characters/data/characters.json and is kept
// separate from all SVG rendering code, so adding a character never touches a renderer.
//
// Entry shape (unknown values are null, never guessed):
//   id, name, slug, variantOf, variant, manufacturer, squad, class, weaponType, element, rarity,
//   portrait (optional explicit path relative to characters/), description, status, sources[]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { C } from "./nikke.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const slugify = (n) => String(n).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Decorative accents per manufacturer, used on the operator avatars (a design choice, not an official palette).
const ACCENT = { Elysion: "#d9585f", Missilis: C.gold, Tetra: "#6fb5d0", Pilgrim: "#c9d0d8", Abnormal: "#a88bd0" };
export const accentFor = (ch) => ACCENT[ch?.manufacturer] || C.muted;

export function loadCharacters(root = ROOT) {
  const file = join(root, "characters", "data", "characters.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const list = (raw.characters || []).map((c, i) => ({ ...c, no: String(i + 1).padStart(3, "0") }));
  const bySlug = new Map(list.map((c) => [c.slug, c]));
  return { meta: raw.meta || {}, list, bySlug, get: (slug) => bySlug.get(slug) || null };
}

// Structural check used by tools/test.mjs: unique ids/slugs, enum values, variant links.
export function validateCharacters({ meta, list, bySlug }) {
  const errors = [];
  const e = meta.enums || {};
  const ids = new Set();
  for (const c of list) {
    if (!c.id || !c.name || !c.slug) errors.push(`entry without id/name/slug: ${JSON.stringify(c).slice(0, 60)}`);
    if (ids.has(c.id)) errors.push(`duplicate id ${c.id}`);
    ids.add(c.id);
    if (c.slug !== slugify(c.slug)) errors.push(`slug "${c.slug}" is not a clean slug`);
    for (const [field, key] of [["manufacturer", "manufacturer"], ["class", "class_"], ["weaponType", "weaponType"], ["element", "element"], ["rarity", "rarity"]]) {
      if (c[field] != null && e[key] && !e[key].includes(c[field])) errors.push(`${c.slug}: ${field} "${c[field]}" not in ${key}`);
    }
    if (c.variantOf && !bySlug.has(c.variantOf)) errors.push(`${c.slug}: variantOf "${c.variantOf}" not found`);
  }
  if (new Set(list.map((c) => c.slug)).size !== list.length) errors.push("duplicate slugs");
  return errors;
}

// ---------- portraits ----------
const MIME = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };
export const PORTRAIT_RATIO = 4 / 5; // width / height
export const PORTRAIT_MAX_BYTES = 60 * 1024;

export function imageSize(buf) {
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      const t = buf.toString("ascii", 12, 16);
      if (t === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (t === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (t === "VP8L") { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch {}
  return null;
}

const cache = new Map();
// Looks for characters/portraits/<slug>.<ext>, then characters/<slug>.<ext>, then the entry's own
// `portrait` path. Returns { uri, bytes, size, warnings } or null (the renderers then draw a monogram).
export function portraitFor(ch, root = ROOT) {
  const key = `${root}|${ch.slug}`;
  if (cache.has(key)) return cache.get(key);
  const tries = [];
  if (ch.portrait) tries.push(join(root, "characters", ch.portrait));
  for (const dir of ["portraits", ""]) for (const ext of Object.keys(MIME)) tries.push(join(root, "characters", dir, `${ch.slug}.${ext}`));
  let out = null;
  for (const p of tries) {
    if (!existsSync(p)) continue;
    const ext = p.split(".").pop().toLowerCase();
    if (!MIME[ext]) continue;
    const buf = readFileSync(p);
    const size = imageSize(buf);
    const warnings = [];
    if (buf.length > PORTRAIT_MAX_BYTES) warnings.push(`${ch.slug}: ${(buf.length / 1024).toFixed(0)} KB (keep under ${PORTRAIT_MAX_BYTES / 1024} KB; it is embedded in several SVGs)`);
    if (size && Math.abs(size.w / size.h - PORTRAIT_RATIO) > 0.12) warnings.push(`${ch.slug}: ${size.w}x${size.h} is not close to the 4:5 portrait ratio`);
    out = { uri: `data:${MIME[ext]};base64,${buf.toString("base64")}`, bytes: buf.length, size, warnings };
    break;
  }
  cache.set(key, out);
  return out;
}
