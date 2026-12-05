// Fallback panels: drawn instead of a card when a feature is not configured, disabled, or its data
// source is unreachable. They never show invented numbers, only what is wrong and what to do.
import { C, brackets, cut, esc, fontStyle, hex, patterns, plus, reducedMotion } from "./nikke.mjs";
import { clipToWidth, textWidth } from "./metrics.mjs";
import { VISITORS, renderVisitorsButton } from "./visitors-button.mjs";

function wrapPx(k, text, width, size, ls = 0) {
  const lines = [];
  let cur = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(k, next, size, ls) > width && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

const TONES = {
  unconfigured: { tag: "NOT CONFIGURED", color: C.silver },
  disabled: { tag: "DISABLED", color: C.silver },
  unavailable: { tag: "NO SIGNAL", color: C.red },
};

// W x H panel. title: panel name, message: what happened, hint: what to do about it.
export async function renderStatusCard({ W = 400, H = 229, title, state = "unavailable", message = "", hint = "" }) {
  const t = TONES[state] || TONES.unavailable;
  const pad = Math.round(Math.min(W, H) * 0.09);
  const cx = pad + 36;
  const textX = pad + 92;
  const tw = W - textX - pad;
  const big = H >= 300;
  const msg = wrapPx("h6", message, tw, big ? 24 : 15).slice(0, big ? 4 : 4);
  const hnt = wrapPx("m", hint, tw, big ? 18 : 12.5).slice(0, 3);
  const cy = H / 2;
  const sMsg = big ? 24 : 15, sHint = big ? 18 : 12.5;
  const y0 = cy - ((msg.length * sMsg * 1.25 + hnt.length * sHint * 1.3) / 2) + sMsg;
  const msgEls = msg.map((l, i) => `<text class="h6" x="${textX}" y="${(y0 + i * sMsg * 1.25).toFixed(1)}" font-size="${sMsg}" fill="${C.white}">${esc(l)}</text>`).join("");
  const hy = y0 + msg.length * sMsg * 1.25 + 6;
  const hintEls = hnt.map((l, i) => `<text class="m" x="${textX}" y="${(hy + i * sHint * 1.3).toFixed(1)}" font-size="${sHint}" fill="${C.muted}">${esc(l)}</text>`).join("");
  const desc = `${title}: ${t.tag.toLowerCase()}. ${message} ${hint}`.trim();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}: ${esc(t.tag.toLowerCase())}</title><desc id="d">${esc(desc)}</desc>
<style>${await fontStyle(["d", "h6", "h7", "m"])}
.bl{animation:bl 2.4s ease-in-out infinite}@keyframes bl{50%{opacity:.35}}
${reducedMotion()}</style>
<defs>${patterns()}</defs>
<path d="${cut(.75, .75, W - 1.5, H - 1.5, 16)}" fill="${C.bg}"/>
<path d="${cut(.75, .75, W - 1.5, H - 1.5, 16)}" fill="url(#grid)"/>
<path d="${cut(.75, .75, W - 1.5, H - 1.5, 16)}" fill="url(#scan)"/>
<rect x="${pad}" y="${pad}" width="6" height="${big ? 28 : 20}" fill="${t.color}"/>
<text class="d" x="${pad + 16}" y="${pad + (big ? 26 : 18)}" font-size="${big ? 26 : 14.5}" fill="${C.white}">${esc(clipToWidth("d", title.toUpperCase(), W - pad * 2 - 16 - textWidth("h7", t.tag, big ? 15 : 11, big ? 3 : 2.2) - 12, big ? 26 : 14.5))}</text>
<text class="h7 bl" x="${W - pad}" y="${pad + (big ? 24 : 16)}" text-anchor="end" font-size="${big ? 15 : 11}" letter-spacing="${big ? 3 : 2.2}" fill="${t.color}">${t.tag}</text>
<g transform="translate(${cx} ${cy})"><path d="${hex(0, 0, big ? 44 : 30)}" fill="${C.panel}" stroke="${t.color}" stroke-width="2"/><path d="${hex(0, 0, big ? 34 : 23)}" fill="none" stroke="${C.line2}" stroke-dasharray="3 5"/>
<path d="M0 ${big ? -18 : -12}v${big ? 20 : 13}" stroke="${t.color}" stroke-width="${big ? 5 : 3.5}" stroke-linecap="square"/><rect x="${big ? -3 : -2}" y="${big ? 10 : 8}" width="${big ? 6 : 4}" height="${big ? 6 : 4}" fill="${t.color}"/></g>
${msgEls}${hintEls}
${plus(W - pad - 4, H - pad - 4, 4, C.muted, 0.6)}
${brackets(.75, .75, W - 1.5, H - 1.5, 14, C.white, 1, 0.25)}
<path d="${cut(.75, .75, W - 1.5, H - 1.5, 16)}" fill="none" stroke="${C.line}" stroke-width="1.5"/>
</svg>`;
}

// The VISITORS button when there is no number to show: the same eye button as the live one (pupil included),
// with a short status word instead of the count. Nothing is invented: no count, no LIVE tag.
const BUTTON_WORD = { unconfigured: "NOT SET", unavailable: "NO DATA" };
export async function renderStatusButton({ title = "VISITORS", state = "unavailable", message = "" }) {
  const t = TONES[state] || TONES.unavailable;
  return renderVisitorsButton({
    value: BUTTON_WORD[state] || "NO DATA", tone: t.color,
    label: `${title}: ${t.tag.toLowerCase()}`, desc: `${title}: ${t.tag.toLowerCase()}. ${message}`.trim(),
  });
}

// Size/title of every live card, shared by the generator (fallback cards) and the build (placeholders).
export const CARD_SPECS = {
  rank: { file: "rank.svg", title: "EVALUATION", W: 400, H: 229 },
  career: { file: "career.svg", title: "PERSONNEL RECORD", W: 1200, H: 552 },
  range: { file: "range.svg", title: "SIMULATION ROOM", W: 1200, H: 430 },
  views: { file: "views.svg", title: "VISITORS", W: VISITORS.W, H: VISITORS.H, button: true },
  spotify: { file: "spotify.svg", title: "SPOTIFY", W: 400, H: 229 },
};
