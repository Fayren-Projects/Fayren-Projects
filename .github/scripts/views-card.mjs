// Profile views as a NIKKE-style comms button (VISITORS): the original eye with the moving pupil (lib/visitors-button.mjs).
// visitor-badge.laobi.icu still does the counting: the README keeps its badge as a 1px image, and
// this script reads the total with query_only=true, which does not add a view.
// Run hourly by the profile workflow through .github/scripts/generate-cards.mjs.
import { fetchRetry, httpError } from "../../lib/http.mjs";
import { renderVisitorsButton } from "../../lib/visitors-button.mjs";

export async function fetchViews(pageId) {
  const res = await fetchRetry(`https://visitor-badge.laobi.icu/badge?page_id=${encodeURIComponent(pageId)}&query_only=true`);
  if (!res.ok) throw httpError(res, "visitor counter");
  const svg = await res.text();
  const counts = [...svg.matchAll(/>(\d+)<\/text>/g)].map((m) => Number(m[1]));
  if (!counts.length) throw new Error("could not read the view count");
  return counts[counts.length - 1];
}

export async function renderViewsCard(views) {
  const value = Number(views).toLocaleString("en-US");
  return renderVisitorsButton({ value, suffix: "VIEWS", badge: "LIVE", label: `${value} profile views` });
}
