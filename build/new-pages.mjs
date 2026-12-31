/**
 * Doctor Fix Pro - the "what is new" page and its archive
 * ---------------------------------------------------------------------------
 * The index page renders its rows in the browser, and a device page only
 * changes when that device gets a build. Nothing on the site is new from one
 * day to the next unless a build happens to land, so a crawler that comes back
 * has nothing fresh to read.
 *
 * This module writes the daily half of the site:
 *
 *   new.html               today's builds, grouped by family, with a dated
 *                          summary line, the last few archived days, and no
 *                          JavaScript at all
 *   new/<date>.html        the same page kept for that day, so the content
 *                          accumulates instead of disappearing
 *   new.css                the few extra rules on top of device/device.css
 *   data/daily-post.txt    a ready to paste plain text post about today's
 *                          builds, with a link to the site (never posted)
 *
 * Everything here is called by build/build.mjs on the daily run, so the
 * workflow commits these files like it commits the data file. Nothing in this
 * directory or in new/ is edited by hand.
 *
 * Node 20+, no dependencies.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { renderHeader, renderCrumbs, THEME_HEAD, THEME_CSS, THEME_SCRIPT } from "./chrome.mjs";
import { join } from "node:path";
import { FOOTER_LINKS_HTML, SITE_URL, sizeLabel, slugify } from "./device-pages.mjs";

export const NEW_DIR = "new";
export const NEW_PAGE = "new.html";
export const DAILY_POST_PATH = ["data", "daily-post.txt"];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/* ---------------------------------------------------------------- helpers */

const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

/** "2026-12-28" -> "28 December 2026" (the site is English only). */
export function longDate(iso) {
  if (!isDay(iso)) return String(iso || "");
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1] || m} ${y}`;
}

/**
 * "LineageOS 31, crDroid 3": biggest family first, capped so the line stays
 * short. The page itself keeps the index's family order; only the one-line
 * summary sorts by size.
 */
function familyBreakdown(groups, cap = 6) {
  const byCount = groups.slice().sort((a, b) => b.rows.length - a.rows.length);
  const shown = byCount.slice(0, cap).map((g) => `${g.name} ${g.rows.length}`);
  const rest = byCount.length - shown.length;
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown.join("");
  return list + (rest > 0 ? `, plus ${rest} more famil${rest === 1 ? "y" : "ies"}` : "");
}

/** The one line the page leads with: date, count, families. */
export function summaryLine(date, groups) {
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const fams = groups.length;
  if (!total) return `${longDate(date)}: no new builds yet.`;
  const build = total === 1 ? "new build" : "new builds";
  const family = fams === 1 ? "1 family" : `${fams} families`;
  return `${longDate(date)}: ${total} ${build} across ${family} - ${familyBreakdown(groups)}.`;
}

/**
 * The rows of one day, grouped in the family order the index uses. A family
 * with no build that day is left out, so the page only lists what happened.
 */
export function groupByFamily(rows, sections, date) {
  const order = new Map(sections.map((s, i) => [s.name, i]));
  const colour = new Map(sections.map((s) => [s.name, s.color || "#2fb6cc"]));
  const groups = new Map();
  for (const row of rows) {
    if (row.b !== date) continue;
    const name = row.f || "Other";
    if (!groups.has(name)) groups.set(name, { name, color: colour.get(name) || "#2fb6cc", rows: [] });
    groups.get(name).rows.push(row);
  }
  const out = [...groups.values()];
  out.sort((a, b) => (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99));
  for (const g of out) {
    g.rows.sort((a, b) => String(a.d || a.c).localeCompare(String(b.d || b.c)) || String(a.c).localeCompare(String(b.c)));
  }
  return out;
}

/**
 * The day to show. Today when it has builds; otherwise the newest day that
 * does, so the page is never an empty shell on a quiet morning.
 */
export function pickDay(rows, generated) {
  const today = isDay(generated) ? generated : "";
  const has = (date) => rows.some((r) => r.b === date);
  if (today && has(today)) return { date: today, fallback: false };
  const dates = [...new Set(rows.map((r) => r.b).filter(isDay))].sort();
  const newest = dates.length ? dates[dates.length - 1] : today;
  return { date: newest, fallback: Boolean(today && newest && newest !== today) };
}

/* ------------------------------------------------------------- styling */

/** The few rules the new pages add to device/device.css. */
export function renderCss() {
  return `/* Doctor Fix Pro - what is new pages. Generated by build/build.mjs, do not edit.
   Loaded after device/device.css, which carries the tokens, the header, the
   table and the footer. Only the blocks this page adds live here. */

.day-summary{
  margin:0 0 var(--s5); padding:var(--s4) var(--s5);
  background:var(--accent-tint); border:1px solid var(--accent-line); border-inline-start:3px solid var(--accent);
  border-radius:var(--r); color:var(--ink-2); font-size:var(--t-14); line-height:1.6;
}
.day-summary b{color:var(--ink); font-weight:700}
.day-summary .n{color:var(--accent-fg); font-weight:750; font-variant-numeric:tabular-nums}

.fam-block{margin-top:var(--s5)}
.fam-h{
  display:flex; align-items:center; gap:var(--s2); margin:0 0 var(--s3);
  font-size:var(--t-18); font-weight:720; letter-spacing:-.01em; color:var(--ink);
}
.fam-h .sw{width:9px; height:9px; border-radius:50%; flex:0 0 auto}
.fam-h .n{
  min-width:26px; padding:0 7px; border:1px solid var(--line-2); border-radius:999px;
  background:var(--silver-1); color:var(--muted); font-size:var(--t-11); font-weight:700;
  font-variant-numeric:tabular-nums; text-align:center;
}
.tbl .dev{font-weight:650; color:var(--ink)}
.tbl .dev a{color:var(--ink)}
.tbl .dev a:hover{color:var(--accent-fg)}
.tbl .dev .code{
  margin-inline-start:7px; padding:1px 6px; border:1px solid var(--line); border-radius:6px;
  background:var(--silver-1); color:var(--muted); font-family:var(--mono); font-size:var(--t-11);
  font-weight:500;
}

.note{
  margin:0 0 var(--s5); padding:var(--s3) var(--s4); border:1px solid var(--warn-line);
  border-radius:var(--r); background:var(--warn-bg); color:var(--warn-ink);
  font-size:var(--t-13); font-weight:600;
}

.days{margin-top:var(--s7)}
.days h2{margin:0 0 var(--s3); font-size:var(--t-13); font-weight:700; letter-spacing:.08em;
  text-transform:uppercase; color:var(--muted-2)}
.days ul{list-style:none; margin:0; padding:0; display:flex; flex-wrap:wrap; gap:var(--s2)}
.days a{
  display:inline-flex; align-items:center; height:34px; padding:0 12px;
  border:1px solid var(--line-2); border-radius:var(--r-sm); background:var(--card);
  color:var(--ink-2); font-size:var(--t-12); font-weight:650; text-decoration:none;
  box-shadow:var(--sh-1); font-variant-numeric:tabular-nums;
}
.days a:hover{border-color:var(--accent-line); color:var(--accent-fg); text-decoration:none}
.days a.today{border-color:var(--accent-line); background:var(--accent-tint); color:var(--accent-fg)}

.pager{display:flex; flex-wrap:wrap; gap:var(--s2); justify-content:space-between; margin-top:var(--s6)}
`;
}

/* ------------------------------------------------------------- markup */

function rowHtml(row, base) {
  const named = Boolean(row.d) && String(row.d).toLowerCase() !== String(row.c || "").toLowerCase();
  const name = named ? row.d : row.c;
  const link = row.c ? `${base}device/${slugify(row.c)}.html` : "";
  const label = link
    ? `<a href="${esc(link)}">${esc(name)}</a>${named ? `<span class="code">${esc(row.c)}</span>` : ""}`
    : esc(name);
  const size = sizeLabel(row.z);
  const rec = row.ri
    ? ` <a href="${esc(row.ri)}" target="_blank" rel="noopener noreferrer">Recovery</a>`
    : "";
  const dl = row.u
    ? `<a href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">Download</a>${rec}`
    : row.s
      ? `<a href="${esc(row.s)}" target="_blank" rel="noopener noreferrer">Source post</a>${rec}`
      : '<span class="none">No link</span>';
  return `      <tr>
        <td class="dev" data-l="Device">${label}</td>
        <td class="ver" data-l="Version">${esc(row.v)}</td>
        <td class="size" data-l="Size">${size ? esc(size) : '<span class="none">-</span>'}</td>
        <td class="dl" data-l="Download">${dl}</td>
      </tr>`;
}

function familyBlocksHtml(groups, base) {
  if (!groups.length) return "";
  return groups
    .map(
      (g) => `  <section class="fam-block" aria-labelledby="fam-${esc(slugify(g.name))}">
    <h2 class="fam-h" id="fam-${esc(slugify(g.name))}"><span class="sw" style="background:${esc(
      g.color
    )}"></span>${esc(g.name)}<span class="n">${g.rows.length}</span></h2>
    <div class="card">
      <table class="tbl">
        <caption>${esc(g.name)} builds on this page</caption>
        <thead>
          <tr><th scope="col">Device</th><th scope="col">Version</th><th scope="col">Size</th><th scope="col">Download</th></tr>
        </thead>
        <tbody>
${g.rows.map((row) => rowHtml(row, base)).join("\n")}
        </tbody>
      </table>
    </div>
  </section>`
    )
    .join("\n");
}

function daysHtml(days, { current, base }) {
  if (!days.length) return "";
  const items = days
    .map((date) => {
      const href = `${base}new/${date}.html`;
      const isToday = date === current;
      return `      <li><a${isToday ? ' class="today"' : ""} href="${esc(href)}">${esc(longDate(date))}${
        isToday ? " (today)" : ""
      }</a></li>`;
    })
    .join("\n");
  return `  <section class="days" aria-labelledby="days-h">
    <h2 id="days-h">Day pages</h2>
    <ul>
${items}
    </ul>
  </section>`;
}

/**
 * One page. `isToday` is /new.html; the archive passes its own date and URL.
 * `groups` is already the day's builds grouped by family.
 */
export function renderNewPage({
  date,
  groups,
  days = [],
  isToday = true,
  canonical,
  base = "",
  fallback = false,
  generated = "",
  newer = "",
  older = "",
}) {
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const fams = groups.length;
  const summary = summaryLine(date, groups);
  const when = longDate(date);
  const title = isToday
    ? `What's new today: ${when} | Doctor Fix Pro`
    : `New Android builds on ${when} | Doctor Fix Pro`;
  const desc = total
    ? `${total} new Android build${total === 1 ? "" : "s"} on ${when} across ${
        fams === 1 ? "1 family" : `${fams} families`
      }: ${familyBreakdown(groups)}. Version, size and the download link for each.`
    : `No new Android builds recorded on ${when}.`;

  const note = fallback
    ? `    <p class="note">No build is dated ${esc(longDate(generated))} yet. This page shows the newest day that has builds, ${esc(
        when
      )}, and it updates on the next run.</p>\n`
    : "";

  const pager = [];
  if (!isToday) {
    pager.push(
      older
        ? `<a class="btn" href="${esc(base)}new/${esc(older)}.html">&larr; ${esc(longDate(older))}</a>`
        : `<span></span>`
    );
    pager.push(
      newer
        ? `<a class="btn" href="${esc(base)}new/${esc(newer)}.html">${esc(longDate(newer))} &rarr;</a>`
        : `<a class="btn" href="${esc(base)}new.html">What's new today &rarr;</a>`
    );
  }

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Doctor Fix Pro">
<meta property="og:title" content="${esc(isToday ? `What's new today: ${when}` : `New Android builds on ${when}`)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="theme-color" content="#0f1317">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230f1317'/%3E%3Cpath d='M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z' fill='%232fb6cc'/%3E%3C/svg%3E">
<link rel="stylesheet" href="${esc(base)}device/device.css">
${THEME_HEAD}
<link rel="stylesheet" href="${esc(base)}new.css">
<!-- GoatCounter: cookie-free page views, no consent banner needed.
     Account: https://doctorfixpro.goatcounter.com (site code "doctorfixpro"). -->
<script data-goatcounter="https://doctorfixpro.goatcounter.com/count"
        async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
${renderHeader({ base, active: "new" })}

<main class="wrap">
  ${renderCrumbs({ base, sectionId: "new", trail: isToday ? [] : [{ label: esc(when) }] })}
  <div class="hero">
    <h1>${isToday ? "What's new today" : `New builds, ${esc(when)}`}</h1>
  </div>
  <p class="sub">${isToday
    ? "Every build the index picked up for today, grouped by family, with the version, the size and the download link. This page is rewritten on every daily run."
    : `The builds the index picked up on ${esc(when)}, kept as they were published that day.`}</p>
${note}  <p class="day-summary">${esc(summary).replace(/^([^:]+):/, '<b>$1</b>:')}</p>

${familyBlocksHtml(groups, base) || '  <p class="empty">No builds recorded for this day.</p>'}
${isToday && days.length ? `\n${daysHtml(days, { current: date, base })}\n` : ""}${
    pager.length ? `\n  <nav class="pager" aria-label="Archive">\n    ${pager.join("\n    ")}\n  </nav>\n` : ""
  }</main>

<footer class="footer">
  <div class="wrap foot-top">
    <div class="foot-brand">
      <span class="mark" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 32 32" fill="none">
          <path d="M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z" fill="#2fb6cc"/>
        </svg>
      </span>
      <div>
        <strong>Doctor Fix Pro</strong>
        <span>Android flash &amp; ROMs &middot; what's new</span>
      </div>
    </div>
    ${FOOTER_LINKS_HTML}
  </div>
  <div class="wrap foot-legal">
    <p>Builds are grouped by family. Every download link opens the original source in a new tab.</p>
    <p>This page lists the builds dated ${esc(when)}; older days stay in the archive.</p>
    <p class="foot-risk">Flashing is at your own risk. Back up your data first.</p>
    <p><a class="foot-broken" href="https://t.me/doctorfixpro_group" target="_blank" rel="noopener noreferrer">Broken link? Tell us in the group</a></p>
    <p class="copy">&copy; ${esc(String(generated || "").slice(0, 4) || "2026")} Doctor Fix Pro</p>
  </div>
</footer>

${THEME_SCRIPT}
</body>
</html>
`;
}

/* --------------------------------------------------------- daily post */

/**
 * A plain text post Moh can paste into Telegram or the blog: about 120 words,
 * English, no markdown, one link to the new page. Written to the repository on
 * every run and never sent anywhere by the build.
 */
export function renderDailyPost({ date, groups, fallback = false, generated = "", total = 0 }) {
  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  const when = longDate(date);
  const site = `${SITE_URL}/`;
  const page = `${SITE_URL}/new.html`;
  const lines = [];

  if (!count) {
    lines.push(`Doctor Fix Pro, ${when}.`);
    lines.push("");
    lines.push(
      `No new Android builds are dated ${when} yet. The index is checked every morning and picks up ROM, recovery and firmware releases as their sources publish them.`
    );
    lines.push("");
    lines.push(`All ${total} builds currently in the index: ${site}`);
    return lines.join("\n") + "\n";
  }

  const lead = groups.slice().sort((a, b) => b.rows.length - a.rows.length)[0];
  const examples = lead.rows
    .slice(0, 3)
    .map((r) => (r.d && String(r.d).toLowerCase() !== String(r.c || "").toLowerCase() ? r.d : r.c))
    .filter(Boolean);
  const exampleText =
    examples.length > 1
      ? `${examples.slice(0, -1).join(", ")} and ${examples[examples.length - 1]}`
      : examples[0] || "";

  lines.push(`Doctor Fix Pro, ${when}.`);
  lines.push("");
  lines.push(
    `${count} new Android build${count === 1 ? "" : "s"} today across ${
      groups.length === 1 ? "one family" : `${groups.length} families`
    }: ${familyBreakdown(groups)}.${exampleText ? ` ${lead.name} leads with ${exampleText}.` : ""}`
  );
  lines.push("");
  lines.push(
    "Every row carries its version, size and build date, plus a checksum wherever the source publishes one, and each download link goes straight to the official mirror instead of a copy."
  );
  lines.push("");
  lines.push(
    "The index is checked every morning, so this list is new each day, and every day keeps its own page so you can look back at what landed earlier in the week."
  );
  if (fallback && isDay(generated)) {
    lines.push("");
    lines.push(`(No build is dated ${longDate(generated)} yet, so this is the newest day with builds.)`);
  }
  lines.push("");
  lines.push(`Today's list: ${page}`);
  lines.push(`All ${total} builds in the index: ${site}`);
  return lines.join("\n") + "\n";
}

/* --------------------------------------------------------------- writing */

async function put(path, content, stats) {
  let old = null;
  try {
    old = await readFile(path, "utf8");
  } catch {
    old = null;
  }
  stats.bytes += Buffer.byteLength(content);
  if (old === content) return false;
  await writeFile(path, content);
  stats.written++;
  return true;
}

/** The day pages already on disk, newest first. */
async function existingDays(dir) {
  let files = [];
  try {
    files = await readdir(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith(".html") && isDay(f.slice(0, -5)))
    .map((f) => f.slice(0, -5))
    .sort()
    .reverse();
}

export async function writeNewPages({ root, rows, sections, generated, days: listDays = 7, dryRun = false }) {
  const { date, fallback } = pickDay(rows, generated);
  const groups = groupByFamily(rows, sections, date);
  const total = rows.length;
  const stats = { date, fallback, rows: groups.reduce((n, g) => n + g.rows.length, 0), families: groups.length, written: 0, bytes: 0, archive: [] };

  const dir = join(root, NEW_DIR);
  const onDisk = await existingDays(dir);
  // Today's own day page plus every day already archived.
  const allDays = [...new Set([date, ...onDisk])].sort().reverse();
  // Today's own day page plus the last few archived ones, newest first.
  const recent = allDays.slice(0, listDays);

  const css = renderCss();
  const home = renderNewPage({
    date,
    groups,
    days: recent,
    isToday: true,
    canonical: `${SITE_URL}/${NEW_PAGE}`,
    base: "",
    fallback,
    generated,
  });
  const dayPage = (day, { newer = "", older = "" } = {}) =>
    renderNewPage({
      date: day,
      groups: day === date ? groups : groupByFamily(rows, sections, day),
      days: [],
      isToday: false,
      canonical: `${SITE_URL}/${NEW_DIR}/${day}.html`,
      base: "../",
      generated,
      newer,
      older,
    });

  if (dryRun) {
    stats.bytes += Buffer.byteLength(css) + Buffer.byteLength(home) + Buffer.byteLength(dayPage(date));
    stats.archive = allDays;
    return { ...stats, dryRun: true };
  }

  await put(join(root, "new.css"), css, stats);
  await put(join(root, NEW_PAGE), home, stats);

  await mkdir(dir, { recursive: true });
  // A day that already has its page is left alone: it is the record of that
  // day, and a later run no longer holds the rows to rebuild it.
  const writeDay = async (day) => {
    const file = join(dir, `${day}.html`);
    let old = null;
    try {
      old = await readFile(file, "utf8");
    } catch {
      old = null;
    }
    if (old !== null && day !== date) return;
    const i = allDays.indexOf(day);
    await put(file, dayPage(day, { newer: i > 0 ? allDays[i - 1] : "", older: i >= 0 && i < allDays.length - 1 ? allDays[i + 1] : "" }), stats);
  };
  await writeDay(date);
  // First run, or a gap filled by hand: give a day that has no page one, as
  // long as this run still carries its rows.
  for (const day of allDays) {
    if (day === date) continue;
    if (onDisk.includes(day)) continue;
    if (rows.some((r) => r.b === day)) await writeDay(day);
  }

  stats.archive = await existingDays(dir);
  stats.archive.sort((a, b) => b.localeCompare(a));

  await put(
    join(root, ...DAILY_POST_PATH),
    renderDailyPost({ date, groups, fallback, generated, total }),
    stats
  );

  return stats;
}

/** The sitemap rows the daily pages add: the new page first, then the archive. */
export function newSitemapEntries(days, generated) {
  const lastmod = isDay(generated) ? generated : "";
  const entries = [
    {
      loc: `${SITE_URL}/${NEW_PAGE}`,
      lastmod,
      changefreq: "daily",
      priority: "0.9",
    },
  ];
  for (const day of days) {
    entries.push({ loc: `${SITE_URL}/${NEW_DIR}/${day}.html`, lastmod: day });
  }
  return entries;
}

