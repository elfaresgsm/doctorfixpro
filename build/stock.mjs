/**
 * Doctor Fix Pro - stock firmware family (romprovider.com)
 * ---------------------------------------------------------------------------
 * The index had community ROMs and Google factory images, but no vendor stock
 * firmware for the brands people actually own (Samsung aside, which has no
 * free direct-file source). romprovider.com publishes one page per model with
 * the newest build, its version, region, size and a download link. That is
 * exactly one row per device, which is the shape this index already uses.
 *
 * What this module does on every build:
 *   1. reads data/stock-cache.json (committed, so a failed fetch keeps the row)
 *   2. refreshes the catalog - the sitemap index and one listing page per
 *      brand - when it is older than catalogHours
 *   3. fetches the model pages whose sitemap <lastmod> changed, up to
 *      maxPagesPerRun, so the daily run stays a few hundred requests
 *   4. turns every cached page into a row
 *
 * Only rows with a file link survive: a manufacturer CDN file, or a Google
 * Drive file converted to its download URL. A page whose only links are
 * MediaFire or Mega pages is skipped - those are pages, not files, and the
 * owner asked for direct links only. A download that needs an account or a
 * login is never linked; a password the source prints for its own archive is
 * carried in the version cell.
 *
 * CLI (used to seed the cache once, resumable, safe to stop):
 *   node build/stock.mjs --fill --seconds 100
 *   node build/stock.mjs --fill --refresh
 *   node build/stock.mjs --stats
 *
 * Node 20+, no dependencies. Read-only towards romprovider apart from polite
 * page requests; it never writes to the site, the payload or another cache.
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const STOCK_CACHE_PATH = join(ROOT, "data", "stock-cache.json");

const UA = "doctorfixpro-build (+https://github.com/elfaresgsm/doctorfixpro)";
const SITEMAP_INDEX = "https://romprovider.com/sitemap_index.xml";
const BRAND_SKIP = new Set(["twrp", "download", "other"]);
// Brands the owner asked about come first, so a partial fill is still the
// part he cares about.
const PRIORITY = [
  "samsung", "xiaomi", "oppo", "vivo", "realme", "oneplus", "huawei", "honor",
  "tecno", "infinix", "itel", "transsion", "motorola", "zte", "lenovo", "hmd",
  "sony", "nothing", "nubia", "meizu",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, { tries = 3, timeout = 35000 } = {}) {
  let lastErr = new Error(`GET ${url} failed`);
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(timeout),
      });
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < tries) await sleep(800 * attempt);
    }
  }
  throw lastErr;
}

async function mapLimit(items, limit, worker) {
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/* ---------------------------------------------------------------- parsing */

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
};

const stripTags = (s) => String(s || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&#038;/g, "&");

/** "November 26, 2026 01:36:00" -> 2026-11-26 */
function isoDate(text) {
  const m = /([A-Z][a-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(String(text || ""));
  if (m && MONTHS[m[1].toLowerCase()]) {
    return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  }
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(String(text || ""));
  return iso ? iso[0] : "";
}

/** A build date inside the version string, e.g. ..._20260826.0000.00_... */
function versionDate(v) {
  const m = /(20\d{2})(\d{2})(\d{2})/.exec(String(v || ""));
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31) {
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(String(v || ""));
  return iso ? iso[1] : "";
}

const FW_EXT = /\.(zip|rar|7z|tgz|tar|tar\.md5|md5|bin|img|ofp|kdz|ozip|pac|nb0|ftf|gz)$/i;
// A page, not a file: these hosts serve an interstitial, a login or a client.
const PAGE_HOST = /(mediafire\.com|mega\.nz|mega\.co\.nz|4pda|yadi\.sk|disk\.yandex|sourceforge\.net|romprovider\.com|firmwaredrive\.com|drive\.google\.com\/drive\/folders)/i;

/** The file a download button points at, or null when it is only a page. */
export function fileLink(raw) {
  const url = decode(String(raw || "").trim());
  if (!url.startsWith("https://")) return null;
  if (PAGE_HOST.test(url)) return null;
  const drive = /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,})/.exec(url);
  if (drive) {
    return { u: `https://drive.usercontent.google.com/download?id=${drive[1]}&export=download&confirm=t`, k: "drive" };
  }
  if (FW_EXT.test(url.split("?")[0])) return { u: url, k: "file" };
  return null;
}

/** "8.9" (GB, romprovider's bare number), "6.42 GB", "512 MB" -> bytes. */
export function sizeBytes(raw, unit) {
  const value = Number(String(raw || "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(value) || value <= 0) return 0;
  const u = String(unit || "").toUpperCase();
  if (u === "GB") return Math.round(value * 1024 ** 3);
  if (u === "MB") return Math.round(value * 1024 ** 2);
  return Math.round(value * (value < 100 ? 1024 ** 3 : 1024 ** 2));
}

const CARRIER = /<div class="firmware-carrier">([\s\S]*?)(?=<div class="firmware-carrier">|<div class="disclaimer|<footer|<\/main>|$)/g;
const PASSWORD = /(?:password|passwd|كلمة\s*السر)\s*[:=]\s*([A-Za-z0-9._@-]{3,40})/i;

/**
 * One model page -> the newest build that has a real file link.
 * Returns { row } or { skip: reason }.
 */
export function parseModel(html) {
  if (!html) return { skip: "gone" };
  if (/No Firmware Available/i.test(html)) return { skip: "empty" };
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const pw = PASSWORD.exec(stripTags(body));
  const builds = [];
  let m;
  CARRIER.lastIndex = 0;
  while ((m = CARRIER.exec(body))) {
    const block = m[1];
    const version = stripTags((/Version:\s*([\s\S]*?)<\/h3>/.exec(block) || [])[1] || "");
    if (!version) continue;
    const updated = isoDate((/Updated:<\/strong>\s*([^<]+)/.exec(block) || [])[1] || "");
    const region = stripTags((/Region:<\/strong>\s*([^<]+)/.exec(block) || [])[1] || "");
    const sizeRaw = ((/Size:<\/strong>\s*([^<]+)/.exec(block) || [])[1] || "").trim();
    const action = /<div class="download-actions"[\s\S]*?href="([^"]+)"/.exec(block);
    const link = action ? fileLink(action[1]) : null;
    if (!link) continue;
    const date = versionDate(version) || updated;
    if (!date) continue;
    const unit = /(GB|MB)/i.exec(sizeRaw);
    builds.push({
      v: version,
      b: date,
      u: link.u,
      k: link.k,
      g: region,
      z: sizeBytes(sizeRaw, unit ? unit[1] : ""),
      upd: updated,
    });
  }
  // "latest" and "Not Found" are the site's placeholders, not a version.
  const real = builds.filter((b) => b.v && !/^(latest|not found|unknown|n\/?a)$/i.test(b.v.trim()));
  if (!real.length) return { skip: "noversion" };
  builds.length = 0;
  builds.push(...real);
  const neutral = (g) => (["", "global", "international", "europe", "india"].includes(String(g).toLowerCase()) ? 1 : 0);
  builds.sort((a, b) => String(b.b).localeCompare(String(a.b)) || neutral(b.g) - neutral(a.g));
  const best = builds[0];
  const region = best.g && !/^(unknown|n\/?a|-)$/i.test(best.g) ? best.g : "";
  const v = region && !new RegExp(region, "i").test(best.v) ? `${best.v} (${region})` : best.v;
  return { row: { v: pw ? `${v} · pass: ${pw[1]}` : v, b: best.b, u: best.u, k: best.k, z: best.z } };
}

/** A brand listing page -> the brand's name and its models. */
export function parseBrand(html, slug) {
  const title = stripTags((/<title>([\s\S]*?)<\/title>/.exec(html || "") || [])[1] || "");
  const name = title.split(/\s+(?:Firmware|Stock ROM|ROM)\b/)[0].trim() || slug;
  const items = [];
  const re = /<div class="device-item">\s*<h3>([\s\S]*?)<\/h3>\s*<p><strong>Codename:<\/strong>\s*([\s\S]*?)<\/p>[\s\S]*?href="(https:\/\/romprovider\.com\/firmware\/[^"]+)"/g;
  let m;
  while ((m = re.exec(html || ""))) {
    const d = stripTags(m[1]);
    const c = stripTags(m[2]);
    const url = decode(m[3]);
    if (d && c && /^https:\/\/romprovider\.com\/firmware\/[a-z0-9_-]+\/[A-Za-z0-9][A-Za-z0-9._%+-]*\/$/.test(url)) {
      items.push({ d, c, u: url });
    }
  }
  return { name, items };
}

/* ------------------------------------------------------------------ cache */

export async function readCache(path = STOCK_CACHE_PATH) {
  try {
    const raw = JSON.parse(await readFile(path, "utf8"));
    return { brands: raw.brands || {}, pages: raw.pages || {}, catalog_at: raw.catalog_at || 0 };
  } catch {
    return { brands: {}, pages: {}, catalog_at: 0 };
  }
}

async function saveCache(cache, path = STOCK_CACHE_PATH) {
  await writeFile(path, JSON.stringify(cache));
}

/** Refresh the catalog: the sitemap index, each brand sitemap, each listing. */
async function refreshCatalog(cache, problems, { force = false } = {}) {
  const fresh = !force && cache.catalog_at > Date.now() - 12 * 3600 * 1000 && Object.keys(cache.brands).length > 50;
  if (fresh) return;
  const index = await get(SITEMAP_INDEX);
  if (!index) throw new Error("romprovider sitemap index did not answer");
  const sitemaps = [...index.matchAll(/<loc>(https:\/\/romprovider\.com\/sitemaps\/sitemap_([a-z0-9_-]+)\.xml)<\/loc>/g)];
  if (sitemaps.length < 40) throw new Error(`only ${sitemaps.length} brand sitemaps in the index`);
  for (const [, url, slug] of sitemaps) {
    if (BRAND_SKIP.has(slug)) continue;
    let xml;
    try {
      xml = await get(url);
    } catch (err) {
      problems.push(`stock ${slug}: ${err.message}`);
      continue;
    }
    if (!xml) continue;
    const lastmods = new Map();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) lastmods.set(m[1], m[2]);
    if (!lastmods.size) for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) lastmods.set(m[1], "");
    let brand = cache.brands[slug];
    if (!brand || !brand.models || !brand.models.length) {
      try {
        const page = await get(`https://romprovider.com/firmware/${slug}/`);
        const parsed = parseBrand(page, slug);
        brand = { name: parsed.name, models: parsed.items };
        cache.brands[slug] = brand;
      } catch (err) {
        problems.push(`stock ${slug} listing: ${err.message}`);
        continue;
      }
    }
    for (const model of brand.models) model.lm = lastmods.get(model.u) || "";
  }
  cache.catalog_at = Date.now();
}

/**
 * The pages this run should read. A brand sitemap carries no per-URL date, so
 * freshness is by age: a model never read comes first, then the pages read
 * longest ago. With maxPagesPerRun at 600 the whole catalog cycles about once
 * every three weeks, which is what a vendor firmware page needs.
 */
function pending(cache, refreshDays = 21) {
  const cutoff = Date.now() - refreshDays * 86400 * 1000;
  const out = [];
  for (const [slug, brand] of Object.entries(cache.brands)) {
    for (const model of brand.models || []) {
      const cached = cache.pages[model.u];
      if (cached && cached.t && cached.t > cutoff) continue;
      out.push({ slug, model, t: (cached && cached.t) || 0 });
    }
  }
  const rank = (slug) => (PRIORITY.indexOf(slug) < 0 ? 99 : PRIORITY.indexOf(slug));
  out.sort((a, b) => a.t - b.t || rank(a.slug) - rank(b.slug) || a.slug.localeCompare(b.slug));
  return out;
}

/**
 * Read up to `limit` model pages, refreshing the catalog when it is stale.
 * One failure keeps the row the cache already had and leaves its lastmod
 * behind, so the next run tries that page again.
 */
async function fill(cache, problems, { limit = 400, concurrency = 4, delayMs = 250, refreshDays = 21 } = {}) {
  await refreshCatalog(cache, problems);
  const todo = pending(cache, refreshDays).slice(0, limit);
  let ok = 0;
  let skipped = 0;
  let failed = 0;
  await mapLimit(todo, concurrency, async ({ slug, model }) => {
    let html;
    try {
      html = await get(model.u);
    } catch (err) {
      failed += 1;
      const before = cache.pages[model.u] || {};
      if (/HTTP (403|404|410)/.test(err.message)) {
        // The site refuses this URL outright: keep whatever row it had, and do
        // not ask again until the page is due for its next cycle.
        cache.pages[model.u] = { ...before, t: Date.now(), x: before.x || "refused" };
        return;
      }
      cache.pages[model.u] = { ...before, lm: "", retry: Date.now() };
      problems.push(`stock ${model.c}: ${err.message}`);
      return;
    }
    const parsed = parseModel(html);
    if (parsed.row) {
      ok += 1;
      cache.pages[model.u] = { lm: model.lm, t: Date.now(), r: { ...parsed.row, d: model.d, c: model.c, s: slug } };
    } else {
      skipped += 1;
      cache.pages[model.u] = { lm: model.lm, t: Date.now(), x: parsed.skip };
    }
    if (delayMs) await sleep(delayMs);
  });
  return { todo: todo.length, ok, skipped, failed };
}

/* -------------------------------------------------------------- the rows */

/** Every cached page with a file link, as index rows. */
export function stockRows(cache, familyName, problems = []) {
  const rows = [];
  const seen = new Set();
  for (const [url, rec] of Object.entries(cache.pages)) {
    if (!rec || !rec.r) continue;
    const r = rec.r;
    if (!r.v || /^(latest|not found|unknown|n\/?a)$/i.test(String(r.v).trim())) continue;
    // A cache seeded before the region rule can still carry " (Unknown)".
    const version = String(r.v).replace(/\s*\((unknown|n\/?a)\)\s*$/i, "").trim();
    const brand = (cache.brands[r.s] || {}).name || r.s;
    const key = `${r.c}\u0000${r.v}\u0000${r.b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      d: r.d,
      c: r.c,
      f: familyName,
      r: brand,
      v: version,
      b: r.b,
      u: r.u,
      ...(r.z ? { z: r.z } : {}),
    });
  }
  const broken = rows.filter((row) => !row.d || !row.c || !/^\d{4}-\d{2}-\d{2}$/.test(row.b) || !/^https:\/\//.test(row.u));
  for (const row of broken.slice(0, 5)) problems.push(`stock row dropped (${row.c || "?"}): incomplete`);
  return rows.filter((row) => !broken.includes(row));
}

/**
 * Called by build/build.mjs for the family whose source is "stock".
 * Fetches what is due, keeps the cache, returns the rows.
 */
export async function fetchStock(fam, cfg = {}, problems = []) {
  const cache = await readCache();
  const stats = await fill(cache, problems, {
    refreshDays: cfg.refreshDays || 21,
    limit: cfg.maxPagesPerRun || 400,
    concurrency: cfg.concurrency || 4,
    delayMs: cfg.delayMs == null ? 250 : cfg.delayMs,
  });
  await saveCache(cache);
  const rows = stockRows(cache, fam.name, problems);
  console.log(
    `stock: ${rows.length} rows from ${Object.keys(cache.pages).length} cached pages ` +
      `(${stats.todo} read this run: ${stats.ok} with a file link, ${stats.skipped} page-only, ${stats.failed} failed)`
  );
  return rows;
}

/* -------------------------------------------------------------------- CLI */

if (process.argv[1] && process.argv[1].endsWith("stock.mjs")) {
  const args = process.argv.slice(2);
  const flag = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? def : args[i + 1];
  };
  const cache = await readCache();
  if (args.includes("--stats")) {
    const rows = stockRows(cache, "Stock firmware");
    const brands = new Set(rows.map((r) => r.r));
    console.log(`${rows.length} rows, ${brands.size} brands, ${Object.keys(cache.pages).length} cached pages`);
    const left = pending(cache).length;
    console.log(`${left} pages still to read`);
  } else if (args.includes("--fill")) {
    const seconds = Number(flag("seconds", 100));
    const started = Date.now();
    let total = { todo: 0, ok: 0, skipped: 0, failed: 0 };
    while (Date.now() - started < seconds * 1000) {
      const problems = [];
      const left = pending(cache).length;
      if (!left) break;
      const res = await fill(cache, problems, {
        limit: 200,
        refreshDays: 3650,
        concurrency: Number(flag("concurrency", 6)),
        delayMs: Number(flag("delay", 150)),
      });
      if (args.includes("--refresh") && !cache.catalog_at) await refreshCatalog(cache, problems, { force: true });
      await saveCache(cache);
      for (const k of Object.keys(total)) total[k] += res[k];
      console.log(
        `${((Date.now() - started) / 1000).toFixed(0)}s: +${res.todo} read (${res.ok} ok, ${res.skipped} skipped, ${res.failed} failed), ` +
          `${pending(cache).length} left`
      );
      if (problems.length) for (const p of problems.slice(0, 3)) console.log(`  - ${p}`);
      if (!res.todo) break;
    }
    const rows = stockRows(cache, "Stock firmware");
    console.log(`done: ${rows.length} rows cached, ${new Set(rows.map((r) => r.r)).size} brands, ${pending(cache).length} pages left`);
  } else {
    console.log("usage: node build/stock.mjs --fill [--seconds N] | --stats");
  }
}

