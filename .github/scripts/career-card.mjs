// Draws the "Personnel Record" card (NIKKE-style ARK file): contributions, streaks, combat stats and languages.
// Replaces the github-readme-stats and streak-stats cards.
// What each number covers (the card's labels say the same, keep them in step):
//   TOTAL CONTRIBUTIONS, streaks, sparkline, badges  public + private contribution COUNTS, all days since the account was
//                                                    created, from the shared snapshot in lib/contributions.mjs
//   COMMITS         commits in the same last-year window as the Rank card (GitHub's own window, passed explicitly): the
//                   totalCommitContributions count of contributionsCollection. That query has no privacy filter, so the label
//                   says PUBLIC + PRIVATE: it is what GitHub counts for the account. Private work is in it only as far as GitHub
//                   includes it for a read:user token (no `repo` scope, on purpose) and the profile setting "Include private
//                   contributions on my profile". GitHub's documentation defines the field only as "how many commits were made
//                   by the user in this time span" and reports contributions the caller cannot access separately
//                   (restrictedContributionsCount, never requested here), so how much private work this number holds has not
//                   been checked against the live API. Only a count is read: never a repository, URL or message.
//   PULL REQUESTS / ISSUES   public, all time (search "is:public")
//   STARS EARNED    public repositories you own (forks left out)
//   CONTRIBUTED TO  public repositories, "recently" (GitHub gives this field no date window, so the card does not claim one)
//   LANGUAGES       public repositories you own (forks left out)
// Counts only: no repository name, URL or message is ever requested.
// Run by the profile workflow through .github/scripts/generate-cards.mjs.
import { graphql } from "../../lib/contributions.mjs";
import { C, cham, rankFor } from "./rank-card.mjs";
import { barcode, brackets, esc, fontStyle, patterns, plus, rankEmblem, reducedMotion } from "../../lib/nikke.mjs";

const SOFT = C.soft, ROW = C.panel2;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// `snapshot` is the result of fetchContributions(): createdAt, the validated daily history and the last-year window.
export async function fetchStats(user, token, snapshot) {
  const REPOS = `nodes { stargazerCount languages(first:10, orderBy:{field:SIZE, direction:DESC}) { edges { size node { name color } } } } pageInfo { hasNextPage endCursor }`;
  // "last year" is the window GitHub itself used for the profile graph, passed explicitly so the period is proven.
  const base = await graphql(token, `query($login:String!, $prs:String!, $issues:String!, $from:DateTime!, $to:DateTime!) {
    user(login:$login) {
      repositories(ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC, first:100) { ${REPOS} }
      repositoriesContributedTo(first:1, privacy:PUBLIC, contributionTypes:[COMMIT, PULL_REQUEST, ISSUE, REPOSITORY]) { totalCount }
      contributionsCollection(from:$from, to:$to) { totalCommitContributions }
    }
    prs: search(query:$prs, type:ISSUE, first:0) { issueCount }
    issues: search(query:$issues, type:ISSUE, first:0) { issueCount }
  }`, { login: user, prs: `author:${user} type:pr is:public`, issues: `author:${user} type:issue is:public`, from: snapshot.window.startedAt, to: snapshot.window.endedAt });
  const u = base.user;
  if (!u) throw new Error("GitHub user not found (check the username)");

  // Every public repository counts: follow the pages instead of silently stopping at 100.
  const repos = [...u.repositories.nodes];
  let page = u.repositories.pageInfo;
  for (let i = 0; page?.hasNextPage; i++) {
    if (i >= 9) throw new Error("more than 1000 public repositories: stars and languages would be incomplete");
    const more = await graphql(token, `query($login:String!, $after:String!) { user(login:$login) { repositories(ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC, first:100, after:$after) { ${REPOS} } } }`, { login: user, after: page.endCursor });
    repos.push(...more.user.repositories.nodes);
    page = more.user.repositories.pageInfo;
  }

  const langs = {};
  let stars = 0;
  for (const r of repos) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      langs[e.node.name] ??= { size: 0, color: e.node.color || C.muted };
      langs[e.node.name].size += e.size;
    }
  }
  const langTotal = Object.values(langs).reduce((a, l) => a + l.size, 0) || 1;
  const languages = Object.entries(langs)
    .map(([name, l]) => ({ name, color: l.color, pct: (l.size / langTotal) * 100 }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 8);

  const stats = {
    createdAt: snapshot.createdAt,
    days: snapshot.days,
    stars,
    languages,
    commits: u.contributionsCollection?.totalCommitContributions,
    prs: base.prs?.issueCount,
    issues: base.issues?.issueCount,
    contributedTo: u.repositoriesContributedTo?.totalCount,
  };
  // A missing or malformed number is a failed fetch, never a card that says "undefined" or a made-up 0.
  for (const k of ["stars", "commits", "prs", "issues", "contributedTo"]) if (!Number.isInteger(stats[k]) || stats[k] < 0) throw new Error(`GitHub returned no valid ${k} count`);
  return stats;
}

// Achievement badges, earned from the last 365 days of contributions.
export function ceremonies(days) {
  const year = days.slice(-365);
  let run = 0, best = 0, gap = 0, comeback = false;
  for (const d of year) {
    if (d.contributionCount > 0) {
      run++; best = Math.max(best, run);
      if (gap >= 30) comeback = true;
      gap = 0;
    } else { run = 0; gap++; }
  }
  const weekend = (d) => [0, 6].includes(new Date(`${d.date}T00:00:00Z`).getUTCDay());
  return [
    { name: "BULWARK", rule: "7-DAY STREAK", earned: best >= 7 },
    { name: "FULL BURST", rule: "5+ IN ONE DAY", earned: year.some((d) => d.contributionCount >= 5) },
    { name: "RESURFACE", rule: "BACK AFTER 30+ DAYS", earned: comeback },
    { name: "OVERTIME", rule: "10+ ON A WEEKEND", earned: year.some((d) => weekend(d) && d.contributionCount >= 10) },
  ];
}

export function streaks(days) {
  let longest = { len: 0, start: null, end: null };
  let run = { len: 0, start: null };
  for (const d of days) {
    if (d.contributionCount > 0) {
      run = run.len ? { len: run.len + 1, start: run.start } : { len: 1, start: d.date };
      if (run.len > longest.len) longest = { len: run.len, start: run.start, end: d.date };
    } else run = { len: 0, start: null };
  }
  // Today not having a contribution yet doesn't break the streak.
  let i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i--;
  let cur = { len: 0, start: null, end: i >= 0 ? days[i].date : null };
  while (i >= 0 && days[i].contributionCount > 0) { cur.len++; cur.start = days[i].date; i--; }
  return { current: cur, longest };
}

const fmt = (iso, year = false) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${year ? `, ${y}` : ""}`;
};
const range = (s, e, year) => (!s ? "NO ACTIVE STREAK" : s === e ? fmt(s, year) : `${fmt(s)} – ${fmt(e, year)}`);
const badgeFor = (n) => (n === 0 ? "NO STREAK" : n === 1 ? "FIRST SORTIE" : n < 5 ? `${n}-CHAIN` : "FULL BURST");

function ceremonyBadge(c, x, y) {
  const w = 108, h = 50, on = c.earned;
  return `<g opacity="${on ? 1 : 0.55}"><title>${esc(c.name)}: ${c.rule.toLowerCase()}${on ? "" : " (locked)"}</title>
  <path d="${cham(x, y, w, h, 9)}" fill="${on ? "#221e12" : C.panel}" stroke="${on ? C.gold : C.line}"/>
  ${on ? `<path d="${cham(x, y, w, h, 9)}" fill="none" stroke="${C.gold}" stroke-width="2" opacity="0"><animate attributeName="opacity" values="0;.9;0" dur="2.6s" repeatCount="indefinite"/></path>` : ""}
  <rect x="${x}" y="${y + 12}" width="3" height="${h - 24}" fill="${on ? C.gold : C.line2}"/>
  <text class="h7" x="${x + w / 2 + 1}" y="${y + 22}" text-anchor="middle" font-size="15" letter-spacing="1" fill="${on ? C.gold : C.muted}">${esc(c.name)}</text>
  <text class="h6" x="${x + w / 2 + 1}" y="${y + 38}" text-anchor="middle" font-size="8.5" letter-spacing=".5" fill="${on ? C.white : C.muted}">${on ? c.rule : "LOCKED"}</text>
</g>`;
}

export async function renderCareerCard(stats, last365) {
  const W = 1200, H = 552;
  const total = stats.days.reduce((a, d) => a + d.contributionCount, 0);
  const { current, longest } = streaks(stats.days);
  const r = rankFor(last365);
  const top = r.tier.name === "VICTORY";
  const rankName = top ? "VICTORY" : `${r.tier.name} ${r.division}`;
  const rankSub = top ? "LAST 365 DAYS" : `${r.rr} SYNC  ·  LAST 365 DAYS`;
  const since = `${fmt(stats.createdAt.slice(0, 10), true)} – PRESENT`;
  const badge = badgeFor(current.len);
  const cer = ceremonies(stats.days);

  const kpis = [
    { label: "TOTAL CONTRIBUTIONS", value: total.toLocaleString("en-US"), unit: "", sub: since },
    { label: "CURRENT STREAK", value: String(current.len), unit: current.len === 1 ? "DAY" : "DAYS", sub: range(current.start, current.end, false), hot: true },
    { label: "LONGEST STREAK", value: String(longest.len), unit: longest.len === 1 ? "DAY" : "DAYS", sub: range(longest.start, longest.end, true) },
  ];
  const rows = [
    ["COMMITS", "LAST YEAR · PUBLIC + PRIVATE", stats.commits],
    ["PULL REQUESTS", "ALL TIME · PUBLIC", stats.prs],
    ["ISSUES", "ALL TIME · PUBLIC", stats.issues],
    ["STARS EARNED", "PUBLIC REPOS", stats.stars],
    ["CONTRIBUTED TO", "RECENT · PUBLIC", stats.contributedTo],
  ];
  const langs = stats.languages;

  const style = await fontStyle(["d", "h6", "h7", "m"]);

  // KPI row
  const kw = 357, kh = 150, ky = 136;
  let kpiEls = "";
  kpis.forEach((k, i) => {
    const x = 48 + i * (kw + 16);
    const vsize = k.value.length > 6 ? 40 : 46;
    kpiEls += `<g class="rise" style="animation-delay:${(0.15 + i * 0.1).toFixed(2)}s">
  <path d="${cham(x, ky, kw, kh, 16)}" fill="${C.panel}" stroke="${k.hot ? C.red : C.line}" stroke-opacity="${k.hot ? 0.85 : 1}"/>
  <rect x="${x}" y="${ky + 14}" width="3" height="40" fill="${C.red}"/>
  <text class="h7" x="${x + 24}" y="${ky + 34}" font-size="13" letter-spacing="3" fill="${C.muted}">// ${k.label}</text>
  <text class="d" x="${x + 24}" y="${ky + 100}" font-size="${vsize}" fill="${k.hot ? C.red : C.white}">${esc(k.value)}${k.unit ? `<tspan class="h7" font-size="18" dx="8" letter-spacing="2" fill="${C.muted}">${k.unit}</tspan>` : ""}</text>
  <text class="h6" x="${x + 24}" y="${ky + 130}" font-size="14" letter-spacing="1.5" fill="${SOFT}">${esc(k.sub)}</text>
  ${plus(x + kw - 16, ky + kh - 16, 3, C.muted, 0.5)}
</g>`;
  });
  // Badge on the current streak panel, sparkline of the last 20 weeks on the total panel.
  const bx = 48 + kw + 16, bw = badge.length * 9 + 28;
  kpiEls += `<g class="badge"><path d="${cham(bx + kw - 24 - bw, ky + 20, bw, 26, 7)}" fill="${current.len ? C.red : C.line}"/><text class="h7" x="${bx + kw - 24 - bw / 2}" y="${ky + 38}" text-anchor="middle" font-size="14" letter-spacing="2" fill="${C.white}">${badge}</text></g>`;
  const weeks = [];
  for (let i = stats.days.length - 1; i >= 0 && weeks.length < 140; i--) weeks.push(stats.days[i].contributionCount);
  const weekly = [];
  for (let i = 0; i < 20; i++) weekly.unshift(weeks.slice(i * 7, i * 7 + 7).reduce((a, b) => a + b, 0));
  const maxW = Math.max(1, ...weekly);
  const sx = 48 + kw - 24 - 20 * 5.5 + 1.5, sy = ky + 104;
  const spark = weekly
    .map((v, i) => {
      const h = Math.max(2, (v / maxW) * 56);
      return `<rect class="bar" x="${(sx + i * 5.5).toFixed(1)}" y="${(sy - h).toFixed(1)}" width="3.5" height="${h.toFixed(1)}" fill="${i === weekly.length - 1 ? C.red : C.silver}" fill-opacity="${i === weekly.length - 1 ? 1 : 0.55}" style="animation-delay:${(0.5 + i * 0.03).toFixed(2)}s;transform-origin:0 ${sy}px"/>`;
    })
    .join("");
  const sparkLabel = `<text class="h6" x="${sx}" y="${sy + 18}" font-size="10" letter-spacing="2" fill="${C.muted}">LAST 20 WEEKS</text><line x1="${sx}" x2="${sx + 108}" y1="${sy + 3}" y2="${sy + 3}" stroke="${C.line2}"/>`;

  // Combat stats
  const py = 302, ph = 226;
  const lw = 540;
  let rowEls = "";
  rows.forEach(([label, note, value], i) => {
    const y = py + 52 + i * 32;
    rowEls += `<g class="fade" style="animation-delay:${(0.5 + i * 0.08).toFixed(2)}s">
  ${i % 2 === 0 ? `<path d="${cham(72, y, lw - 48, 28, 6)}" fill="${ROW}"/>` : ""}
  <text class="h6" x="86" y="${y + 19}" font-size="16" letter-spacing="1" fill="${SOFT}">${label}${note ? `<tspan font-size="12" dx="8" letter-spacing="2" fill="${C.muted}">${note}</tspan>` : ""}</text>
  <text class="d" x="${48 + lw - 38}" y="${y + 21}" text-anchor="end" font-size="18" fill="${C.white}">${esc(value)}</text>
</g>`;
  });

  // Languages
  const lx = 604, lwR = 548, barX = lx + 24, barW = lwR - 48;
  let acc = 0;
  const segs = langs
    .map((l) => {
      const w = (l.pct / 100) * barW;
      const el = `<rect x="${(barX + acc).toFixed(1)}" y="${py + 54}" width="${Math.max(0, w - 2).toFixed(1)}" height="10" fill="${esc(l.color)}"/>`;
      acc += w;
      return el;
    })
    .join("");
  const colW = (barW - 24) / 2;
  const langEls = langs
    .map((l, i) => {
      const x = barX + (i % 2) * (colW + 24);
      const y = py + 100 + Math.floor(i / 2) * 30;
      return `<g class="fade" style="animation-delay:${(0.7 + i * 0.06).toFixed(2)}s"><rect x="${x}" y="${y - 10}" width="9" height="9" transform="rotate(45 ${x + 4.5} ${y - 5.5})" fill="${esc(l.color)}"/><text class="h7" x="${x + 20}" y="${y}" font-size="16" letter-spacing=".5" fill="${C.white}">${esc(l.name.toUpperCase())}</text><text class="m" x="${x + colW}" y="${y}" text-anchor="end" font-size="15" fill="${C.muted}">${l.pct.toFixed(1)}%</text></g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Personnel record: ${total} total contributions (public and private counts) since ${fmt(stats.createdAt.slice(0, 10), true)}, current streak ${current.len} days, longest streak ${longest.len} days. ${stats.commits} commits last year (public and private). Public repositories only: ${stats.prs} pull requests, ${stats.issues} issues, ${stats.stars} stars, ${stats.contributedTo} repositories recently contributed to. Top languages of public repositories: ${esc(langs.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", "))}.">
<title>Personnel record</title>
<desc>GitHub career card: public and private contribution counts and streaks, a last-year commit count (public and private), public pull request, issue, star and contributed-to counts, top languages of public repositories and achievement badges.</desc>
<style>${style}
.rise{opacity:0;animation:rise .6s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
.fade{opacity:0;animation:fade .5s forwards}
@keyframes fade{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
.bar{transform:scaleY(0);animation:bar .5s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes bar{to{transform:scaleY(1)}}
.badge{opacity:0;animation:fade .3s .6s forwards,pulse 2.4s 1s ease-in-out infinite}
@keyframes pulse{50%{opacity:.55}}
${reducedMotion(".rise,.fade,.badge{opacity:1}.bar{transform:none}")}
</style>
<defs>${patterns()}
  <clipPath id="langBar"><rect x="${barX}" y="${py + 50}" width="0" height="18"><animate attributeName="width" from="0" to="${barW}" dur="1.1s" begin=".6s" fill="freeze" calcMode="spline" keySplines=".2 .8 .2 1" keyTimes="0;1"/></rect></clipPath>
</defs>
<path d="${cham(0.75, 0.75, W - 1.5, H - 1.5, 30)}" fill="${C.bg}" stroke="${C.line}" stroke-width="1.5"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="url(#grid)"/>
<rect x="48" y="50" width="6" height="40" fill="${C.red}"/>
<text class="d" x="68" y="78" font-size="26" letter-spacing=".5" fill="${C.white}">PERSONNEL RECORD</text>
<text class="h6" x="68" y="104" font-size="14" letter-spacing="4" fill="${C.muted}">COMBAT LOG // ACTIVITY: PUBLIC + PRIVATE // REPOS: PUBLIC</text>
${cer.map((c, i) => ceremonyBadge(c, 412 + i * 114, 42)).join("")}
<line x1="48" x2="${W - 48}" y1="122" y2="122" stroke="${C.line}"/>
<rect x="48" y="121" width="60" height="2" fill="${C.red}"/>
<g transform="translate(1114 68)">${rankEmblem(r.t, r.division, r.tier.color, 32)}</g>
<text class="d" x="1076" y="66" text-anchor="end" font-size="17" letter-spacing=".5" fill="${r.tier.color}">${esc(rankName)}</text>
<text class="h6" x="1076" y="88" text-anchor="end" font-size="13" letter-spacing="2" fill="${C.muted}">${esc(rankSub)}</text>
${kpiEls}
<g class="rise" style="animation-delay:.2s">${sparkLabel}${spark}</g>
<g class="rise" style="animation-delay:.4s">
  <path d="${cham(48, py, lw, ph, 16)}" fill="${C.panel}" stroke="${C.line}"/>
  <rect x="48" y="${py + 16}" width="3" height="24" fill="${C.red}"/>
  <text class="h7" x="72" y="${py + 34}" font-size="13" letter-spacing="3" fill="${C.red}">// COMBAT STATS</text>
</g>
${rowEls}
<g class="rise" style="animation-delay:.5s">
  <path d="${cham(lx, py, lwR, ph, 16)}" fill="${C.panel}" stroke="${C.line}"/>
  <rect x="${lx}" y="${py + 16}" width="3" height="24" fill="${C.red}"/>
  <text class="h7" x="${barX}" y="${py + 34}" font-size="13" letter-spacing="3" fill="${C.red}">// ARMAMENT // LANGUAGES<tspan font-size="11" dx="12" letter-spacing="2" fill="${C.muted}">PUBLIC REPOS</tspan></text>
  <rect x="${barX}" y="${py + 54}" width="${barW}" height="10" fill="${C.line}"/>
  <g clip-path="url(#langBar)">${segs}</g>
</g>
${langEls}
${barcode(W - 150, H - 30, 10, 11, 26, C.muted, 0.35)}
${brackets(14, 14, W - 28, H - 28, 16, C.silver, 1, 0.25)}
<rect width="${W}" height="${H}" fill="url(#scan)" pointer-events="none"/>
</svg>`;
}
