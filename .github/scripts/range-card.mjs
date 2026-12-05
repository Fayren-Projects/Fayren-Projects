// "Simulation Room": the contribution graph as an ARK training range. Every day with contributions
// is a hostile sim drone. Targets pop up one at a time, an ARK assault rifle shoots them (tracer,
// recoil, damage numbers, 25-round magazine with reloads) and each kill leaves a hit mark, until the
// board is cleared. Level-4 days are CORE HITS (weak-point shots) with a red frame.
// Run: node .github/scripts/range-card.mjs <user> <out.svg>
// Everything is vector and original: no game artwork is embedded.
import { fetchRetry, httpError } from "../../lib/http.mjs";
import { C, brackets, cut, f, fontStyle, hex, patterns, plus, uniq } from "../../lib/nikke.mjs";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// Timing in seconds. The rifle holds 25 rounds; every empty magazine costs a reload.
const PER_SHOT = 0.28, RELOAD = 1.4, MAG = 25, LEAD = 0.6, TAIL = 2.6, HOLD = 0.1, SPAWN = 0.45;
// Damage by GitHub level: limbs, body, body, core hit.
const DAMAGE = [0, 34, 40, 40, 160];
const PAD_TINT = [0, 0.16, 0.26, 0.38, 0.52];
// Muted accents so neighbouring drones differ.
const DRONES = [C.silver, C.gold, C.live, C.soft];

export async function fetchGrid(user) {
  const res = await fetchRetry(`https://github.com/users/${encodeURIComponent(user)}/contributions`, { headers: { "User-Agent": "fayren-profile-cards" } });
  if (!res.ok) throw httpError(res, "contributions page");
  const html = await res.text();
  const cells = [...html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})" id="contribution-day-component-(\d+)-(\d+)" data-level="(\d)"/g)].map((m) => ({
    date: m[1], row: +m[2], col: +m[3], level: +m[4],
  }));
  if (!cells.length) throw new Error("Could not read the contribution graph");
  const total = Number(html.match(/id="js-contribution-activity-description"[^>]*>\s*([\d,]+)/)?.[1].replace(/,/g, "") ?? 0);
  return { cells, total };
}

// SMIL values/keyTimes from [seconds, value] events, resting at `rest` at both ends of the loop.
function track(L, rest, events) {
  const vals = [rest], keys = [0];
  let last = 0;
  for (const [t, v] of events) {
    const k = Math.max(f(t / L), f(last + 0.0001));
    if (k >= 1) break;
    vals.push(v); keys.push(k); last = k;
  }
  vals.push(rest); keys.push(1);
  return `values="${vals.join(";")}" keyTimes="${keys.join(";")}"`;
}

// On/off windows for a calcMode="discrete" animation.
function windows(L, wins) {
  const vals = [0], keys = [0];
  for (const [a, b] of wins) { vals.push(1, 0); keys.push(f(a / L), f(b / L)); }
  return `values="${vals.join(";")}" keyTimes="${keys.join(";")}"`;
}

// Sim drone variants and the core-hit frame, defined once and <use>d per target. Each stands on
// (0,0) and fills its 16px cell (x -8..8, y -16..0).
function droneDefs() {
  const body = (c) => `<path d="M-7 0L-5 -3H5L7 0Z" fill="${C.line2}"/><path d="M-7 -8L-4 -14H4L7 -8L4 -3H-4Z" fill="${C.panel2}" stroke="${c}" stroke-width="1.2"/><rect x="-4" y="-9.2" width="8" height="2.4" fill="${c}"/><path d="M0 -14V-16" stroke="${c}" stroke-width="1"/>`;
  return DRONES.map((c, k) => `<g id="dr${k}">${body(c)}</g>`).join("")
    + `<path id="crit" d="M-7.6 -8L-4.2 -14.6H4.2L7.6 -8L4.2 -2.4H-4.2Z" fill="none" stroke="${C.red}" stroke-width="1.3"/>`;
}

// Pads: one dark tile per day, tinted red by level so the pattern reads before any shot.
const padDefs = () =>
  `<rect id="p0" width="16" height="16" rx="1" fill="${C.panel}" fill-opacity=".9"/>`
  + [1, 2, 3, 4].map((l) => `<g id="p${l}"><use href="#p0"/><rect width="16" height="16" rx="1" fill="${C.red}" fill-opacity="${PAD_TINT[l]}"/></g>`).join("");

// Original generic ARK assault rifle, muzzle pointing left, drawn in a 420x128 box.
// Barrel tip is at (5, 27).
const rifle = `<g stroke="${C.silver}" stroke-width="1.2" stroke-linejoin="round" fill="${C.panel2}">
  <polygon points="5,21 24,21 24,33 5,33"/>
  <polygon points="24,24 130,24 130,31 24,31" fill="${C.line}"/>
  <polygon points="112,16 214,16 214,44 112,40"/>
  <polygon points="204,14 304,14 316,30 304,58 204,58"/>
  <polygon points="304,26 412,36 416,74 304,58"/>
  <polygon points="232,58 266,58 258,114 224,110" fill="${C.line}"/>
  <polygon points="282,58 304,58 306,98 286,100"/>
  <polygon points="150,6 196,6 202,14 146,14" fill="${C.line}"/>
</g>
<rect x="124" y="18" width="84" height="4" fill="${C.red}"/>
<path d="M214 30H300M60 27H110M330 44L400 50" stroke="${C.silver}" stroke-opacity=".45" stroke-width="1"/>`;

export async function renderRangeCard({ cells, total }) {
  const W = 1200, H = 430;
  const size = 16, gap = 5, step = size + gap;
  const cols = Math.max(...cells.map((c) => c.col)) + 1;
  const x0 = Math.round((W - (cols * step - gap)) / 2), y0 = 136;
  const cx = (c) => x0 + c.col * step + size / 2;
  const cy = (c) => y0 + c.row * step + size / 2;

  // Serpentine order down one column and up the next, like sweeping the range.
  const targets = cells
    .filter((c) => c.level > 0)
    .sort((a, b) => a.col - b.col || (a.col % 2 ? b.row - a.row : a.row - b.row));
  const N = targets.length;
  const arrive = targets.map((_, i) => LEAD + i * PER_SHOT + Math.floor(i / MAG) * RELOAD);
  const hitAt = arrive.map((a) => a + 0.05);
  const lastEnd = N ? hitAt[N - 1] + 0.5 : LEAD;
  const L = f(lastEnd + TAIL);
  const clearAt = (c) => lastEnd + 0.4 + 1.6 * (c.col / cols);

  const pads = cells.map((c) => `<use href="#p${c.level}" x="${cx(c) - size / 2}" y="${cy(c) - size / 2}"/>`).join("");

  // Each target is a sim drone in its own cell: it fades in on the pad, gets shot,
  // tips over and drops out, leaving a hit mark on the pad.
  const botEls = targets
    .map((c, i) => {
      const t = hitAt[i], spawn = Math.max(0.05, t - SPAWN);
      const x = cx(c), base = cy(c) + size / 2;
      const dmg = DAMAGE[c.level], hs = c.level === 4;
      return `<g transform="translate(${x} ${base})">
<g opacity="0"><animate attributeName="opacity" ${track(L, 0, [[spawn, 0], [spawn + 0.12, 1], [t + 0.16, 1], [t + 0.26, 0]])} dur="${L}s" repeatCount="indefinite"/>
<g><animateTransform attributeName="transform" type="rotate" ${track(L, 0, [[t, 0], [t + 0.15, hs ? -85 : 80]])} dur="${L}s" repeatCount="indefinite"/>
<use href="#dr${i % DRONES.length}"/>${hs ? `<use href="#crit"/>` : ""}</g></g>
<path d="M-3.5 -11.5l7 7M3.5 -11.5l-7 7" stroke="${hs ? C.red : C.white}" stroke-width="1.8" opacity="0"><animate attributeName="opacity" ${track(L, 0, [[t + 0.14, 0], [t + 0.15, hs ? 1 : 0.75], [clearAt(c), hs ? 1 : 0.75], [clearAt(c) + 0.2, 0]])} dur="${L}s" repeatCount="indefinite"/></path>
<text class="d" y="-19" text-anchor="middle" font-size="${hs ? 14 : 11}" fill="${hs ? C.red : C.white}" stroke="${C.bg}" stroke-width="3" paint-order="stroke" opacity="0">${dmg}<animate attributeName="opacity" ${track(L, 0, [[t, 0], [t + 0.01, 1], [t + 0.55, 0]])} dur="${L}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" ${track(L, "0 0", [[t, "0 0"], [t + 0.6, "0 -16"]])} dur="${L}s" repeatCount="indefinite"/></text>
</g>`;
    })
    .join("\n");

  // Crosshair lands on each target, holds for the shot, moves on, and returns to the start.
  const xhEvents = [];
  targets.forEach((c, i) => { xhEvents.push([arrive[i], `${cx(c)} ${cy(c)}`], [arrive[i] + HOLD, `${cx(c)} ${cy(c)}`]); });
  const xhStart = N ? `${cx(targets[0])} ${cy(targets[0])}` : "0 0";
  const hitmark = (on) => hitAt.flatMap((t) => [[t, 0], [t + 0.01, on], [t + 0.12, 0]]);

  // Rifle in the bottom right (it already points left, at the board), with recoil, muzzle flash and a tracer.
  const gw = 250, gh = gw * (128 / 420);
  const gx = W - 70 - gw, gy = H - 38 - gh;
  // Barrel tip measured in the 420x128 drawing: (5, 27).
  const muzzle = [f(gx + 5 * (gw / 420)), f(gy + 27 * (gh / 128))];
  const recoil = hitAt.flatMap((t) => [[t - 0.005, "0 0"], [t, "7 -3"], [t + 0.12, "0 0"]]);
  const tracerX = targets.flatMap((c, i) => [[hitAt[i] - 0.005, cx(c)]]);
  const tracerY = targets.flatMap((c, i) => [[hitAt[i] - 0.005, cy(c)]]);

  // Ammo counter: one element per value, each shown while the magazine holds that many rounds.
  const segs = [];
  let now = 0, ammo = MAG;
  hitAt.forEach((t, i) => {
    segs.push([now, t, String(ammo)]);
    ammo--;
    now = t;
    if (ammo === 0 && i < N - 1) {
      segs.push([now, now + 0.25, "0"], [now + 0.25, arrive[i + 1] - 0.05, "RELOADING"]);
      now = arrive[i + 1] - 0.05;
      ammo = MAG;
    }
  });
  segs.push([now, L, String(ammo)]);
  const byLabel = new Map();
  for (const [a, b, label] of segs) if (b > a) (byLabel.get(label) ?? byLabel.set(label, []).get(label)).push([a, b]);
  const ammoX = gx - 72, ammoY = H - 48;
  const ammoEls = [...byLabel]
    .map(([label, wins]) => {
      const reload = label === "RELOADING";
      const text = reload
        ? `<text class="h7" x="${ammoX}" y="${ammoY - 6}" text-anchor="end" font-size="16" letter-spacing="3" fill="${C.live}">RELOADING</text>`
        : `<text class="d" x="${ammoX}" y="${ammoY}" text-anchor="end" font-size="36" fill="${Number(label) <= 5 ? C.red : C.white}">${label}</text>`;
      return `<g opacity="0"><animate attributeName="opacity" ${windows(L, wins)} dur="${L}s" repeatCount="indefinite" calcMode="discrete"/>${text}</g>`;
    })
    .join("");

  const months = [];
  let lastMonth = -1;
  for (const c of cells.filter((c) => c.row === 0).sort((a, b) => a.col - b.col)) {
    const m = Number(c.date.slice(5, 7)) - 1;
    if (m !== lastMonth && c.col < cols - 2) { months.push({ col: c.col, label: MONTHS[m] }); lastMonth = m; }
  }
  const monthEls = months
    .filter((m, i) => i === 0 || m.col - months[i - 1].col >= 3)
    .map((m) => `<text class="h6" x="${x0 + m.col * step}" y="${y0 - 10}" font-size="11" letter-spacing="2" fill="${C.muted}">${m.label}</text>`)
    .join("");

  const heads = targets.filter((c) => c.level === 4).length;
  const stats = [["HITS", total.toLocaleString("en-US")], ["TARGETS", String(N)], ["CORE HITS", String(heads)]];
  const barY = H - 56, barW = gx - 140 - x0;

  let sx = W - x0;
  const statEls = stats
    .slice()
    .reverse()
    .map(([k, v]) => {
      const el = `<text class="d" x="${sx}" y="80" text-anchor="end" font-size="26" fill="${k === "CORE HITS" ? C.red : C.white}">${v}</text><text class="h6" x="${sx}" y="100" text-anchor="end" font-size="12" letter-spacing="3" fill="${C.muted}">${k}</text>`;
      sx -= 140;
      return el;
    })
    .join("");

  const frame = cut(0.75, 0.75, W - 1.5, H - 1.5, 28);
  const style = await fontStyle(["d", "h6", "h7"]);
  // Faint range hexes in the lower left, behind the counters.
  const hexes = [[330, 372, 26], [372, 396, 26], [288, 396, 26], [414, 372, 26]].map(([x, y, r]) => `<path d="${hex(x, y, r)}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Simulation Room, a training range: ${N} days with contributions in the last year appear as sim drone targets that an ARK rifle shoots down one by one, with damage numbers and reloads. ${total} contributions in total.">
<title>Simulation Room</title>
<desc>Animated training range built from the last year of GitHub contributions. Decorative; the totals are in the label.</desc>
<style>${style}
@media (prefers-reduced-motion: reduce){.fx{display:none}}
</style>
<defs>
  <clipPath id="card"><path d="${frame}"/></clipPath>
  ${patterns()}
  ${droneDefs()}
  ${padDefs()}
  <radialGradient id="vig" cx=".5" cy=".42" r=".75"><stop offset=".45" stop-color="${C.bg}" stop-opacity="0"/><stop offset="1" stop-color="${C.bg}" stop-opacity=".85"/></radialGradient>
  <linearGradient id="floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.panel}" stop-opacity="0"/><stop offset="1" stop-color="${C.panel}" stop-opacity=".9"/></linearGradient>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect y="296" width="${W}" height="${H - 296}" fill="url(#floor)"/>
  <path d="M0 296H${W}" stroke="${C.line}" stroke-dasharray="4 6"/>
  <g fill="none" stroke="${C.line2}" stroke-opacity=".6">${hexes}</g>
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  <rect width="${W}" height="${H}" fill="url(#scan)"/>
</g>
<path d="${frame}" fill="none" stroke="${C.line}" stroke-width="1.5"/>
${brackets(20, 20, W - 40, H - 40, 16, C.white, 1, 0.22)}
${plus(x0 - 18, 70)}${plus(W - x0 + 18, 70)}${plus(x0 - 18, H - 30)}
<rect x="${x0}" y="52" width="10" height="34" fill="${C.red}"/>
<text class="d" x="${x0 + 22}" y="82" font-size="30" letter-spacing=".5" fill="${C.white}">SIMULATION ROOM</text>
<text class="h6" x="${x0 + 22}" y="106" font-size="14" letter-spacing="4" fill="${C.muted}">TRAINING RANGE // LAST 52 WEEKS</text>
${statEls}
${monthEls}
${pads}
<g class="fx">
${botEls}
<line x1="${muzzle[0]}" y1="${muzzle[1]}" x2="${muzzle[0]}" y2="${muzzle[1]}" stroke="${C.gold}" stroke-width="1.6" stroke-linecap="round" opacity="0">
  <animate attributeName="x2" ${track(L, muzzle[0], tracerX)} dur="${L}s" repeatCount="indefinite" calcMode="discrete"/>
  <animate attributeName="y2" ${track(L, muzzle[1], tracerY)} dur="${L}s" repeatCount="indefinite" calcMode="discrete"/>
  <animate attributeName="opacity" ${track(L, 0, hitAt.flatMap((t) => [[t - 0.004, 0], [t, 0.85], [t + 0.06, 0]]))} dur="${L}s" repeatCount="indefinite"/>
</line>
<g>
  <animateTransform attributeName="transform" type="translate" ${track(L, "0 0", recoil)} dur="${L}s" repeatCount="indefinite"/>
  <g transform="translate(${f(gx)} ${f(gy)}) scale(${f(gw / 420)})">${rifle}</g>
  <path d="M${muzzle[0]} ${muzzle[1]}l-16 -5l6 5l-12 0l12 3l-8 7l18 -10z" fill="${C.gold}" opacity="0"><animate attributeName="opacity" ${track(L, 0, hitAt.flatMap((t) => [[t - 0.004, 0], [t, 1], [t + 0.05, 0]]))} dur="${L}s" repeatCount="indefinite"/></path>
</g>
<g>
  <animateTransform attributeName="transform" type="translate" ${track(L, xhStart, xhEvents)} dur="${L}s" repeatCount="indefinite"/>
  <path d="M-15 0h8M7 0h8M0 -15v8M0 7v8" stroke="#000" stroke-opacity=".6" stroke-width="4"/>
  <path d="M-15 0h8M7 0h8M0 -15v8M0 7v8" stroke="${C.white}" stroke-width="2"/>
  <circle r="1.8" fill="${C.red}"/>
  <path d="M-9 -9l4 4M9 -9l-4 4M-9 9l4 -4M9 9l-4 -4" stroke="${C.red}" stroke-width="2" opacity="0"><animate attributeName="opacity" ${track(L, 0, hitmark(1))} dur="${L}s" repeatCount="indefinite"/></path>
</g>
${ammoEls}
</g>
<text class="h7" x="${ammoX + 8}" y="${ammoY}" font-size="20" fill="${C.muted}">/</text>
<path d="M${ammoX + 30} ${ammoY - 7}c-2.5 -5 -10 -5 -10 0s7.5 5 10 0s10 -5 10 0s-7.5 5 -10 0z" fill="none" stroke="${C.muted}" stroke-width="2"/>
<text class="h6" x="${gx + gw}" y="${H - 22}" text-anchor="end" font-size="11" letter-spacing="3" fill="${C.muted}">ARK-AR // SIM</text>
<text class="h6" x="${x0}" y="${barY + 22}" font-size="11" letter-spacing="3" fill="${C.muted}">TARGETS CLEARED</text>
<rect x="${x0 + 130}" y="${barY + 15}" width="${barW}" height="4" fill="${C.line}"/>
<rect x="${x0 + 130}" y="${barY + 15}" width="0" height="4" fill="${C.red}"><animate attributeName="width" values="0;0;${barW};${barW};0" keyTimes="0;${f(LEAD / L)};${f(lastEnd / L)};${f((lastEnd + 2) / L)};1" dur="${L}s" repeatCount="indefinite"/></rect>
</svg>`;
}
