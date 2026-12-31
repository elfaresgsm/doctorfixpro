/**
 * Doctor Fix Pro - device pages, sitemap and robots.txt
 * ---------------------------------------------------------------------------
 * The index (index.html) renders its rows in the browser from
 * data/build-data.b64, which means a crawler sees one page with no builds in
 * the HTML. This module writes the static half of the groundwork:
 *
 *   device/<codename>.html   one page per device, every build in a plain table
 *   device/device.css        the dark styling, tokens taken from index.html
 *   sitemap.xml              the home page and every device page, with lastmod
 *   robots.txt               points at sitemap.xml
 *
 * The device pages are plain public HTML: no JavaScript, the whole table in
 * the source. index.html keeps its own script and its own payload; these pages do
 * not carry it.
 *
 * Everything here is called by build/build.mjs on the daily run, so the
 * workflow commits the pages like it commits the data file. Nothing in this
 * directory is edited by hand.
 *
 * Node 20+, no dependencies.
 */

import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const SITE_URL = "https://doctorfixpro.vercel.app";
import { renderHeader, renderCrumbs, renderPager, THEME_HEAD, THEME_CSS, THEME_SCRIPT } from "./chrome.mjs";
export const DEVICE_DIR = "device";
export const DEVICES_PAGE = "devices.html";
/** The Telegram bot that sends build alerts. A separate bot from the repair
 *  assistant: its own token, its own process, nothing shared with it. */
export const NOTIFY_BOT = "DoctorFixProNotifyBot";
/** The deep link that subscribes this device in one tap: /start <codename>. */
export const notifyLink = (code) =>
  `https://t.me/${NOTIFY_BOT}?start=${encodeURIComponent(String(code || "").trim().toLowerCase())}`;

/* ---------------------------------------------------------------- helpers */

const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** A codename as a file name: lowercase, nothing that needs URL encoding. */
export function slugify(code) {
  const slug = String(code || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, 60);
  return slug || "device";
}

/** 1243208023 -> "1185 MB"; keeps the page small and reads like the panel. */
export function sizeLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const mb = bytes / 1048576;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : "");

/* ------------------------------------------------------------ grouping */

/**
 * One entry per device: rows of every family that ships that codename, the
 * name the sources agree on, and the newest build date. Codenames that differ
 * only in case (FP3 / fp3, Pong / pong) are the same device, so they merge
 * into one page.
 */
/** Families whose "codenames" are packages, not devices. */
export const PACKAGE_FAMILIES = new Set(["GApps", "Magisk"]);

/**
 * The site's device total. One per codename that has a build or a stock row,
 * case-insensitive, ignoring the package families. Every page that prints a
 * device count calls this, so the index, the prose and the check page cannot
 * disagree about how many devices there are.
 */
export function deviceCount(rows) {
  const seen = new Set();
  for (const row of rows) {
    const code = String((row && row.c) || "").trim().toLowerCase();
    if (!code) continue;
    const family = String((row && row.f) || "");
    if (!family || PACKAGE_FAMILIES.has(family)) continue;
    seen.add(code);
  }
  return seen.size;
}

export function groupDevices(rows) {
  const byslug = new Map();
  for (const row of rows) {
    const code = String((row && row.c) || "").trim();
    if (!code) continue;
    const slug = slugify(code);
    let dev = byslug.get(slug);
    if (!dev) {
      dev = { slug, codes: new Map(), names: new Map(), rows: [] };
      byslug.set(slug, dev);
    }
    dev.codes.set(code, (dev.codes.get(code) || 0) + 1);
    const name = String(row.d || "").trim();
    if (name) dev.names.set(name, (dev.names.get(name) || 0) + 1);
    dev.rows.push(row);
  }

  const pick = (map, preferLower) => {
    let best = "";
    let bestN = -1;
    for (const [value, n] of map) {
      const lower = preferLower && value === value.toLowerCase() ? 1 : 0;
      const bestLower = preferLower && best === best.toLowerCase() ? 1 : 0;
      if (n > bestN || (n === bestN && lower > bestLower) || (n === bestN && lower === bestLower && value < best)) {
        best = value;
        bestN = n;
      }
    }
    return best;
  };

  const devices = [];
  for (const dev of byslug.values()) {
    const code = pick(dev.codes, true) || dev.slug;
    const name = pick(dev.names, false);
    const families = [...new Set(dev.rows.map((r) => r.f))];
    const dates = dev.rows.map((r) => day(r.b)).filter(Boolean).sort();
    devices.push({
      slug: dev.slug,
      code,
      name: name || code,
      families,
      newest: dates.length ? dates[dates.length - 1] : "",
      rows: dev.rows,
    });
  }
  devices.sort((a, b) => a.slug.localeCompare(b.slug));
  return devices;
}

/* ------------------------------------------------------------- styling */

/**
 * The page tokens (:root) come straight out of index.html, so the device pages
 * cannot drift from the main page's palette. The rest of the sheet is the
 * subset of the index design the device pages use.
 */
export function renderCss(indexHtml) {
  const tokens = /(:root\{[\s\S]*?\n\})/.exec(indexHtml);
  if (!tokens) throw new Error("index.html has no :root token block for the device pages");
  return `/* Doctor Fix Pro - device pages. Generated by build/build.mjs, do not edit. */
${tokens[1]}
${THEME_CSS}

*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{
  margin:0; background:var(--silver-2); color:var(--ink-2);
  font-family:var(--font); font-size:var(--t-14); line-height:1.55;
  -webkit-font-smoothing:antialiased;
}
a{color:var(--accent-fg); text-decoration:none}
a:hover{text-decoration:underline}
.wrap{width:100%; max-width:1120px; margin:0 auto; padding:0 var(--s4)}
code,.mono{font-family:var(--mono); font-size:.92em}

/* header */
.header{background:linear-gradient(180deg,var(--silver-1),var(--silver-2)); border-bottom:1px solid var(--line)}
.header-in{display:flex; align-items:center; gap:var(--s3); min-height:var(--h-head)}
.mark{display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px;
  border:1px solid var(--line-2); border-radius:9px; background:var(--card); box-shadow:var(--sh-1); flex:0 0 auto}
.brand strong{display:block; font-size:var(--t-13); font-weight:750; letter-spacing:.1em; color:var(--ink)}
.brand span{display:block; margin-top:1px; font-size:var(--t-11); font-weight:600; letter-spacing:.1em;
  text-transform:uppercase; color:var(--muted-2)}
.header .spacer{margin-inline-start:auto}
.btn{display:inline-flex; align-items:center; gap:7px; height:38px; padding:0 14px;
  border:1px solid var(--line-2); border-radius:var(--r-sm); background:var(--card);
  font:inherit; font-size:var(--t-12); font-weight:650; color:var(--ink-2); text-decoration:none;
  box-shadow:var(--sh-1); white-space:nowrap; transition:border-color .15s, color .15s, box-shadow .15s}
.btn:hover{border-color:var(--accent-line); color:var(--accent-fg); box-shadow:var(--sh-2); text-decoration:none}
/* The sections that do not fit the row, behind one "More" menu. It is a
   <details>, so it opens with no script and closes on a second click. */
.header .more{position:relative; display:inline-flex; margin-inline-start:auto}
.header .more>summary{list-style:none; cursor:pointer}
.header .more>summary::-webkit-details-marker{display:none}
.header .more>summary::after{content:""; width:0; height:0; margin-inline-start:1px;
  border-inline:4px solid transparent; border-top:5px solid currentColor}
.header .more[open]>summary,.header .more>summary.is-active{border-color:var(--accent-line); color:var(--accent-fg)}
.more-menu{position:absolute; top:calc(100% + 6px); inset-inline-end:0; z-index:70; min-width:190px;
  display:grid; gap:2px; padding:6px; border:1px solid var(--line-2); border-radius:var(--r-sm);
  background:var(--card); box-shadow:var(--sh-2)}
.more-menu a{display:block; padding:7px 10px; border-radius:6px; color:var(--ink-2);
  font-size:var(--t-12); font-weight:650; text-decoration:none}
.more-menu a:hover,.more-menu a[aria-current]{background:var(--silver-1); color:var(--accent-fg)}
/* phones: the five primary buttons step aside, the menu and the toggle stay */
/* 900-1120px: a laptop window. The five primary buttons stay, they just get
   tighter, and the brand drops its tagline before anything is hidden. */
@media(max-width:1120px){
  .header-in{gap:var(--s2)}
  .header .header-in>a.btn{padding:0 9px; font-size:11px}
  .brand span{display:none}
}
/* below 900px the primaries step into More */
@media(max-width:900px){ .header .header-in>a.btn{display:none} }

/* page head */
main{padding:var(--s5) 0 var(--s6)}
.crumbs{font-size:var(--t-12); color:var(--muted); margin-bottom:var(--s4)}
.crumbs a{color:var(--muted)}
.crumbs span{margin:0 6px; color:var(--muted-2)}
.hero{display:flex; flex-wrap:wrap; align-items:baseline; gap:var(--s3) var(--s4); margin-bottom:var(--s2)}
h1{margin:0; font-size:var(--t-hero); font-weight:780; letter-spacing:-.02em; color:var(--ink); line-height:1.2}
h1 .code{display:inline-block; margin-inline-start:var(--s2); padding:2px 8px; border:1px solid var(--accent-line);
  border-radius:999px; background:var(--accent-tint); color:var(--accent-fg);
  font-family:var(--mono); font-size:.5em; font-weight:600; letter-spacing:0; vertical-align:middle}
.sub{margin:0 0 var(--s5); color:var(--muted); font-size:var(--t-13); max-width:74ch}
.sub b{color:var(--ink-2); font-variant-numeric:tabular-nums}

/* build alerts: the one Telegram call to action on a device page */
.notify{margin:0 0 var(--s5); padding:14px var(--s4); border:1px solid var(--accent-line);
  border-radius:var(--r); background:var(--card); box-shadow:var(--sh-2)}
.notify-h{margin:0 0 8px; font-size:var(--t-13); color:var(--ink); font-weight:650}
.notify-p{margin:0 0 10px; font-size:var(--t-13); color:var(--muted); max-width:74ch}
.notify-alt{margin:6px 0 0; font-size:var(--t-11); color:var(--muted)}
.notify-btn{margin:0}

/* table */
.card{background:var(--card); border:1px solid var(--line); border-radius:var(--r); box-shadow:var(--sh-2); overflow:hidden}
.tbl{width:100%; border-collapse:collapse; font-size:var(--t-13)}
.tbl caption{position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap}
.tbl thead th{
  padding:11px 14px; text-align:start; font-size:var(--t-11); font-weight:700; letter-spacing:.08em;
  text-transform:uppercase; color:var(--muted-2); background:var(--silver-1); border-bottom:1px solid var(--line-2);
  white-space:nowrap;
}
.tbl tbody td{padding:11px 14px; border-top:1px solid var(--hair); vertical-align:top}
.tbl tbody tr:hover td{background:var(--silver-1)}
.tbl .fam{color:var(--ink); font-weight:650; white-space:nowrap}
.tbl .ver{font-family:var(--mono); font-size:var(--t-12); color:var(--ink-2); word-break:break-word}
.tbl .date{white-space:nowrap; font-variant-numeric:tabular-nums; color:var(--ink-2)}
.tbl .size{white-space:nowrap; font-variant-numeric:tabular-nums; color:var(--muted)}
.tbl .sha{font-family:var(--mono); font-size:var(--t-11); color:var(--muted); word-break:break-all; max-width:34ch; display:block}
.tbl .none{color:var(--muted-2)}
.tbl .dl{white-space:nowrap; font-weight:650}
.tbl .dl a + a{margin-inline-start:10px; font-weight:500; color:var(--muted)}
.empty{padding:var(--s5); color:var(--muted)}
.note{margin:0 0 var(--s4); padding:10px 14px; border:1px solid var(--accent-line); border-radius:var(--r-sm);
  background:var(--accent-tint); color:var(--ink-2); font-size:var(--t-13); max-width:78ch}

/* footer */
.footer{margin-top:var(--s7); background:linear-gradient(180deg,var(--silver-1),var(--silver-3)); border-top:1px solid var(--line-2)}
.foot-top{display:grid; gap:var(--s5); padding-top:var(--s6); padding-bottom:var(--s5)}
@media(min-width:820px){ .foot-top{grid-template-columns:minmax(240px,1fr) auto; align-items:start} }
.foot-links{justify-content:flex-end; max-width:100%}
.foot-brand{min-width:220px}
.foot-brand{display:flex; align-items:flex-start; gap:var(--s3)}
.foot-brand .mark{width:32px; height:32px; border-radius:9px}
.foot-brand strong{display:block; font-size:var(--t-13); font-weight:750; letter-spacing:.1em; color:var(--ink)}
.foot-brand span{display:block; margin-top:2px; font-size:var(--t-12); color:var(--muted)}
.foot-links{display:flex; flex-wrap:wrap; gap:var(--s2)}
.foot-links a{
  display:inline-flex; align-items:center; gap:7px; height:38px; padding:0 13px;
  border:1px solid var(--line-2); border-radius:var(--r-sm); background:var(--card);
  font-size:var(--t-12); font-weight:650; color:var(--ink-2); text-decoration:none;
  box-shadow:var(--sh-1); transition:border-color .15s, color .15s, box-shadow .15s;
}
.foot-links a:hover{border-color:var(--accent-line); color:var(--accent-fg); box-shadow:var(--sh-2); text-decoration:none}
.foot-links a svg{color:var(--accent)}
.foot-legal{display:flex; flex-wrap:wrap; gap:var(--s2) var(--s5); justify-content:space-between;
  padding-top:var(--s4); padding-bottom:var(--s5); border-top:1px solid var(--line);
  font-size:var(--t-12); color:var(--muted)}
.foot-legal p{margin:0; max-width:72ch; line-height:1.6}
.foot-legal .foot-risk{flex-basis:100%; color:var(--warn-ink); font-size:var(--t-12); font-weight:600; line-height:1.6}
.foot-legal .copy{white-space:nowrap}
.foot-broken{color:var(--muted)}

@media(max-width:420px){
  .brand span{display:none}
  .header-in{gap:var(--s2)}
}

/* phone: the table becomes one block per build */
@media(max-width:620px){
  .tbl thead{display:none}
  .tbl, .tbl tbody, .tbl tr, .tbl td{display:block; width:100%}
  .tbl tbody tr{padding:12px 14px; border-top:1px solid var(--hair)}
  .tbl tbody tr:first-child{border-top:0}
  .tbl tbody td{padding:2px 0; border:0}
  .tbl .fam{font-size:var(--t-13)}
  .tbl .sha{max-width:none; font-size:var(--t-11)}
  .tbl td[data-l]::before{content:attr(data-l) " "; color:var(--muted-2); font-size:var(--t-11);
    font-weight:700; letter-spacing:.06em; text-transform:uppercase}
  .foot-links a{height:44px}
  .guide-row{margin:0 0 var(--s5)}
  .guide-link{display:inline-block;border:1px solid var(--accent-line);border-radius:999px;padding:6px 14px;font-size:var(--t-13);background:var(--accent-tint)}
}
`;
}

/* ------------------------------------------------------------- markup */

/** The social row in the index footer, shared by both page types. */
export const FOOTER_LINKS_HTML = `<div class="foot-links">
      <a href="https://doctorfixpro.vercel.app/flash.html">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>
        Flash &amp; ROMs
      </a>
      <a href="https://doctorfixpro.vercel.app/posts.html">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        Guides
      </a>
      <a href="https://doctorfixpro.vercel.app/devices.html">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
        All devices A-Z
      </a>
      <a href="https://t.me/doctorfixpro_group" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.5 2 2 6.1 2 11.2c0 2.9 1.4 5.5 3.7 7.2L5 22l3.9-1.9c1 .3 2 .4 3.1.4 5.5 0 10-4.1 10-9.2S17.5 2 12 2zm-4 10.6a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm4 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm4 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8z"/></svg>
        t.me/doctorfixpro_group
      </a>
      <a href="https://www.facebook.com/elfaresgsm" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 8.5V7c0-.7.5-1.2 1.2-1.2h1.4V3.2c-.8-.1-1.6-.2-2.4-.2-2.4 0-4 1.5-4 4.2v1.3H7v2.9h2.7V21h3.2v-9.6h2.7l.4-2.9z"/></svg>
        Facebook
      </a>
      <a href="https://youtube.com/@doctorfixpro" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8zM9.6 15.6V8.4L15.8 12z"/></svg>
        YouTube
      </a>
      <a href="https://chat.whatsapp.com/BY2zWrMlq2C9rMYdRX61Zo" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.6-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8.9c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.3 0-.5.1-.6l.6-.7c.1-.2.1-.3 0-.5l-.8-1.8c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.8.8-1 1.9-.7 3 .4 1.4 1.3 2.6 2.3 3.6 1.2 1.2 2.7 2 4.3 2.2.9.1 1.9-.2 2.5-1 .2-.3.3-.6.3-.9 0-.2 0-.3-.1-.4z"/></svg>
        WhatsApp group
      </a>
      <a href="https://x.com/mfarouk2308" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 3h3.2l-7 8 7.8 10h-6l-4.7-6.1L5.4 21H2.2l7.4-8.5L2.2 3h6.1l4.3 5.6zm-1.1 16h1.8L7.7 4.8H5.8z"/></svg>
        X
      </a>
      <a href="https://doctorfixprosite.blogspot.com/" target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm3 4v3.2h4.2V7H7zm6.4 0v3.2H20V7h-6.6zM7 12.6v3.4h4.2v-3.4H7zm6.4 0v3.4H20v-3.4h-6.6z"/></svg>
        Blog
      </a>
    </div>`;

/* --------------------------------------------------------- one page */

/** One JSON-LD block, on one line, safe inside a <script> element. */
const ldJson = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export function renderDevicePage(dev, { sections = [], generated = "", articles = null, prev = null, next = null, older = [] } = {}) {
  // What the index actually kept for this device, newest first. It is shown as
  // exactly that: the earlier builds this build holds, with the real date range
  // printed on it. It is not called an archive, because the collection only
  // starts when the index started.
  const kept = (older || []).filter((r) => r && r.u);
  const keptDates = kept.map((r) => String(r.b || "")).filter(Boolean).sort();
  const keptHtml = kept.length
    ? `\n  <section class="kept">
    <h2>Earlier builds this index still holds</h2>
    <p class="note">${kept.length} earlier build${kept.length === 1 ? "" : "s"} for this device${
        keptDates.length ? `, dated ${esc(keptDates[0])} to ${esc(keptDates[keptDates.length - 1])}` : ""
      }. This is what the index kept, not a full history: a build that was never collected is not listed here.</p>
    <div class="tbl-wrap"><table>
      <thead><tr><th>Family</th><th>Version</th><th>Build date</th><th>Size</th><th>Link</th></tr></thead>
      <tbody>
${kept
  .map(
    (r) => `        <tr><td>${esc(r.f || "")}</td><td>${esc(r.v || "")}</td><td>${esc(r.b || "")}</td><td>${esc(
      sizeLabel(r.z)
    ) || "-"}</td><td><a href="${esc(r.u)}" target="_blank" rel="noopener noreferrer">${
      r.k === "page" ? "Official page" : "Download"
    }</a></td></tr>`
  )
  .join("\n")}
      </tbody>
    </table></div>
  </section>`
    : "";

  const famOrder = new Map(sections.map((s, i) => [s.name, i]));
  const rows = dev.rows.slice().sort(
    (a, b) =>
      String(b.b).localeCompare(String(a.b)) ||
      (famOrder.get(a.f) ?? 99) - (famOrder.get(b.f) ?? 99) ||
      String(a.v).localeCompare(String(b.v))
  );

  const url = `${SITE_URL}/${DEVICE_DIR}/${dev.slug}.html`;
  // Most Android Dumps and recovery rows publish no device name, only the
  // codename. Say "gts9 builds" there instead of "gts9 (gts9) builds".
  const named = Boolean(dev.name) && dev.name.toLowerCase() !== dev.code.toLowerCase();
  const name = named ? dev.name : dev.code;
  const title = named
    ? `${name} (${dev.code}) builds | Doctor Fix Pro`
    : `${name} builds | Doctor Fix Pro`;
  const fams = dev.families.length;
  const famText = fams === 1 ? dev.families[0] : `${fams} families`;
  const desc = `Every build for ${name}${named ? ` (${dev.code})` : ""}: ${dev.rows.length} build${
    dev.rows.length === 1 ? "" : "s"
  } from ${famText}, with version, build date, size, SHA-256 and the download link.`;
  const lead = named
    ? `<b>${dev.rows.length}</b> build${dev.rows.length === 1 ? "" : "s"} for <b>${esc(dev.code)}</b>`
    : `<b>${dev.rows.length}</b> build${dev.rows.length === 1 ? "" : "s"} for the <b>${esc(dev.code)}</b> codename`;

  // Two honest lines, in place of an empty table. A model with no custom ROM
  // gets a plain sentence saying so, and a row that links the vendor's own
  // record instead of a file says where the file actually comes from.
  const STOCK_FAMILIES = new Set([
    "Stock firmware",
    "Motorola firmware",
    "Google factory images",
    "Nothing archive",
    "Xiaomi firmware",
  ]);
  const NOT_A_ROM = new Set([
    "Stock firmware",
    "Android Dumps",
    "Recovery",
    "GApps",
    "Magisk",
    "Google factory images",
    "Nothing archive",
  ]);
  const notes = [];
  if (!dev.rows.some((row) => !NOT_A_ROM.has(String(row.f)))) {
    notes.push("No custom ROM for this model yet. Official firmware below.");
  }
  // Motorola publishes no download of its own, and the index's Motorola rows
  // come from a third-party mirror. A model with no row at all says so instead
  // of leaving the reader to guess whether the page is just thin.
  if (
    /motorola|^moto\b/i.test(String(dev.name || "")) &&
    !dev.rows.some((row) => STOCK_FAMILIES.has(String(row.f)))
  ) {
    notes.push(
      "No official firmware for this model: Motorola does not publish a download, and this page does not link a mirror."
    );
  }
  if (dev.rows.some((row) => row.k === "page" && row.f === "Stock firmware")) {
    notes.push(
      dev.rows.some((row) => row.k === "page" && /samsung/i.test(String(row.r || "")))
        ? "Samsung publishes the build record, not a file: get this firmware through Smart Switch or your phone's own updater."
        : "The vendor publishes the version, not a direct file: their own download links expire, so this row opens the vendor's page."
    );
  }
  const notesHtml = notes.length
    ? `\n  ${notes.map((note) => `<p class="note">${esc(note)}</p>`).join("\n  ")}`
    : "";

  const body = rows
    .map((row) => {
      // A row whose link is the vendor's own page says so: a Download button
      // that opens a page is the kind of thing that costs a reader's trust.
      const dl = row.u
        ? `<a href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">${
            row.k === "page" ? "Official page" : "Download"
          }</a>`
        : `<span class="none">No link</span>`;
      const src = row.s && row.u
        ? `<a href="${esc(row.s)}" target="_blank" rel="noopener noreferrer">Source post</a>`
        : row.s && !row.u
          ? `<a href="${esc(row.s)}" target="_blank" rel="noopener noreferrer">Source post</a>`
          : "";
      const rec = row.ri
        ? `<a href="${esc(row.ri)}" target="_blank" rel="noopener noreferrer">Recovery</a>`
        : "";
      return `      <tr>
        <td class="fam" data-l="Family">${esc(row.f)}</td>
        <td class="ver" data-l="Version">${esc(row.v)}</td>
        <td class="date" data-l="Build date">${esc(row.b)}</td>
        <td class="size" data-l="Size">${esc(sizeLabel(row.z)) || '<span class="none">-</span>'}</td>
        <td data-l="SHA-256">${
          row.h ? `<code class="sha">${esc(row.h)}</code>` : '<span class="none">-</span>'
        }</td>
        <td class="dl">${dl}${rec ? " " + rec : ""}${src ? " " + src : ""}</td>
      </tr>`;
    })
    .join("\n");

  // Structured data for the page itself: its own build list, and where it sits
  // in the site. A row with no download URL is left out rather than published
  // as an empty entry.
  const ldItems = [];
  for (const row of rows) {
    if (!row.u) continue;
    const entry = {
      "@type": "ListItem",
      position: ldItems.length + 1,
      item: {
        "@type": "SoftwareApplication",
        name: [name, row.f, row.v].filter(Boolean).join(" "),
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Android",
        downloadUrl: row.u,
      },
    };
    if (row.v) entry.item.softwareVersion = String(row.v);
    if (row.b) entry.item.datePublished = String(row.b);
    const bytes = Number(row.z);
    if (Number.isFinite(bytes) && bytes > 0) entry.item.fileSize = bytes;
    ldItems.push(entry);
  }
  const ldName = named ? `${name} (${dev.code})` : name;
  const ldList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${ldName} builds`,
    numberOfItems: ldItems.length,
    itemListElement: ldItems,
  };
  const ldBreadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Index", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "All devices", item: `${SITE_URL}/devices.html` },
      { "@type": "ListItem", position: 3, name: ldName, item: url },
    ],
  };

  // A guide that targets this device, when one has been published as a post.
  const article = articles && (articles[String(dev.code).toLowerCase()] || articles[dev.slug]);
  const articleHtml = article
    ? `\n  <p class="guide-row"><a class="guide-link" href="../posts/${esc(article.slug)}.html">${esc(
        article.title || "Read the guide"
      )}</a></p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${ldJson(ldList)}
${ldJson(ldBreadcrumb)}
<meta property="og:type" content="article">
<meta property="og:site_name" content="Doctor Fix Pro">
<meta property="og:title" content="${esc(named ? `${name} (${dev.code}) builds` : `${name} builds`)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta name="theme-color" content="#0f1317">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230f1317'/%3E%3Cpath d='M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z' fill='%232fb6cc'/%3E%3C/svg%3E">
<link rel="stylesheet" href="device.css">
${THEME_HEAD}
<!-- GoatCounter: cookie-free page views, no consent banner needed.
     Account: https://doctorfixpro.goatcounter.com (site code "doctorfixpro"). -->
<script data-goatcounter="https://doctorfixpro.goatcounter.com/count"
        async src="https://gc.zgo.at/count.js"></script>
</head>
<body>
${renderHeader({ base: "../", active: "devices" })}

<main class="wrap">
  ${renderCrumbs({ base: "../", sectionId: "devices", trail: [{ label: esc(name) }] })}
  <div class="hero">
    <h1>${esc(name)}${named ? `<span class="code">${esc(dev.code)}</span>` : ""}</h1>
  </div>
  <p class="sub">${lead} from <b>${esc(famText)}</b>. Newest build date <b>${esc(
    dev.newest || "-"
  )}</b>. Download links open the original source in a new tab.</p>${notesHtml}
  <div class="notify" lang="ar" dir="rtl">
    <p class="notify-h">تنبيه على تيليجرام عند صدور بناء جديد لهذا الجهاز</p>
    <p class="notify-p">الصفحة تتحدث كل يوم من تلقاء نفسها. اضغط الزر، وتصلك رسالة واحدة على تيليجرام عند نزول كل بناء جديد لهذا الجهاز.</p>
    <p class="notify-btn"><a class="btn" href="${esc(notifyLink(dev.code))}" rel="noopener">نبهني على تيليجرام</a></p>
    <p class="notify-alt" lang="en" dir="ltr">Get one Telegram message each time a new build for this device lands.</p>
    <p class="notify-alt" lang="ru" dir="ltr">Одно сообщение в Telegram, когда для этого устройства выходит новая сборка.</p>
  </div>
${articleHtml}
  <div class="card">
    <table class="tbl">
      <caption>Every build for ${esc(name)}${named ? ` (${esc(dev.code)})` : ""}</caption>
      <thead>
        <tr><th scope="col">Family</th><th scope="col">Version</th><th scope="col">Build date</th><th scope="col">Size</th><th scope="col">SHA-256</th><th scope="col">Download</th></tr>
      </thead>
      <tbody>
${body || '        <tr><td class="empty" colspan="6">No builds recorded for this device.</td></tr>'}
      </tbody>
    </table>
  </div>
  ${renderPager({ prev, next, labelPrev: "Previous codename", labelNext: "Next codename" })}
${keptHtml}
</main>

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
        <span>Android flash &amp; ROMs &middot; build index</span>
      </div>
    </div>
    ${FOOTER_LINKS_HTML}
  </div>
  <div class="wrap foot-legal">
    <p>Builds are grouped by family. LineageOS links follow the latest build for each device; older builds are pruned by the mirror.</p>
    <p>All download links point to the original source posts and open in a new tab.</p>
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

/* ------------------------------------------------- index crawl block */

/** Markers index.html carries; build.mjs fills the block between them. */
export const INDEX_BLOCK_START = "<!--DEVICE-INDEX:START-->";
export const INDEX_BLOCK_END = "<!--DEVICE-INDEX:END-->";

/**
 * The homepage renders its list in JavaScript, so its HTML used to hold almost
 * nothing a crawler could read. This block puts real text and real links in the
 * markup: what the index holds, and the newest 50 device pages.
 */
const CRAWL_TEXT = {
  en: (n) =>
    `This index holds ${n.builds} Android builds for ${n.devices} devices and codenames across ${n.families} ROM families, and stock firmware for ${n.brands} brands. Every device has its own page with its builds, ROM and recovery versions, build dates, file sizes and download links, and the whole set is listed A to Z on <a href="devices.html">all device pages</a>. Looking for a ROM, firmware, recovery or stock firmware for a codename? Start there.`,
  ar: (n) =>
    `الفهرس فيه ${n.builds} إصدار أندرويد لـ${n.devices} جهاز وكودنايم عبر ${n.families} عائلة رومات، وفيرموير رسمي لـ${n.brands} ماركة. كل جهاز ليه صفحته بإصداراته وإصدارات الروم والريكفري وتواريخ البناء وأحجام الملفات ولينكات التحميل، والقائمة كلها من الألف للياء على <a href="devices.html">صفحات الأجهزة</a>. بتدور على روم أو فيرموير أو ريكفري لكودنايم؟ ابدأ من هناك.`,
  ru: (n) =>
    `В каталоге ${n.builds} сборок Android для ${n.devices} устройств и кодовых имён в ${n.families} семействах ROM, а также стоковые прошивки для ${n.brands} брендов. У каждого устройства своя страница со сборками, версиями ROM и recovery, датами сборки, размерами файлов и ссылками на скачивание, а полный список от A до Z — на <a href="devices.html">странице всех устройств</a>. Ищете ROM, прошивку или recovery по кодовому имени? Начните оттуда.`,
};

const CRAWL_HEAD = {
  en: "Newest 50 device pages",
  ar: "أحدث 50 صفحة جهاز",
  ru: "50 последних страниц устройств",
};

export function renderIndexCrawlBlock(rows, { brands = 0, lang = "en" } = {}) {
  const devices = groupDevices(rows);
  // Families that ship per-device builds: the same set the ROM family pages
  // count, so "N families" means the same thing on both.
  const families = new Set(
    rows
      .map((r) => String(r.f))
      .filter((f) => f && f !== "Stock firmware" && !PACKAGE_FAMILIES.has(f))
  );
  const newest = devices
    .slice()
    .sort((a, b) => String(b.newest || "").localeCompare(String(a.newest || "")) || a.slug.localeCompare(b.slug))
    .slice(0, 50);
  const num = (n) => Number(n).toLocaleString("en-US");
  const label = (d) => (d.name && d.name.toLowerCase() !== d.code.toLowerCase() ? d.name : d.code);
  const prefix = lang === "en" ? "" : "../";
  const links = newest
    .map((d) => `      <li><a href="${prefix}${DEVICE_DIR}/${esc(d.slug)}.html">${esc(label(d))}</a></li>`)
    .join("\n");
  const text = (CRAWL_TEXT[lang] || CRAWL_TEXT.en)({
    builds: num(rows.length),
    devices: num(deviceCount(rows)),
    families: num(families.size),
    brands: num(brands),
  });
  return `${INDEX_BLOCK_START}
  <section class="devlinks" aria-label="Device pages">
    <p class="devlinks-p">${text}</p>
    <h3 class="devlinks-h">${CRAWL_HEAD[lang] || CRAWL_HEAD.en}</h3>
    <ul class="devlinks-list">
${links}
    </ul>
  </section>
  ${INDEX_BLOCK_END}`;
}

/* ------------------------------------------------------- sitemap, robots */

export function renderSitemap(devices, generated, extra = []) {
  const lastmod = day(generated);
  // The daily pages (new.html and the archive) come straight after the home
  // page: they are what changes every day, so a crawler should find them first.
  const extraUrls = extra.map(
    (e) =>
      `  <url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${esc(e.lastmod)}</lastmod>` : ""}${
        e.changefreq ? `<changefreq>${esc(e.changefreq)}</changefreq>` : ""
      }${e.priority ? `<priority>${esc(e.priority)}</priority>` : ""}</url>`
  );
  const urls = [
    `  <url><loc>${esc(SITE_URL + "/")}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>daily</changefreq><priority>1.0</priority></url>`,
    // The A-Z list of every device page. Its ar and ru twins were in the
    // sitemap; the English one was missing because this page is written here
    // rather than by the modules that add their own entries.
    `  <url><loc>${esc(SITE_URL + "/" + DEVICES_PAGE)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>daily</changefreq><priority>0.9</priority></url>`,
    ...extraUrls,
    ...devices.map((dev) => {
      // A device whose builds did not change keeps its own date, so the signal
      // means something; a device with no dated build gets no lastmod at all.
      const stamp = day(dev.newest) ? (day(dev.newest) < lastmod ? day(dev.newest) : lastmod) : "";
      return `  <url><loc>${esc(`${SITE_URL}/${DEVICE_DIR}/${dev.slug}.html`)}</loc>${
        stamp ? `<lastmod>${stamp}</lastmod>` : ""
      }</url>`;
    }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

/* A sitemap index that points at the sitemap. Search Console can hold a stuck
   "couldn't fetch" row for a URL it has never successfully read; a second,
   separate URL for the same file gives it a fresh entry with no cached failure
   behind it. Both files are published and neither replaces the other. */
export function renderSitemapIndex(generated) {
  const lastmod = day(generated);
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${esc(SITE_URL + "/sitemap.xml")}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</sitemap>
</sitemapindex>
`;
}

export const ROBOTS_TXT = `# Doctor Fix Pro - https://doctorfixpro.vercel.app/
User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;

/* ------------------------------------------------------- all devices A-Z */

/** The list page's styling, unchanged from the page it replaces. */
const DEVICES_CSS = `:root{--bg:#0f1317;--bg2:#151b21;--line:#243039;--fg:#e6edf3;--dim:#93a4b1;--acc:#2fb6cc}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
a{color:var(--acc);text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:1100px;margin:0 auto;padding:0 16px}
header.h{position:sticky;top:0;z-index:5;background:rgba(15,19,23,.94);border-bottom:1px solid var(--line);backdrop-filter:blur(8px)}
.h-in{display:flex;align-items:center;gap:12px;padding:12px 0;flex-wrap:wrap}
.brand{display:flex;flex-direction:column;line-height:1.15;margin-right:auto}
.brand strong{font-size:15px}
.brand span{font-size:12px;color:var(--dim)}
.btn{border:1px solid var(--line);border-radius:8px;padding:7px 11px;font-size:13px;color:var(--fg);background:var(--bg2)}
h1{font-size:26px;margin:26px 0 6px}
.lead{color:var(--dim);margin:0 0 18px;max-width:70ch}
.facts{display:flex;gap:18px;flex-wrap:wrap;margin:0 0 20px;padding:0;list-style:none;font-size:14px;color:var(--dim)}
.facts b{color:var(--fg)}
#q{width:100%;padding:11px 13px;border-radius:10px;border:1px solid var(--line);background:var(--bg2);color:var(--fg);font-size:15px;margin:0 0 14px}
.jump{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 22px;padding:0;list-style:none}
.jump a{display:block;min-width:30px;text-align:center;border:1px solid var(--line);border-radius:7px;padding:4px 7px;font-size:13px;color:var(--dim)}
h2{font-size:19px;margin:30px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:4px 18px;margin:0;padding:0;list-style:none}
.grid li{font-size:14px;padding:2px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.grid .c{color:var(--dim);font-size:12px}
.grid li.hide{display:none}
footer{border-top:1px solid var(--line);margin-top:40px;padding:18px 0 40px;color:var(--dim);font-size:13px}
footer a{margin-right:14px}
@media(max-width:520px){h1{font-size:22px}.grid{grid-template-columns:1fr}}
.al{line-height:2;font-size:14px;margin:0 0 6px}
.al a{white-space:nowrap}
h2 .n{color:var(--dim);font-weight:400;font-size:14px;margin-left:6px}`;

const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230f1317'/%3E%3Cpath d='M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z' fill='%232fb6cc'/%3E%3C/svg%3E";

const AZ_ORDER = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "num"];

/**
 * devices.html: every device page, A to Z.
 *
 * This page used to be written by hand, which is how it came to link
 * device/galahad.html long after that page had been dropped from the index.
 * It is generated from the same list the pages are written from, so a link on
 * it can never outlive the page it points at.
 */
export function renderDevicesPage(devices, generated = "") {
  const list = devices.slice().sort((a, b) => a.slug.localeCompare(b.slug));
  const n = list.length;
  const groups = new Map();
  for (const dev of list) {
    const first = String(dev.slug).charAt(0);
    const key = /[a-z]/i.test(first) ? first.toUpperCase() : "num";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(dev);
  }
  const present = AZ_ORDER.filter((k) => groups.has(k));
  const jump = present
    .map((k) => `<li><a href="#${k}">${k === "num" ? "0-9" : k}</a></li>`)
    .join("");
  const sections = present
    .map((k) => {
      const links = groups
        .get(k)
        .map((dev) => `<a href="device/${esc(dev.slug)}.html">${esc(dev.slug)}</a>`)
        .join(" · ");
      return `<h2 id="${k}">${k === "num" ? "0-9" : k} <span class="n">${groups.get(k).length}</span></h2>\n<p class="al">${links}</p>`;
    })
    .join("\n");

  const title = `All ${n} device pages, A to Z | Doctor Fix Pro`;
  const desc = `Every device page in the Doctor Fix Pro index, A to Z: ${n} codenames with their ROM, recovery and stock firmware builds, one page each.`;
  const url = `${SITE_URL}/${DEVICES_PAGE}`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "All device pages, A to Z",
    url,
    description: `Every device page in the Doctor Fix Pro index: ${n} codenames with their builds.`,
    isPartOf: { "@type": "WebSite", name: "Doctor Fix Pro", url: `${SITE_URL}/` },
    publisher: {
      "@type": "Organization",
      name: "Doctor Fix Pro",
      url: `${SITE_URL}/`,
      sameAs: [
        "https://t.me/russiagsm",
        "https://t.me/doctorfixpro_group",
        "https://doctorfixprosite.blogspot.com/",
        "https://github.com/elfaresgsm/doctorfixpro",
      ],
    },
  };

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Doctor Fix Pro">
<meta property="og:title" content="All ${n} device pages, A to Z">
<meta property="og:description" content="Every device page in the Doctor Fix Pro index: ${n} codenames, one page each, with build dates and direct download links.">
<meta property="og:url" content="${esc(url)}">
<meta name="theme-color" content="#0f1317">
<meta name="color-scheme" content="dark">
<link rel="icon" href="${ICON}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<style>
${DEVICES_CSS}
</style>
${THEME_HEAD}
</head>
<body>
${renderHeader({ base: "", active: "devices" })}
<main class="wrap">
  ${renderCrumbs({ base: "", sectionId: "devices" })}
  <h1>Every device page, A to Z</h1>
<p class="lead">One page for every codename in the index: its builds, version, build date, file size and a download link that goes straight to the source. ${n} device pages. Use the box below or your browser&#39;s find to jump to a codename.</p>
<input id="q" type="search" placeholder="Filter by codename, for example kenzo or alioth" aria-label="Filter devices">
<ul class="jump">${jump}</ul>
${sections}
</main>
<footer><div class="wrap">
  <a href="index.html">Index</a><a href="flash.html">Flash &amp; ROMs</a><a href="posts.html">Guides</a><a href="stock.html">Stock firmware</a><a href="new.html">What&#39;s new</a><a href="https://t.me/russiagsm" target="_blank" rel="noopener">Channel</a><a href="https://t.me/doctorfixpro_group" target="_blank" rel="noopener">Group</a><a href="https://doctorfixprosite.blogspot.com/" target="_blank" rel="noopener">Blog</a>
  <p>Flashing is at your own risk. Back up your data first. &copy; ${esc(String(generated || "").slice(0, 4) || "2026")} Doctor Fix Pro</p>
</div></footer>
<script>
(function(){
  var q=document.getElementById('q');
  if(!q) return;
  var ps=[].slice.call(document.querySelectorAll('p.al'));
  q.addEventListener('input', function(){
    var v=q.value.trim().toLowerCase();
    ps.forEach(function(p){
      var any=false;
      [].slice.call(p.querySelectorAll('a')).forEach(function(a){
        var hit = !v || a.textContent.toLowerCase().indexOf(v)>-1;
        a.style.display = hit ? '' : 'none';
        if(hit) any=true;
      });
      p.style.display = any ? '' : 'none';
      var h=p.previousElementSibling;
      if(h && h.tagName==='H2') h.style.display = any ? '' : 'none';
    });
  });
})();
</script>
${THEME_SCRIPT}
</body>
</html>
`;
}

/**
 * A codename that moved onto its merged page keeps a small redirect here, so a
 * link from a search result, a forum post or an old copy of devices.html still
 * lands on the phone instead of a 404.
 */
export function renderAliasPage(from, to, generated = "") {
  const target = `${slugify(to)}.html`;
  const url = `${SITE_URL}/${DEVICE_DIR}/${target}`;
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<title>${esc(from)} has moved to ${esc(to)} | Doctor Fix Pro</title>
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="noindex, follow">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
</head>
<body>
<p>${esc(from)} is the same device as ${esc(to)}. <a href="${esc(target)}">Every build for ${esc(to)}</a>.</p>
${THEME_SCRIPT}
</body>
</html>
`;
}

/* --------------------------------------------------------------- writing */

/** Write only what changed, and drop pages for devices that left the index. */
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

export async function writeDevicePages({
  root,
  rows,
  sections,
  indexHtml,
  generated,
  sitemapExtra = [],
  articles = null,
  aliases = {},
  history = {},
  dryRun = false,
}) {
  const devices = groupDevices(rows);
  const stats = { devices: devices.length, pages: devices.length, written: 0, removed: 0, bytes: 0 };
  const dir = join(root, DEVICE_DIR);
  const css = renderCss(indexHtml);

  if (dryRun) {
    for (const dev of devices) stats.bytes += Buffer.byteLength(renderDevicePage(dev, { sections, generated, articles }));
    return { ...stats, dryRun: true };
  }

  await mkdir(dir, { recursive: true });
  await put(join(dir, "device.css"), css, stats);

  const keep = new Set(["device.css"]);
  // Previous and next in the same A-Z order the device list uses, so a reader
  // can walk the codenames without going back to the index each time.
  for (let i = 0; i < devices.length; i++) {
    const dev = devices[i];
    const file = `${dev.slug}.html`;
    keep.add(file);
    const prev = devices[i - 1] ? { href: `${devices[i - 1].slug}.html`, label: devices[i - 1].name } : null;
    const next = devices[i + 1] ? { href: `${devices[i + 1].slug}.html`, label: devices[i + 1].name } : null;
    const older = history[dev.code] || history[String(dev.code).toLowerCase()] || [];
    await put(join(dir, file), renderDevicePage(dev, { sections, generated, articles, prev, next, older }), stats);
  }

  // A codename merged onto another one keeps a redirect page, so nothing that
  // already links to it breaks. Written before the sweep below, and kept.
  let redirects = 0;
  for (const [from, to] of Object.entries(aliases || {})) {
    const fromFile = `${slugify(from)}.html`;
    if (keep.has(fromFile) || !keep.has(`${slugify(to)}.html`)) continue;
    await put(join(dir, fromFile), renderAliasPage(from, to, generated), stats);
    keep.add(fromFile);
    redirects += 1;
  }
  stats.redirects = redirects;

  // The A-Z list is generated from this same list, so it can never point at a
  // page that was not written.
  await put(join(root, DEVICES_PAGE), renderDevicesPage(devices, generated), stats);

  // A device that dropped out of the index must not keep a stale page, or the
  // sitemap and the directory drift apart.
  let existing = [];
  try {
    existing = await readdir(dir);
  } catch {
    existing = [];
  }
  for (const file of existing) {
    if (!file.endsWith(".html") || keep.has(file)) continue;
    await unlink(join(dir, file));
    stats.removed++;
  }

  await put(join(root, "sitemap.xml"), renderSitemap(devices, generated, sitemapExtra), stats);
  await put(join(root, "sitemap-index.xml"), renderSitemapIndex(generated), stats);
  await put(join(root, "robots.txt"), ROBOTS_TXT, stats);
  return stats;
}

