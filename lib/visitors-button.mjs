// The VISITORS button: the original NIKKE eye design with the pupil that glances left and right.
// This is the drawing of the first project version (.github/scripts/views-card.mjs before the Social Link move),
// restored as it was: 240x60, red block with the eye, "VISITORS" caption, count + VIEWS, blinking LIVE tag,
// corner marks and the sliding shine. Only two things were added, both invisible in the normal case:
//   * the count shrinks (never below 12 px) when a very large number would not fit before the right edge;
//   * the same drawing is used for the "NOT SET" / "NO DATA" states, with a status word instead of the count
//     (no VIEWS suffix, no LIVE tag) and the block drawn in the state colour.
// It is used by .github/scripts/views-card.mjs (live count) and lib/status-card.mjs (fallbacks), so the button looks
// the same in every state. Pure SVG + CSS/SMIL animation: GitHub shows it through <img>, where this kind of animation runs.
import { fitSize, textWidth } from "./metrics.mjs";
import { C, cut, esc, fontStyle, patterns, reducedMotion } from "./nikke.mjs";

export const VISITORS = { W: 240, H: 60 };

// value  text drawn big (the count, or a status word)   suffix  small word after it ("VIEWS") or null
// badge  small blinking tag top right ("LIVE") or null   tone    colour of the block and the underline
// label  accessible name                                  desc    optional longer description
export async function renderVisitorsButton({ value, suffix = null, badge = null, tone = C.red, label, desc = "" }) {
  const { W, H } = VISITORS;
  const text = String(value);
  const room = W - 14 - 76 - (suffix ? 7 + textWidth("h6", suffix, 13, 2) : 0);
  const fs = fitSize("d", text, room, 20, 12, 1).size;
  const style = await fontStyle(["d", "h6"]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>${desc ? `\n<desc>${esc(desc)}</desc>` : ""}
<style>${style}
.blink{animation:blink 1.6s ease-in-out infinite}
@keyframes blink{50%{opacity:.25}}
.look{transform-origin:30px 30px;animation:look 4s ease-in-out infinite}
@keyframes look{0%,40%,100%{transform:translateX(0)}50%,60%{transform:translateX(-3px)}70%,80%{transform:translateX(3px)}}
${reducedMotion()}
</style>
<defs>${patterns()}
  <clipPath id="c"><path d="${cut(0, 0, W, H, 12)}"/></clipPath>
  <clipPath id="eye"><path d="M15 30Q30 15 45 30Q30 45 15 30Z"/></clipPath>
  <linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<g clip-path="url(#c)">
  <rect width="${W}" height="${H}" fill="${C.panel}"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="60" height="${H}" fill="${tone}"/>
  <path d="M15 30Q30 15 45 30Q30 45 15 30Z" fill="${C.white}"/>
  <g clip-path="url(#eye)"><g class="look"><circle cx="30" cy="30" r="6.5" fill="${C.red}"/><circle cx="30" cy="30" r="2.6" fill="${C.bg}"/></g></g>
  <path d="M6 6h8M6 6v8M54 54h-8M54 54v-8" stroke="${C.white}" stroke-opacity=".5" fill="none"/>
  <rect x="60" y="${H - 3}" width="${W - 60}" height="3" fill="${tone}" opacity=".5"/>
  <rect x="-80" y="0" width="80" height="${H}" fill="url(#s)" transform="skewX(-20)"><animate attributeName="x" values="-80;${W + 80}" dur="3.5s" begin="1.2s" repeatCount="indefinite"/></rect>
  <rect width="${W}" height="${H}" fill="url(#scan)"/>
</g>
<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, 12)}" fill="none" stroke="${C.line2}" stroke-width="1.5"/>
<text class="h6" x="76" y="24" font-size="11" letter-spacing="3" fill="${C.muted}">VISITORS</text>
<text class="d" x="76" y="47" font-size="${fs}" letter-spacing="1" fill="${C.white}">${esc(text)}${suffix ? `<tspan class="h6" font-size="13" dx="7" letter-spacing="2" fill="${C.muted}">${esc(suffix)}</tspan>` : ""}</text>
${badge ? `<g class="blink"><circle cx="${W - 46}" cy="20" r="3" fill="${C.live}"/><text class="h6" x="${W - 38}" y="24" font-size="11" letter-spacing="2" fill="${C.live}">${esc(badge)}</text></g>` : ""}
</svg>`;
}
