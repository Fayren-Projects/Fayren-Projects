// The NIKKE link button: red icon block, "COMMS // 0N" caption, name, animated arrow. This is the original 240x60 design,
// unchanged, used by INSTAGRAM, TIKTOK and DISCORD (tools/panels.mjs). The VISITORS counter (lib/visitors-button.mjs) is
// the same 240x60 size, so the README can show all four in ONE row by giving each a percentage width (tools/readme.mjs).
import { textWidth } from "./metrics.mjs";
import { C, cut, esc, fontStyle, patterns, reducedMotion } from "./nikke.mjs";

export const BUTTON = { W: 240, H: 60 };

// 24x24 glyph in the 60x60 red block (26 px, centred).
export const glyph = ({ d, rule = "nonzero" }, fill = C.white) =>
  `<path d="${d}" fill="${fill}"${rule === "evenodd" ? ' fill-rule="evenodd"' : ""} transform="translate(17 17) scale(1.083)"/>`;

// title  name drawn big (INSTAGRAM ...), also the accessible name
// code   caption above it, e.g. "COMMS // 01"
// mark   { d, rule }  24x24 glyph
// tone   accent colour of the block and underline
export async function renderLinkButton({ title, code, mark, tone = C.red, desc = "" }) {
  const { W, H } = BUTTON;
  // The name must end before the arrow (x = W - 34).
  let fs = 19;
  while (fs > 12 && textWidth("d", title, fs, 2) > W - 76 - 42) fs -= 0.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<desc>${esc(desc || `Link button: ${title}.`)}</desc>
<style>${await fontStyle(["d", "h6"])}
.go{animation:go 1.6s ease-in-out infinite}
@keyframes go{50%{transform:translateX(4px)}}
${reducedMotion()}
</style>
<defs>
  <clipPath id="c"><path d="${cut(0, 0, W, H, 12)}"/></clipPath>
  <linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  ${patterns()}
</defs>
<g clip-path="url(#c)">
  <rect width="${W}" height="${H}" fill="${C.panel}"/>
  <rect width="${W}" height="${H}" fill="url(#scan)"/>
  <rect width="60" height="${H}" fill="${tone}"/>
  ${glyph(mark)}
  <rect x="60" y="${H - 3}" width="${W - 60}" height="3" fill="${tone}" opacity=".5"/>
  <rect x="-80" y="0" width="80" height="${H}" fill="url(#s)" transform="skewX(-20)"><animate attributeName="x" values="-80;${W + 80}" dur="3.5s" repeatCount="indefinite"/></rect>
</g>
<path d="${cut(0.75, 0.75, W - 1.5, H - 1.5, 12)}" fill="none" stroke="${C.line2}" stroke-width="1.5"/>
<text class="h6" x="76" y="24" font-size="11" letter-spacing="3" fill="${C.muted}">${esc(code)}</text>

<text class="d" x="76" y="47" font-size="${fs}" letter-spacing="2" fill="${C.white}">${esc(title)}</text>
<g class="go"><path d="M${W - 34} 22l8 8-8 8M${W - 26} 22l8 8-8 8" fill="none" stroke="${tone}" stroke-width="2.5"/></g>
</svg>`;
}
