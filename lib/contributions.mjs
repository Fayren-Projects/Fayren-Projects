// The ONE place the live cards read GitHub contributions from. Rank, Career and the Simulation Room all draw
// from the snapshot returned by fetchContributions(), so they can never disagree with each other.
//
// Source: GraphQL contributionsCollection.contributionCalendar (daily counts), read with CONTRIBUTIONS_TOKEN,
// a classic token of the profile owner with the `read:user` scope. Because the token belongs to the owner, private
// contributions are part of the daily counts (they only appear as numbers: no repository name, URL, commit
// message or any other detail of private work is ever requested, stored or drawn).
//
// What is verified before any number is used:
//   * the token: GET /user must answer for the profile's own account, and its X-OAuth-Scopes header (the only
//     documented way to read a classic token's scopes) must contain `read:user` (or `user`, which includes it).
//     A token whose scopes GitHub does not report (fine-grained / app tokens) is refused, not assumed to be fine.
//     NOT verifiable through the API: the profile setting "Include private contributions on my profile". If it is
//     off, the calendar legitimately contains public counts only. INSTALLATION.md tells the owner to check it.
//   * each calendar: the days GitHub returned must be one unbroken, ascending run of real dates that covers the whole
//     window GitHub says it used (startedAt..endedAt), with matching weekdays and a total that the days explain.
//   * the two sources agree day by day: the default "last year" calendar (what the profile graph shows) and one
//     calendar per calendar year since the account was created (the daily history for streaks and totals).
// Nothing is ever added together from different sources, so public and private contributions cannot be counted
// twice, and incomplete data stops the run instead of turning into a zero.
import { ApiError, fetchRetry, httpError } from "./http.mjs";

const ENDPOINT = "https://api.github.com/graphql";
const USER_ENDPOINT = "https://api.github.com/user";
const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
// Dates, weekdays, counts and levels only. Adding a field that names a repository is a privacy bug (test 48 guards it).
const COLLECTION = "startedAt endedAt contributionCalendar { totalContributions weeks { contributionDays { date weekday contributionCount contributionLevel } } }";
const DAY_MS = 864e5;
// read:user is what we need. `user` is the parent scope that includes it.
const READ_USER = new Set(["read:user", "user"]);
// scopes that only touch the user's own profile data (harmless next to read:user); anything else is "more than needed"
const PROFILE_SCOPES = new Set(["read:user", "user", "user:email", "user:follow"]);

const reject = (what, why) => new Error(`contribution data rejected (${what}): ${why}`);
const dayNo = (date) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS; // whole days since 1970-01-01 (UTC)
const sumCounts = (days) => days.reduce((a, d) => a + d.count, 0);

// POST to GitHub's GraphQL API. Errors carry only safe text: never the token, a URL or a response body.
export async function graphql(token, query, variables) {
  const res = await fetchRetry(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "fayren-profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw httpError(res, "GitHub GraphQL");
  const json = await res.json().catch(() => ({}));
  if (json.errors?.length) {
    const t = json.errors.map((e) => e.type || "error").join(", ").slice(0, 120);
    if (json.errors.some((e) => e.type === "NOT_FOUND")) throw new Error("GitHub user not found (check the username)");
    if (json.errors.some((e) => e.type === "RATE_LIMITED")) throw new Error("GitHub GraphQL rate limit reached");
    if (json.errors.some((e) => e.type === "INSUFFICIENT_SCOPES")) throw new Error("GitHub refused the query: the token lacks a required scope (it needs read:user)");
    if (json.errors.some((e) => e.type === "FORBIDDEN")) throw new Error("GitHub refused the query: access denied for this token");
    throw new Error(`GitHub GraphQL error: ${t}`);
  }
  if (!json.data) throw new Error("GitHub GraphQL returned no data");
  return json.data;
}

// Proves, before any data is read, that the token belongs to the profile owner and carries read:user.
// GET /user and its X-OAuth-Scopes response header are GitHub's documented way to inspect a classic token.
// Returns { login, scopes, warnings }. Never returns or logs the token.
export async function verifyToken(token, user) {
  const res = await fetchRetry(USER_ENDPOINT, {
    headers: { Authorization: `bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "fayren-profile-cards" },
  });
  if (!res.ok) {
    const e = httpError(res, "GitHub token check");
    if (e.status === 403 && !e.rateLimited) throw new ApiError("GitHub token check: access denied (token revoked, expired, or blocked by SAML/SSO or an IP rule)", { status: 403 });
    throw e;
  }
  const body = await res.json().catch(() => null);
  const login = typeof body?.login === "string" ? body.login : "";
  if (!login) throw new Error("GitHub token check: the answer did not name an account");
  if (login.toLowerCase() !== String(user).toLowerCase()) throw new Error("CONTRIBUTIONS_TOKEN belongs to a different account than the profile, so its private contributions cannot be counted");
  const header = res.headers.get("x-oauth-scopes");
  if (header === null) throw new Error("GitHub did not report the token's scopes (it does not for fine-grained or app tokens), so read:user cannot be confirmed. Use a classic personal access token with the read:user scope");
  const scopes = header.split(",").map((s) => s.trim()).filter(Boolean);
  if (!scopes.some((s) => READ_USER.has(s))) throw new Error(`CONTRIBUTIONS_TOKEN lacks the read:user scope (it has: ${scopes.length ? scopes.join(", ").slice(0, 80) : "no scopes"}), so private contributions cannot be confirmed. Create a classic token with read:user`);
  const warnings = [];
  const extra = scopes.filter((s) => !PROFILE_SCOPES.has(s));
  if (extra.length) warnings.push(`CONTRIBUTIONS_TOKEN has more scopes than needed (${extra.join(", ").slice(0, 80)}). read:user is enough; recreate the token with read:user only so a leak could never reach private code`);
  return { login, scopes, warnings };
}

// A GitHub DateTime ("2026-12-14T00:30:00Z") -> its UTC calendar date. GitHub draws contribution days in UTC.
function windowDate(value, label, what) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) throw reject(label, `${what} is missing or invalid`);
  return new Date(value).toISOString().slice(0, 10);
}

// Checks one contributionsCollection (window + calendar) and flattens it. Throws on anything that does not look like
// a complete, real GitHub calendar. The window comes from GitHub's own startedAt/endedAt, so no day count is assumed.
function readCalendar(coll, label) {
  const cal = coll?.contributionCalendar;
  if (!cal || typeof cal !== "object" || !Array.isArray(cal.weeks) || !cal.weeks.length) throw reject(label, "calendar missing or empty");
  const from = windowDate(coll.startedAt, label, "window start (startedAt)"), to = windowDate(coll.endedAt, label, "window end (endedAt)");
  if (from > to) throw reject(label, "window ends before it starts");
  if (!Number.isInteger(cal.totalContributions) || cal.totalContributions < 0) throw reject(label, "calendar total is not a count");

  const days = [], seen = new Set();
  cal.weeks.forEach((w, col) => {
    if (!Array.isArray(w?.contributionDays) || !w.contributionDays.length) throw reject(label, "week without days");
    for (const d of w.contributionDays) {
      const date = d?.date;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw reject(label, "invalid date");
      if (seen.has(date)) throw reject(label, "the same date appears twice in one calendar");
      seen.add(date);
      if (!Number.isInteger(d.weekday) || d.weekday < 0 || d.weekday > 6 || new Date(`${date}T00:00:00Z`).getUTCDay() !== d.weekday) throw reject(label, "weekday does not match the date");
      if (!Number.isInteger(d.contributionCount) || d.contributionCount < 0 || d.contributionCount > 100000) throw reject(label, "invalid daily count");
      const level = LEVELS[d.contributionLevel];
      if (level === undefined) throw reject(label, "unknown contribution level");
      if ((d.contributionCount > 0) !== (level > 0)) throw reject(label, "level disagrees with the daily count");
      const prev = days.at(-1);
      if (prev) {
        const gap = dayNo(date) - dayNo(prev.date);
        if (gap < 0) throw reject(label, `dates are not in ascending order (${prev.date} then ${date})`);
        if (gap > 1) throw reject(label, `${gap - 1} day(s) missing between ${prev.date} and ${date}`);
      }
      days.push({ date, row: d.weekday, col, count: d.contributionCount, level });
    }
    // a week is a Sunday..Saturday column; only the first and the last one of a calendar may be cut short
    const wd = w.contributionDays;
    if (col > 0 && wd[0].weekday !== 0) throw reject(label, "a week does not start on Sunday");
    if (col < cal.weeks.length - 1 && wd.at(-1).weekday !== 6) throw reject(label, "a week ends before Saturday");
  });

  // Coverage: every day of [from, to] must be present. Cells beyond the window are only the cut ends of the first
  // and last week (at most six days each) and are never counted into the window.
  const first = days[0].date, last = days.at(-1).date;
  if (first > from) throw reject(label, `the first day of the window (${from}) is missing (calendar starts ${first})`);
  if (last < to) throw reject(label, `the last day of the window (${to}) is missing (calendar ends ${last})`);
  if (dayNo(from) - dayNo(first) > 6 || dayNo(last) - dayNo(to) > 6) throw reject(label, "calendar reaches more than a week outside its own window");

  // The total must be explained by the days: either the days of the window or every cell shown (when the cut-off
  // weeks carry nothing). A total that fits neither means a truncated, padded or inconsistent answer.
  const inWindow = days.filter((d) => d.date >= from && d.date <= to);
  const total = cal.totalContributions;
  if (total !== sumCounts(inWindow) && total !== sumCounts(days)) throw reject(label, `daily counts do not add up to the calendar total (total ${total}, window days ${sumCounts(inWindow)}, all days ${sumCounts(days)})`);
  return { days, from, to, startedAt: coll.startedAt, endedAt: coll.endedAt, total };
}

// "One year before" a date, by the calendar (so leap years take care of themselves).
const yearBefore = (date) => dayNo(`${+date.slice(0, 4) - 1}${date.slice(4)}`);

export async function fetchContributions({ user, token, now = new Date() }) {
  const secret = String(token ?? "").trim();
  if (!secret) throw new Error("CONTRIBUTIONS_TOKEN is not set (add it as a repository secret: a classic token of the profile owner with the read:user scope)");
  if (!user) throw new Error("no GitHub username");
  const nowIso = now.toISOString(), today = nowIso.slice(0, 10), curYear = Number(today.slice(0, 4));

  // 0. the token: right account, read:user present. Nothing else is read before this passes.
  const auth = await verifyToken(secret, user);
  const warnings = [...auth.warnings];

  // 1. who the token belongs to (again, from the GraphQL side), when the account was created, and the profile-graph calendar
  const base = await graphql(secret, `query($login:String!) { viewer { login } user(login:$login) { createdAt contributionsCollection { ${COLLECTION} } } }`, { login: user });
  if (!base.user) throw new Error("GitHub user not found (check the username)");
  if (typeof base.viewer?.login !== "string" || base.viewer.login.toLowerCase() !== user.toLowerCase())
    throw new Error("CONTRIBUTIONS_TOKEN belongs to a different account than the profile, so its private contributions cannot be counted");
  const createdAt = base.user.createdAt;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt))) throw reject("account", "creation date missing");
  const createdDate = new Date(createdAt).toISOString().slice(0, 10);
  const firstYear = Number(createdDate.slice(0, 4));
  if (firstYear > curYear) throw reject("account", "creation date is in the future");

  // 2. the "last year" calendar, exactly as the profile graph draws it. Its window is whatever GitHub reports; it must be
  // current and about one year long (an account younger than a year may start at its creation date).
  const rolling = readCalendar(base.user.contributionsCollection, "last year");
  if (Math.abs(dayNo(rolling.to) - dayNo(today)) > 1) throw reject("last year", `the window ends ${rolling.to}, not today (${today}): stale or cached answer`);
  const wantStart = yearBefore(rolling.to), gotStart = dayNo(rolling.from);
  const clamped = gotStart > wantStart && Math.abs(gotStart - dayNo(createdDate)) <= 1;
  if (!clamped && Math.abs(gotStart - wantStart) > 7) throw reject("last year", `the window (${rolling.from} to ${rolling.to}) is not one year long`);

  // 3. the daily history, one calendar per year (the API returns at most a year per call). Each answer must cover the
  // whole year that was asked for, and the days inside that year are kept; boundary cells of the neighbouring year are
  // dropped, so a day can never be counted in two calendars.
  const parts = [];
  for (let y = firstYear; y <= curYear; y++) parts.push(`y${y}: contributionsCollection(from:"${y}-01-01T00:00:00Z", to:"${y === curYear ? nowIso : `${y}-12-31T23:59:59Z`}") { ${COLLECTION} }`);
  const hist = await graphql(secret, `query($login:String!) { user(login:$login) { ${parts.join("\n")} } }`, { login: user });
  const byDate = new Map();
  for (let y = firstYear; y <= curYear; y++) {
    const cal = readCalendar(hist.user?.[`y${y}`], String(y));
    const lo = `${y}-01-01`, hi = y === curYear ? today : `${y}-12-31`;
    // The first calendar may begin on the day the account was created (the reference implementation, yongkya23, also
    // counts from createdAt). Only the days before that date may be absent; from it on every day must be there.
    const need = y === firstYear && createdDate > lo ? createdDate : lo;
    if (cal.from > need || cal.to < hi) throw reject(String(y), `the answer covers ${cal.from} to ${cal.to}, not the whole requested period ${need} to ${hi}`);
    const inRange = cal.days.filter((d) => d.date >= need && d.date <= hi);
    if (inRange.length !== dayNo(hi) - dayNo(need) + 1) throw reject(String(y), "the year is missing days");
    for (const d of inRange) if (!byDate.has(d.date) || byDate.get(d.date) < d.count) byDate.set(d.date, d.count);
    // Days before the account existed that GitHub did not send are zero: the history still runs from 1 January.
    for (let t = dayNo(lo); t < dayNo(need); t++) {
      const date = new Date(t * DAY_MS).toISOString().slice(0, 10), given = cal.days.find((d) => d.date === date);
      if (!byDate.has(date)) byDate.set(date, given ? given.count : 0);
    }
  }
  const days = [...byDate].map(([date, contributionCount]) => ({ date, contributionCount })).sort((a, b) => a.date.localeCompare(b.date));
  const histStart = `${firstYear}-01-01`;
  const expected = dayNo(today) - dayNo(histStart) + 1;
  if (days.length !== expected) throw reject("history", `expected ${expected} consecutive days, got ${days.length}`);

  // 4. cross-check the last-year calendar with the yearly ones, day by day, over the days both cover. Days strictly
  // inside the window must match exactly. The two end days of the window may be cut by GitHub at the exact timestamp, or
  // gain a contribution between the two requests, so the last-year count may only be lower there, never higher.
  let differing = 0;
  for (const c of rolling.days) {
    if (c.date < rolling.from || c.date > rolling.to || c.date > today || c.date < histStart) continue;
    const other = byDate.get(c.date);
    const edge = c.date === rolling.from || c.date === rolling.to;
    if (other === undefined || (edge ? c.count > other : c.count !== other)) differing++;
  }
  if (differing) throw reject("cross-check", `${differing} day(s) differ between the last-year calendar and the yearly calendars`);

  const cells = rolling.days.filter((c) => c.date <= today); // the profile graph stops at today
  return {
    createdAt,
    fetchedAt: nowIso,
    rolling: { total: rolling.total, cells, activeDays: cells.filter((c) => c.level > 0).length, coreDays: cells.filter((c) => c.level === 4).length },
    // The exact window GitHub used for the last-year calendar. Other last-year numbers (commits) are asked for with these
    // same instants, so every "last year" on a card covers the same period.
    window: { from: rolling.from, to: rolling.to, startedAt: rolling.startedAt, endedAt: rolling.endedAt },
    // What this run proved about its source (no secret: booleans and the date window only). Written to status.json.
    source: { accountVerified: true, tokenScopeVerified: true, window: { from: rolling.from, to: rolling.to }, history: { from: histStart, to: today } },
    days,
    total: days.reduce((a, d) => a + d.contributionCount, 0),
    warnings,
  };
}
