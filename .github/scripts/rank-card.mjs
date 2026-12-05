// Draws the "Operational Evaluation" card (a NIKKE-style ARK ranking panel) from the contributions
// of the last 365 days.
// Run by the "Profile cards" workflow through .github/scripts/generate-cards.mjs.
// The insignia are vector (lib/nikke.mjs rankEmblem), so no image assets are needed.
import { fetchRetry, httpError } from "../../lib/http.mjs";
import { C, cham, esc, fontFace, fontStyle, hex, patterns, plus, rankEmblem, reducedMotion, uniq } from "../../lib/nikke.mjs";

// Other cards import these from here.
export { C, cham, fontFace, uniq };

// Contributions needed to reach division 1 of each tier; each tier splits its range into 3 divisions.
const TIERS = [
  { name: "RECRUIT", min: 0, color: "#8b919a" },
  { name: "SENTRY", min: 75, color: "#b0875f" },
  { name: "VETERAN", min: 200, color: "#c9d0d8" },
  { name: "VANGUARD", min: 360, color: "#cfae5f" },
  { name: "ELITE", min: 550, color: "#62b6c4" },
  { name: "CAPTAIN", min: 780, color: "#a98bd0" },
  { name: "COMMANDER", min: 1050, color: "#6fbf95" },
  { name: "MARSHAL", min: 1350, color: "#e5636b" },
  { name: "VICTORY", min: 1800, color: "#f3e3a8" },
];
export { TIERS };

export function rankFor(total) {
  let t = 0;
  while (t + 1 < TIERS.length && total >= TIERS[t + 1].min) t++;
  const tier = TIERS[t];
  if (tier.name === "VICTORY") return { tier, t, division: 0, rr: 100, next: null, toNext: 0 };
  const span = (TIERS[t + 1].min - tier.min) / 3;
  const division = Math.min(3, Math.floor((total - tier.min) / span) + 1);
  const floor = tier.min + span * (division - 1);
  const ceil = floor + span;
  const rr = Math.floor(((total - floor) / span) * 100);
  const next = division < 3 ? `${tier.name} ${division + 1}` : t + 1 === TIERS.length - 1 ? "VICTORY" : `${TIERS[t + 1].name} 1`;
  return { tier, t, division, rr, next, toNext: Math.ceil(ceil - total) };
}

export async function fetchTotal(user) {
  const res = await fetchRetry(`https://github.com/users/${encodeURIComponent(user)}/contributions`, { headers: { "User-Agent": "fayren-profile-cards" } });
  if (!res.ok) throw httpError(res, "contributions page");
  const html = await res.text();
  const m = html.match(/id="js-contribution-activity-description"[^>]*>\s*([\d,]+)\s+contributions?/);
  if (!m) throw new Error("could not find the contribution total (GitHub page layout changed?)");
  return Number(m[1].replace(/,/g, ""));
}

export async function renderRankCard(total) {
  const W = 400, H = 229;
  const r = rankFor(total);
  const { tier } = r;
  const top = tier.name === "VICTORY";
  const rankName = top ? "VICTORY" : `${tier.name} ${r.division}`;
  const totalText = `${total.toLocaleString("en-US")} CONTRIBUTIONS`;
  const syncText = top ? "MAX SYNC" : `${r.rr} / 100 SYNC`;
  const nextText = top ? "MISSION COMPLETE" : `${r.toNext} TO ${r.next}`;

  const style = await fontStyle(["d", "h6", "h7"]);
  const ex = 80, ey = 118, barX = 150, barW = 230;
  const nameSize = Math.min(30, Math.floor(barW / (rankName.length * 0.86)));
  const fillW = (barW * r.rr) / 100;

  // Tier ladder: nine small hexes along the bottom, lit up to the current tier.
  const lx0 = 40, lstep = 40.5;
  const ladder = TIERS.map((t, i) => {
    const x = lx0 + i * lstep;
    const on = i <= r.t, cur = i === r.t;
    const link = i < TIERS.length - 1 ? `<line x1="${x + 8}" x2="${x + lstep - 8}" y1="205" y2="205" stroke="${i < r.t ? TIERS[i + 1].color : C.line}" stroke-opacity="${i < r.t ? 0.7 : 1}"/>` : "";
    return `<path d="${hex(x, 205, cur ? 7.5 : 5.5)}" fill="${t.color}" fill-opacity="${on ? 1 : 0.18}" ${cur ? `stroke="${C.white}" stroke-width="1"` : ""}/>${cur ? `<path d="${hex(x, 205, 11)}" fill="none" stroke="${t.color}" stroke-opacity=".6"/>` : ""}${link}`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Rank ${esc(rankName)}: ${total} contributions in the last 365 days">
<title>${esc(rankName)}</title>
<desc>Contribution rank card: ${esc(rankName)}, ${total} contributions in the last 365 days, ${esc(syncText.toLowerCase())}.</desc>
<style>${style}
.glow{transform-origin:${ex}px ${ey}px;animation:glow 3.4s ease-in-out infinite}
@keyframes glow{50%{transform:scale(1.12);opacity:.5}}
.em{transform-origin:${ex}px ${ey}px;opacity:0;animation:em .7s .1s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes em{from{opacity:0;transform:scale(.7)}to{opacity:1;transform:none}}
.in{opacity:0;animation:in .5s .25s forwards}
@keyframes in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
.bar{transform-origin:${barX}px 0;transform:scaleX(0);animation:bar 1.2s .5s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes bar{to{transform:scaleX(1)}}
${reducedMotion(".em,.in{opacity:1}.bar{transform:none}")}
</style>
<defs>${patterns()}
  <radialGradient id="g"><stop offset="0" stop-color="${tier.color}" stop-opacity=".4"/><stop offset="1" stop-color="${tier.color}" stop-opacity="0"/></radialGradient>
  <linearGradient id="shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <clipPath id="barClip"><rect x="${barX}" y="154" width="${fillW}" height="6"/></clipPath>
</defs>
<path d="${cham(0.75, 0.75, W - 1.5, H - 1.5, 18)}" fill="${C.bg}" stroke="${C.line}" stroke-width="1.5"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="url(#grid)"/>
<rect x="20" y="19" width="4" height="15" fill="${C.red}"/>
<text class="h7" x="32" y="31" font-size="13" letter-spacing="2.6" fill="${C.white}">OPERATIONAL EVALUATION</text>
<text class="h6" x="${W - 22}" y="31" text-anchor="end" font-size="11" letter-spacing="2" fill="${C.muted}">LAST 365 DAYS</text>
<line x1="20" x2="${W - 20}" y1="42" y2="42" stroke="${C.line}"/>
<rect x="20" y="41" width="40" height="2" fill="${C.red}"/>
${plus(W - 20, 42, 3)}
<circle class="glow" cx="${ex}" cy="${ey}" r="62" fill="url(#g)"/>
<path d="M${ex - 66} ${ey}h8M${ex + 58} ${ey}h8M${ex} ${ey - 66}v8M${ex} ${ey + 58}v8" stroke="${C.silver}" stroke-opacity=".45"/>
<g class="em"><g transform="translate(${ex} ${ey})">${rankEmblem(r.t, r.division, tier.color, 52)}</g></g>
<g class="in">
<text class="h6" x="${barX}" y="72" font-size="11" letter-spacing="3" fill="${C.muted}">// CURRENT RANK</text>
<text class="d" x="${barX}" y="106" font-size="${nameSize}" letter-spacing=".5" fill="${tier.color}">${esc(rankName)}</text>
<text class="h7" x="${barX}" y="134" font-size="15" letter-spacing="1" fill="${C.white}">${esc(totalText)}</text>
</g>
<rect x="${barX}" y="154" width="${barW}" height="6" fill="${C.panel2}" stroke="${C.line}" stroke-width=".75"/>
${[0.25, 0.5, 0.75].map((p) => `<line x1="${barX + barW * p}" x2="${barX + barW * p}" y1="154" y2="160" stroke="${C.bg}" stroke-width="1.5"/>`).join("")}
<g class="bar"><rect x="${barX}" y="154" width="${fillW}" height="6" fill="${tier.color}"/>
  <rect x="${barX - 60}" y="154" width="60" height="6" fill="url(#shine)" clip-path="url(#barClip)"><animate attributeName="x" values="${barX - 60};${barX + barW}" dur="2.6s" begin="1.8s" repeatCount="indefinite"/></rect></g>
<text class="h7" x="${barX}" y="180" font-size="13" letter-spacing="1" fill="${C.white}">${esc(syncText)}</text>
<text class="h6" x="${W - 20}" y="180" text-anchor="end" font-size="11" letter-spacing="1.5" fill="${C.muted}">${esc(nextText)}</text>
<line x1="20" x2="${W - 20}" y1="192" y2="192" stroke="${C.line}"/>
${ladder}
<rect width="${W}" height="${H}" fill="url(#scan)" pointer-events="none"/>
</svg>`;
}
