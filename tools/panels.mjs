// Static animated panels (hero, capabilities, arsenal, mission log, divider, footer, social buttons).
// Every panel is a pure function of the resolved profile
// (config/profile.mjs) and the character database: no personal data is written in this file.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clipToWidth, fitSize, textWidth } from "../lib/metrics.mjs";
import { C, barcode, brackets, cut, esc, fontStyle, hex, patterns, plus, reducedMotion } from "../lib/nikke.mjs";
import { ICON_LABELS, show, wrap, wrapItems } from "../lib/ui.mjs";
import { renderLinkButton } from "../lib/link-button.mjs";
import { SOCIAL } from "../lib/profile.mjs";

const up = (s) => String(s).toUpperCase();
const fillFor = (dim, on = C.white) => (dim ? C.muted : on);

// ---------- hero ----------
// Animated WebP drawn behind the logo (assets/hero-animation.webp). It is embedded as a data URI, the only way an
// image can travel inside an SVG that GitHub shows through <img>. A missing file simply leaves the original hero.
const HERO_ANIMATION = "assets/hero-animation.webp";
function heroAnimation(root) {
  const file = join(root, HERO_ANIMATION);
  return existsSync(file) ? `data:image/webp;base64,${readFileSync(file).toString("base64")}` : null;
}

// The hero logo is the monogram in assets/logo-mark.svg (a single traced path). Its path data and viewBox are
// read here so the shape is never redrawn by hand; it is scaled uniformly, so the ratio never changes.
// Without the file the old text logo (brand.logo) is drawn instead.
const LOGO_MARK = "assets/logo-mark.svg";
function logoMark(root) {
  const file = join(root, LOGO_MARK);
  if (!existsSync(file)) return null;
  const svg = readFileSync(file, "utf8");
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/), d = svg.match(/<path[^>]* d="([^"]+)"/);
  return vb && d ? { w: Number(vb[1]), h: Number(vb[2]), d: d[1] } : null;
}

export async function hero({ p, ui, root }) {
  const W = 1200, H = 360, ex = 940, ey = 152, K = 1.06, ANIM = { x: 640, y: 0, w: 560, h: 360 };
  const brand = p.brand, name = show(p.profile.displayName, "YOUR NAME");
  const first = up(name.text);
  const big = fitSize("d", first, 440, 88, 40);
  // Second line: the brand name without the display-name prefix ("Fayren Projects" -> "PROJECTS").
  let sub = up(brand.name);
  if (sub.startsWith(first) && sub.length > first.length) sub = sub.slice(first.length).trim();
  const subFit = fitSize("d", sub, 380, 42, 20);
  const focus = p.profile.focus.length ? p.profile.focus : [""];
  const roles = focus.slice(0, 4).map((t) => show(t, "YOUR FOCUS AREA"));
  const n = roles.length, win = 100 / n;
  const roleEls = roles.map((r, i) => `<text class="h6 role${i === 0 ? " r0" : ""}" x="64" y="257" font-size="18" letter-spacing="2" fill="${fillFor(r.dim)}"${n > 1 ? ` style="animation-delay:${i * 3}s"` : ""}><tspan fill="${C.red}">// </tspan>${esc(clipToWidth("h6", up(r.text), 520, 18, 2))}</text>`).join("");

  const infoRaw = [["CLASS", p.profile.title], ["SQUAD", p.profile.organization], ["SECTOR", p.profile.location]].filter(([, v]) => v);
  // CLASS, SQUAD and SECTOR are laid out one after the other with ONE rule: the next column starts GAP pixels after the
  // drawn end of the previous one (the wider of its label and its value, measured with the real font metrics, font
  // size and letter spacing, without the trailing letter spacing). The vertical separator sits in the middle of that gap.
  // Every value may use at most colW - 28 px (the original limit, so font sizes are unchanged); 3 columns of that width
  // plus 2 gaps are always <= 536 px, so the last column ends before the red stripe at the right of the info row.
  const GAP = 40, colW = Math.floor(536 / Math.max(1, infoRaw.length));
  // exact: also the letter spacing is the real one (1 px at every size), used for values that borrow room below.
  const lay = ([k, v], cap, exact = false) => {
    const s = show(v), raw = up(s.text);
    let fit = fitSize("h7", raw, cap, 21, 13, 1);
    if (exact) { fit = { size: 13, fits: false }; for (let z = 21; z >= 13; z -= 0.5) if (textWidth("h7", raw, z, 1) <= cap - 4) { fit = { size: z, fits: true }; break; } }
    const fs = fit.size, t = fit.fits ? raw : clipToWidth("h7", raw, cap - (exact ? 4 : 0), fs, 1);
    return { k, s, fs, t, fits: fit.fits, w: Math.max(textWidth("h6", k, 13, 3) - 3, textWidth("h7", t, fs, 1) - 1) };
  };
  const infoCols = infoRaw.map((e) => lay(e, colW - 28));
  // A value that did not fit even at the smallest size may borrow the room the other columns leave unused (so a long
  // value is not shortened with "…" while a neighbour is short). Columns that already fit are never touched.
  const tooLong = infoCols.map((c, i) => (c.fits ? -1 : i)).filter((i) => i >= 0);
  const free = 536 - (infoCols.length - 1) * GAP - infoCols.reduce((a, c) => a + c.w, 0);
  if (tooLong.length && free > 0) for (const i of tooLong) infoCols[i] = lay(infoRaw[i], colW - 28 + Math.floor(free / tooLong.length), true);
  let cx = 64;
  const xs = infoCols.map((c) => { const x = Math.round(cx); cx += c.w + GAP; return x; });
  const infoEls = infoCols.map((c, i) => {
    const x = xs[i];
    return `${i ? `<line x1="${x - GAP / 2}" x2="${x - GAP / 2}" y1="290" y2="334" stroke="${C.line}"/>` : ""}<text class="h6" x="${x}" y="304" font-size="13" letter-spacing="3" fill="${C.muted}">${c.k}</text><text class="h7" x="${x}" y="329" font-size="${c.fs}" letter-spacing="1" fill="${fillFor(c.s.dim)}">${esc(c.t)}</text>`;
  }).join("");

  const marquee = `${up(brand.name)}  ·  ${up(brand.edition)}  ·  `;
  const anim = heroAnimation(root);
  const mark = logoMark(root), LOGO_W = 88 * K;
  const logoFit = fitSize("d", brand.logo, 96, 44, 18);
  const poly = `740,0 ${W},0 ${W},${H} 640,${H}`;
  const label = `${up(brand.name)} // ${up(brand.edition)}`;
  return `${ui.svgOpen(W, H, `${brand.name} profile header: ${name.text}`, `${brand.name}: ${brand.edition}`,
    `Profile header for ${name.text}, brand ${brand.name} ${brand.edition}${p.profile.title && !show(p.profile.title).dim ? `, ${p.profile.title}` : ""}.`)}
<style>${await fontStyle(["d", "h6", "h7"])}
.in{opacity:0;animation:in .6s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes in{from{opacity:0;transform:translateX(-28px)}to{opacity:1;transform:none}}
.pop{opacity:0;transform-origin:${ex}px ${ey}px;animation:pop .7s .3s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes pop{from{opacity:0;transform:scale(.6) rotate(-20deg)}to{opacity:1;transform:none}}
.g1,.g2{opacity:0;animation:glitch 5s 2s infinite steps(1)}
.g2{animation-delay:2.07s}
@keyframes glitch{0%{opacity:0}92%{opacity:1;transform:translate(-5px,0)}94%{opacity:1;transform:translate(4px,0)}96%{opacity:1;transform:translate(-2px,0)}98%,100%{opacity:0}}
${n > 1 ? `.role{opacity:0;animation:role ${n * 3}s infinite}
@keyframes role{0%{opacity:0;transform:translateY(8px)}${Math.min(3, win / 6).toFixed(1)}%,${(win - 3).toFixed(1)}%{opacity:1;transform:none}${win.toFixed(1)}%,100%{opacity:0;transform:translateY(-8px)}}` : ""}
.spin{transform-origin:${ex}px ${ey}px;animation:spin 40s linear infinite}
.spin.r{animation-duration:22s;animation-direction:reverse}
@keyframes spin{to{transform:rotate(360deg)}}
.marq{animation:marq 50s linear infinite}
@keyframes marq{to{transform:translateX(-1600px)}}
.b1{animation:b1 6s infinite}.b2{opacity:0;animation:b2 6s infinite}
@keyframes b1{0%,70%{opacity:1}72%,100%{opacity:0}}
@keyframes b2{0%,70%{opacity:0}72%,100%{opacity:1}}
.bbg{animation:bbg 6s infinite}
@keyframes bbg{0%,70%{fill:${C.red}}72%,100%{fill:${C.white}}}
.timer{transform-origin:0 0;animation:timer 10s linear infinite}
@keyframes timer{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.sweep{animation:sweep 6s linear infinite}
@keyframes sweep{from{transform:translateY(-20px)}to{transform:translateY(${H + 20}px)}}
${reducedMotion(".in,.pop,.r0{opacity:1}")}
</style>
<defs>
  <clipPath id="card"><path d="${cut(0, 0, W, H, 32)}"/></clipPath>
  <clipPath id="panel"><polygon points="${poly}"/></clipPath>
  <clipPath id="top"><rect x="0" y="0" width="${W}" height="165"/></clipPath>
  <clipPath id="bot"><rect x="0" y="165" width="${W}" height="${H}"/></clipPath>
  ${patterns()}
  <linearGradient id="animShade" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${C.panel}" stop-opacity=".85"/><stop offset=".5" stop-color="${C.panel}" stop-opacity=".45"/><stop offset="1" stop-color="${C.panel}" stop-opacity=".25"/></linearGradient>
  <linearGradient id="animShadeB" x1="0" x2="0" y1="0" y2="1"><stop offset=".55" stop-color="${C.panel}" stop-opacity="0"/><stop offset="1" stop-color="${C.panel}" stop-opacity=".8"/></linearGradient>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <g opacity=".2" aria-hidden="true"><g class="marq">
    <text class="h7" x="0" y="330" font-size="150" fill="none" stroke="${C.line2}" stroke-width="1.5" textLength="1600" lengthAdjust="spacingAndGlyphs">${esc(marquee)}</text>
    <text class="h7" x="1600" y="330" font-size="150" fill="none" stroke="${C.line2}" stroke-width="1.5" textLength="1600" lengthAdjust="spacingAndGlyphs">${esc(marquee)}</text>
  </g></g>
  <polygon points="${poly}" fill="${C.panel}"/>
  <g clip-path="url(#panel)">
    ${anim ? `<image href="${anim}" x="${ANIM.x}" y="${ANIM.y}" width="${ANIM.w}" height="${ANIM.h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"/>
    <rect x="600" y="0" width="600" height="${H}" fill="url(#animShade)"/>
    <rect x="600" y="0" width="600" height="${H}" fill="url(#animShadeB)"/>` : ""}
    <rect x="600" y="0" width="600" height="${H}" fill="url(#hatch)" opacity=".35"/>
    <path d="${hex(ex, ey, 150)}" fill="none" stroke="${C.line}" stroke-width="1"/>
    <path d="${hex(ex, ey, 190)}" fill="none" stroke="${C.line}" stroke-width="1" stroke-dasharray="3 9"/>
  </g>
  <polygon points="722,0 740,0 640,${H} 622,${H}" fill="${C.red}"/>
  <polygon points="700,0 706,0 606,${H} 600,${H}" fill="${C.red}" opacity=".35"/>

  <g class="pop">
    <circle cx="${ex}" cy="${ey}" r="${+(104 * K).toFixed(1)}" fill="none" stroke="${C.white}" stroke-opacity=".22" stroke-dasharray="2 10" class="spin"/>
    <circle cx="${ex}" cy="${ey}" r="${+(92 * K).toFixed(1)}" fill="none" stroke="${C.red}" stroke-width="3" stroke-dasharray="${+(80 * K).toFixed(1)} ${+(64.3 * K).toFixed(1)}" class="spin r"/>
    <path d="M${ex} ${+(ey - 126 * K).toFixed(1)}v16M${ex} ${+(ey + 110 * K).toFixed(1)}v16M${+(ex - 126 * K).toFixed(1)} ${ey}h16M${+(ex + 110 * K).toFixed(1)} ${ey}h16" stroke="${C.white}" stroke-opacity=".55" stroke-width="2"/>
    <path d="${hex(ex, ey, +(70 * K).toFixed(1))}" fill="${C.bg}" stroke="${C.white}" stroke-opacity=".5"/>
    ${mark
      ? `<path d="${mark.d}" transform="translate(${+(ex - LOGO_W / 2).toFixed(2)} ${+(ey - (LOGO_W * mark.h) / mark.w / 2).toFixed(2)}) scale(${+(LOGO_W / mark.w).toFixed(5)})" fill="#ffffff"/>`
      : `<text class="d" x="${ex}" y="${ey + logoFit.size * 0.34}" text-anchor="middle" font-size="${logoFit.size}" fill="#ffffff">${esc(brand.logo)}</text>`}
  </g>
  ${brackets(+(ex - 107 * K).toFixed(1), +(ey - 128 * K).toFixed(1), +(214 * K).toFixed(1), +(232 * K).toFixed(1), 16, C.white, 1.5, 0.35)}

  <g transform="translate(${ex - 106} 291)">
    <path class="bbg" d="${cut(0, 0, 212, 47, 10)}" fill="${C.red}"/>
    <text class="d b1" x="106" y="31" text-anchor="middle" font-size="21" letter-spacing="4" fill="${C.white}">DEPLOY</text>
    <text class="d b2" x="106" y="31" text-anchor="middle" font-size="21" letter-spacing="4" fill="${C.bg}">ONLINE</text>
  </g>


  <g class="in" style="animation-delay:.1s"><rect x="64" y="58" width="10" height="10" fill="${C.red}"/><text class="h6" x="84" y="68" font-size="16" letter-spacing="4" fill="${C.muted}">${esc(clipToWidth("h6", label, 480, 16, 4))}</text></g>
  <g class="in" style="animation-delay:.2s">
    <text class="d" x="64" y="190" font-size="${big.size}" fill="${fillFor(name.dim)}">${esc(first)}</text>
    <text class="d g1" x="64" y="190" font-size="${big.size}" fill="${C.red}" clip-path="url(#top)">${esc(first)}</text>
    <text class="d g2" x="64" y="190" font-size="${big.size}" fill="${C.silver}" clip-path="url(#bot)">${esc(first)}</text>
  </g>
  <g class="in" style="animation-delay:.4s"><text class="d" x="64" y="234" font-size="${subFit.size}" fill="${C.red}" fill-opacity=".14" stroke="${C.red}" stroke-width="1.5">${esc(sub)}</text></g>
  ${roleEls}
  <g class="in" style="animation-delay:.7s">${infoEls}</g>
  <rect x="0" y="0" width="${W}" height="20" fill="url(#scan)"/>
  <rect class="sweep" x="0" y="0" width="${W}" height="2" fill="${C.white}" opacity=".05"/>
  <rect x="0" y="${H - 5}" width="${W}" height="5" fill="${C.line}"/>
  <rect class="timer" x="0" y="${H - 5}" width="${W}" height="5" fill="${C.red}"/>
</g>
${ui.frameLine(W, H, 32)}
</svg>`;
}

// ---------- capabilities (exactly 4 cards) ----------
const SLOTS = [
  { key: "S1", type: "SKILL 1", charges: 2 },
  { key: "S2", type: "SKILL 2", charges: 2 },
  { key: "S3", type: "SIGNATURE", charges: "sig" },
  { key: "B", type: "BURST SKILL", charges: "ult" },
];

export async function abilities({ p, ui }) {
  const W = 1200, H = 470, cw = 264, ch = 304, gap = 16, top = 134;
  let cards = "";
  for (let i = 0; i < SLOTS.length; i++) {
    const slot = SLOTS[i], c = p.capabilities[i] || { name: "", description: "", technologies: [], operator: "", icon: "" };
    const x = 48 + i * (cw + gap), y = top, ult = slot.charges === "ult";
    const nm = show(c.name, "EMPTY SLOT"), ds = show(c.description, "NO DESCRIPTION YET");
    const techs = c.technologies.join(" · ");
    const tg = techs ? { text: techs, dim: false } : { text: "YOUR TECHNOLOGIES", dim: true };
    const op = ui.charOf(c.operator);
    const iconId = (c.icon && ui.iconId(c.icon)) || c.technologies.map(ui.iconId).find(Boolean) || null;
    const nameFit = fitSize("h7", up(nm.text), cw - 40, 25, 15, 0.5);
    const desc = wrap(ds.text, 28).slice(0, 4).map((l, j) => `<text class="h6" x="${x + 20}" y="${y + 170 + j * 21}" font-size="17" fill="${ds.dim ? C.muted : C.soft}">${esc(l)}</text>`).join("");
    const tags = wrapItems(tg.text, 28).slice(0, 3).map((l, j) => `<text class="m" x="${x + 20}" y="${y + 240 + j * 17}" font-size="14" fill="${tg.dim ? C.muted : C.live}">${esc(l)}</text>`).join("");
    let charges = "";
    const py = y + ch - 30;
    if (typeof slot.charges === "number") {
      for (let k = 0; k < slot.charges; k++) charges += `<rect x="${x + 20 + k * 22}" y="${py}" width="16" height="6" fill="${C.white}"/>`;
    } else if (slot.charges === "sig") {
      charges = `<rect x="${x + 20}" y="${py}" width="60" height="6" fill="${C.line}"/><rect class="sig" x="${x + 20}" y="${py}" width="60" height="6" fill="${C.white}" style="transform-origin:${x + 20}px ${py}px"/>`;
    } else {
      for (let k = 0; k < 7; k++) {
        const px = x + 26 + k * 20;
        charges += `<rect x="${px - 5}" y="${py - 2}" width="10" height="10" transform="rotate(45 ${px} ${py + 3})" fill="none" stroke="${C.red}" stroke-opacity=".5"/>`;
        charges += `<rect class="pip" x="${px - 5}" y="${py - 2}" width="10" height="10" transform="rotate(45 ${px} ${py + 3})" fill="${C.red}" style="animation-delay:${(k * 0.45).toFixed(2)}s"/>`;
      }
      charges += `<text class="h7 ready" x="${x + cw - 20}" y="${py + 9}" text-anchor="end" font-size="14" letter-spacing="3" fill="${C.red}">READY</text>`;
    }
    cards += `<g class="card" style="animation-delay:${(0.2 + i * 0.12).toFixed(2)}s">
  <path d="${cut(x, y, cw, ch, 16)}" fill="${ult ? C.panel2 : C.panel}" stroke="${ult ? C.red : C.line}" stroke-opacity="${ult ? 0.7 : 1}"/>
  <rect x="${x + 16}" y="${y}" width="56" height="3" fill="${C.red}"/>
  <rect x="${x + 20}" y="${y + 22}" width="44" height="44" fill="${ult ? C.red : C.bg}" stroke="${C.red}"/>
  <text class="d" x="${x + 42}" y="${y + 52}" text-anchor="middle" font-size="${slot.key.length > 1 ? 18 : 22}" fill="${C.white}">${slot.key}</text>
  ${ui.avatar(x + 98, y + 44, 15, op)}
  <text class="h6" x="${x + 120}" y="${y + 40}" font-size="10" letter-spacing="2" fill="${C.muted}">ASSIGNED</text>
  <text class="h7" x="${x + 120}" y="${y + 56}" font-size="13" letter-spacing=".5" fill="${op ? C.white : C.muted}">${esc(op ? up(op.name) : "NONE")}</text>
  ${iconId ? `<image href="${ui.icon(iconId)}" x="${x + cw - 68}" y="${y + 20}" width="48" height="48"/>` : ui.monogram(x + cw - 68, y + 20, 48, nm.text.replace(/[^A-Za-z0-9]/g, "") || "?", C.muted)}
  <text class="h7" x="${x + 20}" y="${y + 98}" font-size="13" letter-spacing="3" fill="${ult ? C.red : C.muted}">${slot.type}</text>
  <text class="h7" x="${x + 20}" y="${y + 130}" font-size="${nameFit.size}" letter-spacing=".5" fill="${fillFor(nm.dim)}">${esc(up(nm.text))}</text>
  ${desc}${tags}${charges}
</g>`;
  }
  const summary = p.capabilities.map((c, i) => `${SLOTS[i].key}: ${show(c.name).text}${c.technologies.length ? ` (${c.technologies.join(", ")})` : ""}`).join(". ");
  return `${ui.svgOpen(W, H, "Combat capabilities", "Combat capabilities", `Four capability cards. ${summary}`)}
<style>${await fontStyle(["d", "h6", "h7", "m"])}
.card{opacity:0;animation:rise .6s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.sig{animation:sig 4s ease-in-out infinite}
@keyframes sig{0%{transform:scaleX(0)}70%,100%{transform:scaleX(1)}}
.pip{opacity:0;animation:pip 6s infinite}
@keyframes pip{0%{opacity:0}6%,85%{opacity:1}100%{opacity:0}}
.ready{opacity:0;animation:ready 6s infinite}
@keyframes ready{0%,52%{opacity:0}55%,62%,70%,85%{opacity:1}58%,66%{opacity:.3}100%{opacity:0}}
${reducedMotion(".card,.pip,.ready{opacity:1}")}
</style>
<defs>${patterns()}</defs>
${ui.frame(W, H)}
${ui.sectionHead("CAPABILITIES", `COMBAT CAPABILITIES // ${up(show(p.profile.displayName).text)}`, "ARK-NET // 02")}
<text class="h7" x="1152" y="86" text-anchor="end" font-size="16" letter-spacing="5" fill="${C.red}">ATTACKER CLASS</text>
<line x1="1002" x2="1152" y1="98" y2="98" stroke="${C.line}"/>
${cards}
${ui.frameLine(W, H)}
</svg>`;
}

// ---------- arsenal ----------
export async function arsenal({ p, ui }) {
  const W = 1200, colW = 208, gap = 16, tileH = 54, rowGap = 10, tilesTop = 200;
  const cats = p.skills.categories.slice(0, 5);
  const rows = Math.max(3, ...cats.map((c) => c.items.length));
  const H = tilesTop + rows * (tileH + rowGap) + 30;
  let cols = "", n = 0, equipped = 0;
  const positions = [];
  for (let ci = 0; ci < cats.length; ci++) {
    const c = cats[ci], x = 48 + ci * (colW + gap);
    const lb = show(c.label, "CATEGORY"), op = ui.charOf(c.operator);
    cols += `<text class="d" x="${x}" y="158" font-size="26" letter-spacing="1" fill="${fillFor(!c.weapon)}">${esc(up(c.weapon || "--"))}</text>`;
    cols += `<text class="h7" x="${x}" y="180" font-size="13" letter-spacing="3" fill="${lb.dim ? C.line2 : C.muted}">${esc(clipToWidth("h7", up(lb.text), colW - 4, 13, 3))}</text>`;
    cols += `<rect x="${x}" y="188" width="36" height="2" fill="${C.red}"/>`;
    cols += ui.avatar(x + colW - 18, 156, 17, op);
    if (op) cols += `<text class="h6" x="${x + colW - 42}" y="160" text-anchor="end" font-size="11" letter-spacing="2" fill="${C.muted}">${esc(up(op.name))}</text>`;
    for (let ri = 0; ri < rows; ri++) {
      const y = tilesTop + ri * (tileH + rowGap), item = c.items[ri];
      if (!item) {
        // Ghost slot: shown while a column has fewer items than the tallest one (or none at all).
        if (ri < 3 || c.items.length === 0) cols += `<g opacity="${ri === 0 && c.items.length === 0 ? 1 : 0.5}"><path d="${cut(x, y, colW, tileH, 10)}" fill="none" stroke="${C.line}" stroke-dasharray="4 4"/><text class="h6" x="${x + 16}" y="${y + 33}" font-size="12" letter-spacing="3" fill="${C.line2}">EMPTY SLOT</text></g>`;
        continue;
      }
      const id = ui.iconId(item.id), label = item.label || ICON_LABELS[id] || item.id;
      positions.push([x, y]);
      equipped++;
      cols += `<g class="tile" style="animation-delay:${(0.15 + n * 0.035).toFixed(2)}s">
  <path d="${cut(x, y, colW, tileH, 10)}" fill="${C.panel}" stroke="${C.line}"/>
  ${id ? `<image href="${ui.icon(id)}" x="${x + 12}" y="${y + 11}" width="32" height="32"/>` : ui.monogram(x + 12, y + 11, 32, label)}
  <text class="h7" x="${x + 56}" y="${y + 25}" font-size="${fitSize("h7", up(label), colW - 68, 17, 11, 0.5).size}" letter-spacing=".5" fill="${C.white}">${esc(up(label))}</text>
  <text class="m" x="${x + 56}" y="${y + 43}" font-size="12" fill="${C.muted}">${esc(up(c.weapon || "--"))}-${String(ri + 1).padStart(2, "0")}</text>
</g>`;
      n++;
    }
  }
  const values = positions.map(([x, y]) => `${x} ${y}`).join(";");
  const step = 0.7;
  const sel = positions.length ? `<g class="sel"><g transform="translate(${positions[0][0]} ${positions[0][1]})">
  <animateTransform attributeName="transform" type="translate" values="${values}" dur="${(positions.length * step).toFixed(1)}s" begin="1.4s" repeatCount="indefinite" calcMode="discrete"/>
  <path d="${cut(0, 0, colW, tileH, 10)}" fill="${C.red}" fill-opacity=".1" stroke="${C.red}" stroke-width="2"/>
  <rect x="${colW - 8}" y="${tileH / 2 - 8}" width="3" height="16" fill="${C.red}"/>
</g></g>` : "";
  const summary = cats.map((c) => `${show(c.label).text}: ${c.items.length ? c.items.map((i) => i.label || ICON_LABELS[ui.iconId(i.id)] || i.id).join(", ") : "empty"}`).join(". ");
  return `${ui.svgOpen(W, H, "Arsenal: the tech stack as an equipment loadout", "Arsenal", `Tech stack by category. ${summary}`)}
<style>${await fontStyle(["d", "h6", "h7", "m"])}
.tile{opacity:0;animation:tile .45s ease-out forwards}
@keyframes tile{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.sel{opacity:0;animation:selIn .3s 1.4s forwards}
@keyframes selIn{to{opacity:1}}
${reducedMotion(".tile{opacity:1}.sel{display:none}")}
</style>
<defs>${patterns()}<symbol id="cr" viewBox="0 0 24 24"><path d="${hex(12, 12, 11)}" fill="none" stroke="${C.red}" stroke-width="2"/><path d="${hex(12, 12, 5)}" fill="${C.red}"/></symbol></defs>
${ui.frame(W, H)}
${ui.sectionHead("ARSENAL", "TECH STACK // EQUIPMENT LOADOUT", "ARK-NET // 03")}
<use href="#cr" x="1016" y="57" width="28" height="28"/>
<text class="d" x="1152" y="86" text-anchor="end" font-size="34" fill="${equipped ? C.white : C.muted}">${equipped}</text>
<text class="h6" x="1152" y="110" text-anchor="end" font-size="13" letter-spacing="4" fill="${C.muted}">ITEMS EQUIPPED</text>
${cols}
${sel}
${ui.frameLine(W, H)}
</svg>`;
}

// ---------- mission log ----------
export async function missions({ p, ui }) {
  const W = 1200, H = 290;
  const first = p.projects[0];
  const cur = first ? show(first.name) : { text: "NO MISSION SET", dim: true };
  const train = p.interests.length ? { text: p.interests.join(" · "), dim: false } : { text: "NOT SET", dim: true };
  const set = p.links.filter((l) => l.url); // only links that are really configured (the three buttons always exist)
  const comms = set.length ? { text: set.map((l) => l.label).join(" · "), dim: false } : { text: "NO LINKS SET", dim: true };
  const report = [["CURRENT MISSION", cur], ["TRAINING", train], ["COMMS", comms]];
  const left = report.map(([k, v], i) => `<g class="in" style="animation-delay:${(0.2 + i * 0.15).toFixed(2)}s"><text class="h7" x="48" y="${142 + i * 52}" font-size="13" letter-spacing="3" fill="${C.red}">${k}</text><text class="h6" x="48" y="${166 + i * 52}" font-size="20" fill="${fillFor(v.dim)}">${esc(clipToWidth("h6", v.text, 520, 20))}</text></g>`).join("");
  const killer = up(show(p.profile.displayName, "YOU").text);
  const kx = 624, kw = 528, kh = 44, kgap = 14, ky = 48;
  const nameW = Math.min(110, textWidth("h7", killer, 18, 1));
  let feed = "";
  p.combatFeed.forEach((k, i) => {
    const y = ky + i * (kh + kgap), id = ui.iconId(k.icon), op = ui.charOf(k.operator);
    const ix = kx + 20 + nameW + 12, tx = ix + (id ? 26 + 12 : 0) + 22 + 8, room = kx + kw - (op ? 56 + textWidth("h6", up(op.name), 11, 2) : 24) - tx;
    feed += `<g class="kill" style="animation-delay:${(0.6 + i * 0.55).toFixed(2)}s">
  <path d="${cut(kx, y, kw, kh, 10)}" fill="${C.panel}" stroke="${C.line}"/>
  <rect x="${kx}" y="${y}" width="4" height="${kh - 10}" fill="${C.red}"/>
  <text class="h7" x="${kx + 20}" y="${y + 29}" font-size="18" letter-spacing="1" fill="${C.white}">${esc(clipToWidth("h7", killer, 110, 18, 1))}</text>
  ${id ? `<image href="${ui.icon(id)}" x="${ix}" y="${y + 9}" width="26" height="26"/>` : ""}
  <g transform="translate(${ix + (id ? 38 : 0) + 8} ${y + 22})"><circle r="8" fill="none" stroke="${C.red}" stroke-width="1.6"/><circle r="2.4" fill="${C.red}"/><path d="M-12 0h3M9 0h3M0 -12v3M0 9v3" stroke="${C.red}" stroke-width="1.6"/></g>
  <text class="h7" x="${tx}" y="${y + 29}" font-size="16" letter-spacing=".4" fill="${C.red}">${esc(clipToWidth("h7", up(k.text), room, 16, 0.4))}</text>
  ${op ? `${ui.avatar(kx + kw - 24, y + 22, 13, op)}<text class="h6" x="${kx + kw - 44}" y="${y + 26}" text-anchor="end" font-size="11" letter-spacing="2" fill="${C.muted}">${esc(up(op.name))}</text>` : ""}
</g>`;
  });
  if (!p.combatFeed.length) {
    feed = `<g><path d="${cut(kx, ky, kw, 100, 12)}" fill="none" stroke="${C.line}" stroke-dasharray="4 4"/>
  <text class="h7" x="${kx + 24}" y="${ky + 40}" font-size="14" letter-spacing="3" fill="${C.muted}">NO COMBAT RECORDS YET</text>
  <text class="m" x="${kx + 24}" y="${ky + 66}" font-size="14" fill="${C.line2}">Add entries to combatFeed in config/profile.mjs</text></g>`;
  }
  const desc = `Current mission: ${cur.text}. Training: ${train.text}. Comms: ${comms.text}. ${p.combatFeed.length ? `Combat feed: ${p.combatFeed.map((k) => k.text).join("; ")}.` : "No combat feed entries yet."}`;
  return `${ui.svgOpen(W, H, "Mission log", "Mission log", desc)}
<style>${await fontStyle(["d", "h6", "h7", "m"])}
.in{opacity:0;animation:in .6s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes in{from{opacity:0;transform:translateX(-20px)}to{opacity:1;transform:none}}
.kill{opacity:0;animation:kill 10s infinite}
@keyframes kill{0%{opacity:0;transform:translateX(40px)}4%{opacity:1;transform:none}78%{opacity:1;transform:none}86%,100%{opacity:0;transform:none}}
${reducedMotion(".in,.kill{opacity:1}")}
</style>
<defs>${patterns()}</defs>
${ui.frame(W, H)}
${ui.sectionHead("MISSION LOG", "OPERATION REPORT", "", 34)}
${left}
<line x1="592" x2="592" y1="48" y2="${H - 48}" stroke="${C.line}"/>
${feed}
${ui.frameLine(W, H)}
</svg>`;
}

// ---------- divider: roll-call ticker with every name ----------
export async function divider({ ui, chars }) {
  const W = 1200, H = 28, cx = W / 2, cy = H / 2;
  const strip = chars.list.map((c) => up(c.name)).join("  ·  ") + "  ·  ";
  const SPAN = Math.round(strip.length * 9.6);
  const text = (x) => `<text class="h6" x="${x}" y="${cy + 4}" font-size="11" letter-spacing="4" textLength="${SPAN}" lengthAdjust="spacing" fill="${C.muted}">${esc(strip)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Character roll call: ${chars.list.length} names scroll past">
<title>Character roll call</title>
<desc>Scrolling ticker of all ${chars.list.length} character names in the database. Decorative.</desc>
<style>${await fontStyle(["h6"])}
.dm{transform-origin:${cx}px ${cy}px;animation:dm 2.4s ease-in-out infinite}@keyframes dm{50%{transform:scale(.6)}}
.ticker{animation:ticker ${Math.round(SPAN / 40)}s linear infinite}@keyframes ticker{to{transform:translateX(-${SPAN}px)}}
${reducedMotion()}</style>
<defs>
  <linearGradient id="fadeL" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff"/><stop offset=".88" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="m"><rect x="20" y="0" width="${cx - 90}" height="${H}" fill="url(#fadeL)"/><rect x="${cx + 70}" y="0" width="${cx - 90}" height="${H}" fill="url(#fadeL)"/></mask>
</defs>
<g mask="url(#m)"><g class="ticker">${text(0)}${text(SPAN)}</g></g>
<path d="M${cx - 60} ${cy}H${cx - 26}M${cx + 26} ${cy}H${cx + 60}" stroke="${C.red}" stroke-width="2"/>
<g transform="rotate(45 ${cx} ${cy})"><rect class="dm" x="${cx - 6}" y="${cy - 6}" width="12" height="12" fill="${C.red}"/></g>
</svg>`;
}

// ---------- footer: mission complete + signature ----------
export async function footer({ p, ui }) {
  const W = 1200, H = 262, cx = W / 2, brand = p.brand;
  const small = "THANKS FOR STOPPING BY  ·  SEE YOU NEXT SORTIE";
  const slots = p.roster.footer.map(ui.charOf);
  const L = slots.slice(0, 3), R = slots.slice(3, 6);
  const pw = 76, ph = 138, py = 56;
  const plates = [...L.map((c, i) => c && ui.plate(52 + i * (pw + 8), py, pw, ph, c)), ...R.map((c, i) => c && ui.plate(W - 52 - 3 * pw - 16 + i * (pw + 8), py, pw, ph, c))].filter(Boolean).join("");
  const sig = up(brand.signature);
  return `${ui.svgOpen(W, H, `Mission complete. Signed ${brand.signature}.`, "Mission complete", `Footer: victory banner and signature ${brand.signature}, ${brand.name} ${brand.edition}.`)}
<style>${await fontStyle(["d", "h7"])}
.v{opacity:0;transform-origin:${cx}px 120px;animation:v .8s .2s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes v{from{opacity:0;transform:scale(1.3)}to{opacity:1;transform:none}}
.ln{transform-origin:${cx}px 0;transform:scaleX(0);animation:ln .9s .5s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes ln{to{transform:scaleX(1)}}
.fade{opacity:0;animation:fade .6s 1s forwards}
@keyframes fade{to{opacity:1}}
.pls{opacity:0;animation:fade .6s 1.2s forwards}
${reducedMotion(".v,.fade,.pls{opacity:1}.ln{transform:none}")}
</style>
<defs>
  <clipPath id="card"><path d="${cut(0, 0, W, H, 28)}"/></clipPath>
  ${patterns()}${plates ? ui.plateDefs : ""}
  <linearGradient id="shine" x1="0" x2="${W}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="${C.white}"/><stop offset=".46" stop-color="${C.white}"/><stop offset=".5" stop-color="${C.red}"/><stop offset=".54" stop-color="${C.white}"/><stop offset="1" stop-color="${C.white}"/>
    <animateTransform attributeName="gradientTransform" type="translate" values="-1200 0;1200 0" dur="5s" begin="1.2s" repeatCount="indefinite"/>
  </linearGradient>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <path d="${hex(cx, 125, 190)}" fill="none" stroke="${C.line}" stroke-width="1"/>
  <path d="${hex(cx, 125, 150)}" fill="none" stroke="${C.line}" stroke-width="1" stroke-dasharray="3 9"/>
  <polygon points="${cx - 330},66 ${cx + 360},66 ${cx + 330},166 ${cx - 360},166" fill="${C.red}" opacity=".08"/>
  <text class="h7 fade" x="${cx}" y="48" text-anchor="middle" font-size="18" letter-spacing="4" fill="${C.muted}">MISSION COMPLETE  <tspan fill="${C.red}">//</tspan>  ${esc(up(brand.name))}</text>
  <g class="ln"><rect x="${cx - 330}" y="146" width="150" height="3" fill="${C.red}"/><rect x="${cx + 180}" y="146" width="150" height="3" fill="${C.red}"/></g>
  <text class="d v" x="${cx}" y="150" text-anchor="middle" font-size="88" letter-spacing="6" fill="url(#shine)">VICTORY</text>
  <text class="h7 fade" x="${cx}" y="196" text-anchor="middle" font-size="18" letter-spacing="4" fill="${C.muted}">${esc(small)}</text>
  <text class="d fade" x="${cx}" y="236" text-anchor="middle" font-size="18" letter-spacing="6" fill="${C.red}">${esc(sig)}</text>
  <g class="pls">${plates}</g>
  <rect x="0" y="0" width="${W}" height="${H}" fill="url(#scan)"/>
</g>
${ui.frameLine(W, H)}
</svg>`;
}

// ---------- social buttons (the three fixed links: INSTAGRAM, TIKTOK, DISCORD) ----------
// Drawn by lib/link-button.mjs: the same 240x60 size as the VISITORS counter, so the four fit one row.
export async function socialButton({ root }, key, n) {
  const s = SOCIAL[key];
  const d = readFileSync(join(root, "assets", "icons", `${s.icon}-path.txt`), "utf8").trim();
  return renderLinkButton({ title: s.label, code: `COMMS // ${String(n).padStart(2, "0")}`, mark: { d, rule: s.rule }, desc: `Link button: ${s.label}.` });
}
