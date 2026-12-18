import * as cheerio from "cheerio";

export const LINKEDIN_JOB_SELECTOR =
  "#job-details, .jobs-description__content, .show-more-less-html__markup";

export function isLinkedInUrl(value) {
  try {
    const { hostname } = new URL(value);
    return hostname === "linkedin.com" || hostname.endsWith(".linkedin.com");
  } catch {
    return false;
  }
}

export function waitForLinkedInJob(page, timeout) {
  return page.waitForFunction(
    (selector) => [...document.querySelectorAll(selector)].some(
      el => (el.innerText || "").trim().length >= 100
    ),
    { timeout },
    LINKEDIN_JOB_SELECTOR
  );
}

export function extractLinkedInJobText(html) {
  if (!html) return "";
  const $ = cheerio.load(html);
  const descriptions = $(LINKEDIN_JOB_SELECTOR).toArray()
    .map(el => $(el).text().trim())
    .filter(value => value.length >= 100);
  if (!descriptions.length) return "";
  const title = $("h1").first().text().trim();
  const header = $(
    ".top-card-layout, .job-details-jobs-unified-top-card, .jobs-unified-top-card"
  ).first().text().trim();
  return [title, header, descriptions[0]]
    .filter(Boolean).join("\n").slice(0, 6000);
}
