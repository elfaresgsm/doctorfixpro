#!/usr/bin/env node
/**
 * Doctor Fix Pro - index builder
 * ---------------------------------------------------------------------------
 * Regenerates the data block inside index.html from the real sources and
 * leaves the rest of the page (design, EN/AR/RU, panel, guide, meta tags,
 * disclaimer, analytics slot) exactly as it is.
 *
 * Sources
 *   LineageOS      https://download.lineageos.org/api  (device list + builds)
 *   Magisk         GitHub releases API (topjohnwu/Magisk)
 *   MindTheGapps   GitHub releases API (MindTheGapps org)
 *   crDroid        crDroidOTA branch files on GitHub (raw)
 *   Evolution X    Evolution-X/OTA cnb branch builds (raw)
 *   DerpFest       DerpFest-AOSP/Updater-Stuff (raw)
 *   PixelOS        PixelOS-AOSP/official_devices updater + device info (raw)
 *   Matrixx        Matrixx-Devices/android_vendor_MatrixxOTA (raw)
 *   AxionOS        AxionAOSP/official_devices OTA VANILLA + GMS (raw)
 *   RisingOS Revived  RisingOS-Revived/official_devices CORE/GAPPS/MICROG (raw)
 *   NikGApps       SourceForge RSS per Android version
 *   LiteGApps      GitHub releases API (litegapps/litegapps)
 *   Android Dumps  https://dumps.tadiphone.dev/dumps  (community firmware dumps)
 *   Infinity X, Xiaomi firmware
 *                  data/families.json  (hand edited)
 *   Device names   https://storage.googleapis.com/play_public/supported_devices.csv
 *                  (codename -> marketing name for rows that publish none)
 *
 * Output
 *   data/build-data.b64    the rows, the panel history and the family list as
 *                          JSON, gzipped and base64 encoded, so the file cannot
 *                          be read or copied as plain data
 *   index.html             the page itself; it decodes that payload on load
 *   device/<codename>.html one static page per device (build/device-pages.mjs)
 *   new.html, new/<date>.html  today's builds and one page per archived day
 *                          (build/new-pages.mjs)
 *   data/daily-post.txt    a plain text post about today's builds, to paste
 *   sitemap.xml, robots.txt  for the crawlers
 *
 * Usage
 *   node build/build.mjs            # fetch, rebuild the data file and index.html
 *   node build/build.mjs --check    # fetch and validate, but do not write
 *   node build/build.mjs --offline  # no network; rebuild from the rows already in index.html
 *
 * Node 20+, no dependencies. Any failed or implausible fetch exits non-zero
 * BEFORE index.html is written, so a bad run can never publish an empty page.
 */

import { readFile, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FOOTER_LINKS_HTML,
  INDEX_BLOCK_END,
  INDEX_BLOCK_START,
  SITE_URL,
  renderIndexCrawlBlock,
  deviceCount,
  PACKAGE_FAMILIES,
  writeDevicePages,
} from "./device-pages.mjs";
import { fetchStock } from "./stock.mjs";
import { stockBrands, stockSitemapEntries, writeStockPages } from "./stock-pages.mjs";
import { STILL_DAYS, romSitemapEntries, writeRomPages } from "./rom-pages.mjs";
import { firmwareSitemapEntries, writeFirmwarePages } from "./firmware-pages.mjs";
import { toolsSitemapEntries, writeToolsPages } from "./tools-pages.mjs";
import { supportSitemapEntries, writeSupportPages } from "./support-pages.mjs";
import { errorsSitemapEntries, writeErrorsPage } from "./errors-page.mjs";
import { lookupSitemapEntries, writeLookupPages } from "./lookup-pages.mjs";
import { android16SitemapEntries, writeAndroid16Pages } from "./android16-pages.mjs";
import { guidesSitemapEntries, writeGuidesPages } from "./guides-pages.mjs";
import { brandSitemapEntries, writeBrandPages } from "./brand-pages.mjs";
import { stampTree } from "./schema.mjs";
import { newSitemapEntries, writeNewPages } from "./new-pages.mjs";
import { hubSitemapEntries, writeHubPage } from "./hub-page.mjs";
import { writeReadme } from "./readme.mjs";
import { writeLocalePages, localeSitemapEntries } from "./locales.mjs";
import { readArticles } from "./articles.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STOCK_FAMILY = "Stock firmware";
const INDEX_PATH = join(ROOT, "index.html");

/* The stat strip is drawn by JavaScript from the payload, so before that fetch
   lands the first screen reads "0 items, 0 devices". The build already knows the
   numbers, so it writes them into the page and the script only refreshes what is
   already on screen. Same rows, same grouping the prose underneath uses. */
const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function rangeLabelEn(lo, hi) {
  if (!lo || !hi) return "\u2014";
  if (lo === hi) return lo;
  const a = lo.split("-"), b = hi.split("-");
  if (a[0] === b[0] && a[1] === b[1]) {
    return `${Number(a[2])}\u2013${Number(b[2])} ${MONTH_EN[Number(b[1]) - 1]} ${b[0]}`;
  }
  const fmt = (d) => {
    const [y, m, dd] = d.split("-");
    return `${Number(dd)} ${MONTH_EN[Number(m) - 1]} ${y}`;
  };
  return `${fmt(lo)} \u2013 ${fmt(hi)}`;
}
function stampIndexCounts(html, rows) {
  const num = (n) => Number(n).toLocaleString("en-US");
  const families = new Set(
    rows
      .map((r) => String(r.f))
      .filter((f) => f && f !== "Stock firmware" && !PACKAGE_FAMILIES.has(f))
  );
  const dates = Array.from(new Set(rows.map((r) => r.b).filter(Boolean))).sort();
  let out = html;
  const set = (id, value) => {
    const re = new RegExp(`(<(?:div|span)[^>]*id="${id}"[^>]*>)[\\s\\S]*?(</(?:div|span)>)`);
    if (!re.test(out)) throw new Error(`index.html is missing #${id}`);
    out = out.replace(re, (m0, a, b) => `${a}${value}${b}`);
  };
  set("statItems", num(rows.length));
  set("statFams", num(families.size));
  set("statDevs", num(deviceCount(rows)));
  set("statRange", rangeLabelEn(dates[0], dates[dates.length - 1]));
  set("headCount", num(rows.length));
  return out;
}

/* Hosts this site used before. Every absolute URL on the hand-maintained index
   page that still names one of them is rewritten to SITE_URL below, so moving
   to a new host reaches the whole page and its Arabic and Russian twins, not
   just the blocks this build replaces. Add the old host here when it changes. */
const LEGACY_BASE_URLS = ["https://elfaresgsm.github.io/doctorfixpro"];
const retargetBase = (page) =>
  LEGACY_BASE_URLS.filter((b) => b !== SITE_URL).reduce((out, b) => out.split(b).join(SITE_URL), page);

const PAYLOAD_PATH = join(ROOT, "data", "build-data.b64");
// Read only: the plain JSON a repository from before the payload still has.
const LEGACY_DATA_PATH = join(ROOT, "data", "build-data.json");
const SOURCES_PATH = join(ROOT, "data", "families.json");
// Generated, then committed: codename -> marketing name for the codenames in
// this index, so an offline run names the same devices.
const DEVICE_NAMES_PATH = join(ROOT, "data", "device-names.json");

// The hand-maintained social row (and the blog link) lives in
// build/device-pages.mjs, so index.html and the device pages share one copy.

const BLOCK_START = "/* ==== BUILD DATA START";
const BLOCK_END = "/* ==== BUILD DATA END ==== */";
// index.html carries this stub; the rows themselves live in data/build-data.b64
const DATA_STUB = [
  BLOCK_START + ": the rows live in data/build-data.b64 (gzipped JSON in base64), decoded on load - do not edit by hand ==== */",
  "var DATA = [], HISTORY = {}, SECTIONS = [];",
  'var DATA_URL = "data/build-data.b64";',
  BLOCK_END,
].join("\n");

const ARGS = new Set(process.argv.slice(2));
const CHECK_ONLY = ARGS.has("--check");
const OFFLINE = ARGS.has("--offline");
// --only=<family id>: fetch just that family and keep the rows the page already
// has for every other one. Used to land a single source without waiting on the
// whole build; the daily run still does the full pass.
const ONLY = (() => {
  const hit = process.argv.slice(2).find((a) => a.startsWith("--only="));
  return hit ? hit.slice("--only=".length) : "";
})();
const TOKEN = process.env.GITHUB_TOKEN || "";

/* ---------------------------------------------------------------- helpers */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * HTTP GET with retries. Returns null on 404, throws on anything else.
 * `bytes` returns the body as a Buffer, for a source that is not UTF-8.
 */
/* The guides are written by the panel straight into the public repository, so
   the build never sees them in the source tree. It reads the list the panel
   publishes and puts them in the sitemap, so a guide is never a page a crawler
   cannot reach. A missing or broken list costs the sitemap its guide rows and
   nothing else. */
async function readPostIndex() {
  try {
    const list = await get("https://raw.githubusercontent.com/elfaresgsm/doctorfixpro/main/posts/index.json");
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const entries = [];
    for (const post of list) {
      const link = String((post && post.link) || "");
      if (!/^posts\/[a-z0-9-]+\.html$/.test(link) || seen.has(link)) continue;
      seen.add(link);
      const lastmod = /^\d{4}-\d{2}-\d{2}$/.test(String(post.date || "")) ? post.date : "";
      entries.push({ loc: `${SITE_URL}/${link}`, lastmod, changefreq: "monthly", priority: "0.6" });
    }
    if (entries.length) {
      const newest = entries.map((e) => e.lastmod).filter(Boolean).sort().pop() || "";
      entries.push({ loc: `${SITE_URL}/posts.html`, lastmod: newest, changefreq: "weekly", priority: "0.7" });
    }
    return entries;
  } catch (err) {
    return [];
  }
}

async function get(url, { json = true, bytes = false, tries = 3, timeout = 30000, headers: extra = null } = {}) {
  const headers = {
    "user-agent": "doctorfixpro-build (+https://github.com/elfaresgsm/doctorfixpro)",
    accept: json ? "application/json" : "text/plain",
    ...(extra || {}),
  };
  if (TOKEN && url.startsWith("https://api.github.com/")) {
    headers.authorization = `Bearer ${TOKEN}`;
    headers["x-github-api-version"] = "2022-11-28";
  }
  let lastErr = new Error(`GET ${url} failed`);
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      if (bytes) return Buffer.from(await res.arrayBuffer());
      return json ? await res.json() : await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < tries) await sleep(400 * attempt);
    }
  }
  throw lastErr;
}

/** Run `worker` over `items` with a fixed concurrency, keeping result order. */
async function mapLimit(items, limit, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

const ymd = (iso) => String(iso || "").slice(0, 10);
const sha = (digest) => String(digest || "").replace(/^sha256:/, "") || undefined;

function pickFile(build, re) {
  const files = (build && build.files) || [];
  for (const f of files) if (re.test(f.filename || "")) return f;
  return null;
}

function versionFromName(filename) {
  const m = /^lineage-([0-9.]+)-/.exec(filename || "");
  return m ? m[1] : "";
}

/** One row, keys in the order the page already uses. */
/** Does the source already list this model? Matched on the codename, or on the
 * device name, because a source row carries the vendor's model code (CPH2573)
 * where a hand-added row carries the codename the ROM families use (waffle). */
function stockSourceHas(rows, made, pageCodes) {
  const code = String(made.c || "").toLowerCase();
  const name = String(made.d || "").toLowerCase().replace(/\s+/g, " ").trim();
  return rows.some((r) => {
    if (r.f !== made.f) return false;
    const rc = String(r.c || "").toLowerCase();
    if (rc === code) return true;
    // The same model under the vendor's model code (CPH2691) is the same row a
    // reader would see twice on the brand page, but only if that row already
    // reaches a device page of its own; otherwise the hand-added row is the
    // only thing putting the model on its device page, so it stays.
    return Boolean(name) && rc !== code && pageCodes.has(rc) &&
      String(r.d || "").toLowerCase().replace(/\s+/g, " ").trim() === name;
  });
}

function makeRow(o) {
  const row = { d: o.d, c: o.c, f: o.f, r: o.r, v: o.v, b: o.b };
  if (o.u) row.u = o.u;
  if (o.s) row.s = o.s;
  if (o.z) row.z = o.z;
  if (o.h) row.h = o.h;
  if (o.ri) row.ri = o.ri;
  if (o.rz) row.rz = o.rz;
  // "page": the vendor publishes the record, not a file, so the device page
  // labels the link as a page instead of calling it a download.
  if (o.k) row.k = o.k;
  return row;
}

/* ------------------------------------------------------- previous output */

/**
 * Read the data block that is already in index.html. It is the cache that
 * keeps a device row alive when one API call fails, and it supplies the
 * Telegram source links and device names that the API does not carry.
 */
async function readPrevious(html) {
  // The payload written by the last run is the cache: it keeps a row alive when
  // one API call fails, and supplies the names and source links the APIs do not
  // carry. A repository from before the payload still has the plain JSON, so
  // that is read too.
  let raw = "";
  for (const path of [PAYLOAD_PATH, LEGACY_DATA_PATH]) {
    try {
      const file = await readFile(path, "utf8");
      const text = path === PAYLOAD_PATH ? gunzipSync(Buffer.from(file, "base64")).toString("utf8") : file;
      const data = JSON.parse(text);
      if (Array.isArray(data.rows) && data.rows.length) {
        const byCode = new Map();
        for (const row of data.rows) {
          if (row && row.f === "LineageOS" && row.c) byCode.set(String(row.c).toLowerCase(), row);
        }
        // raw is the file as it sits in the repository: the write is skipped when
        // the new payload is byte for byte the same.
        // The history rows were stored without the family they belong to; fill
        // it from the row of the same codename, so the archive section on a
        // device page can name it instead of showing an empty cell.
        const famOf = new Map();
        for (const row of data.rows) if (row && row.c) famOf.set(String(row.c).toLowerCase(), row.f);
        const history = {};
        for (const [code, list] of Object.entries(data.history || {})) {
          history[code] = (Array.isArray(list) ? list : []).map((h) => ({
            ...h,
            f: h.f || famOf.get(String(code).toLowerCase()) || "",
          }));
        }
        return { rows: data.rows, history, byCode, raw: path === PAYLOAD_PATH ? file : "" };
      }
    } catch (err) {
      // A file that is there but cannot be read is a real problem: say so
      // instead of quietly starting from nothing.
      if (err && err.code !== "ENOENT") console.warn(`previous rows from ${path}: ${err.message}`);
      raw = "";
    }
  }

  // First run after the split: fall back to the block an older page carried inline.
  const a = html.indexOf(BLOCK_START);
  const b = html.indexOf(BLOCK_END);
  if (a < 0 || b < 0) throw new Error(`index.html is missing the build data markers`);
  const block = html.slice(a, b + BLOCK_END.length);

  const parse = (re, open, close, fallback) => {
    const m = re.exec(block);
    if (!m) return fallback;
    try {
      // every row is written with a trailing comma, JSON does not allow the last one
      return JSON.parse(open + m[1].replace(/,\s*$/, "") + close);
    } catch {
      return fallback;
    }
  };

  const rows = parse(/const DATA = \[\n([\s\S]*?)\n\];/, "[", "]", []);
  const history = parse(/const HISTORY = \{\n([\s\S]*?)\n\};/, "{", "}", {});

  const byCode = new Map();
  for (const row of rows) {
    if (row && row.f === "LineageOS" && row.c) byCode.set(String(row.c).toLowerCase(), row);
  }
  return { rows, history, byCode, raw: "" };
}

/* --------------------------------------------------------------- sources */

async function fetchLineageos(cfg, prev, problems) {
  const list = await get(cfg.api);
  if (!list || typeof list !== "object" || Array.isArray(list)) {
    throw new Error("LineageOS device list did not come back as an object of versions");
  }
  const codes = [...new Set(Object.values(list).flat().filter((c) => typeof c === "string" && c))].sort();
  if (codes.length < cfg.minDevices) {
    throw new Error(`LineageOS device list is suspiciously short: ${codes.length} devices`);
  }
  console.log(`  LineageOS: ${codes.length} devices listed, fetching builds (concurrency ${cfg.concurrency})`);

  const api = "https://download.lineageos.org/api/v2/devices/";
  let done = 0;

  const results = await mapLimit(codes, cfg.concurrency, async (code) => {
    const before = prev.byCode.get(code.toLowerCase()) || null;
    let builds = null;
    try {
      builds = await get(`${api}${encodeURIComponent(code)}/builds`);
    } catch (err) {
      problems.push(`builds ${code}: ${err.message}`);
    }

    if (!Array.isArray(builds) || !builds.length) {
      if (before) {
        problems.push(`builds ${code}: kept the previous row`);
        return { row: before, history: prev.history[before.c] || prev.history[code] || null };
      }
      problems.push(`builds ${code}: no builds and no previous row`);
      return null;
    }

    const sorted = builds
      .filter((b) => b && b.date)
      .sort((x, y) => String(y.date).localeCompare(String(x.date)));
    const latest = sorted[0];
    const zip = pickFile(latest, /\.zip$/);
    if (!zip || !zip.url) {
      problems.push(`builds ${code}: latest build has no zip`);
      return before ? { row: before, history: null } : null;
    }

    let name = before ? before.d : null;
    if (!name) {
      try {
        const meta = await get(`${api}${encodeURIComponent(code)}`);
        if (meta && meta.name) name = [meta.oem, meta.name].filter(Boolean).join(" ");
      } catch (err) {
        problems.push(`device ${code}: ${err.message}`);
      }
    }

    const recovery = pickFile(latest, /^recovery\.img$/);
    const row = makeRow({
      d: name || code,
      c: code,
      f: "LineageOS",
      r: "LineageOS",
      v: latest.version || versionFromName(zip.filename),
      b: ymd(latest.date),
      u: zip.url,
      s: before ? before.s : undefined,
      z: zip.size,
      h: zip.sha256,
      ri: recovery ? recovery.url : undefined,
      rz: recovery ? recovery.size : undefined,
    });

    const history = sorted
      .slice(0, cfg.historyPerDevice)
      .map((build) => {
        const z = pickFile(build, /\.zip$/);
        if (!z || !z.url) return null;
        const r = pickFile(build, /^recovery\.img$/);
        const entry = {
          b: ymd(build.date),
          v: build.version || versionFromName(z.filename),
          u: z.url,
        };
        if (z.size) entry.z = z.size;
        if (z.sha256) entry.h = z.sha256;
        if (r) {
          entry.ri = r.url;
          if (r.size) entry.rz = r.size;
        }
        return entry;
      })
      .filter(Boolean);

    if (++done % 50 === 0) console.log(`    ${done}/${codes.length} devices`);
    return { row, history };
  });

  const rows = [];
  const history = {};
  for (const res of results) {
    if (!res) continue;
    rows.push(res.row);
    if (res.history && res.history.length) history[res.row.c] = res.history.map((h) => ({ ...h, f: res.row.f }));
  }
  console.log(`  LineageOS: ${rows.length} rows, ${Object.keys(history).length} with build history`);
  return { rows, history };
}

async function fetchMagisk(cfg, problems) {
  let releases;
  try {
    releases = await get(`https://api.github.com/repos/${cfg.repo}/releases?per_page=10`);
  } catch (err) {
    problems.push(`magisk: ${err.message}`);
    return [];
  }
  if (!Array.isArray(releases) || !releases.length) {
    problems.push("magisk: no releases returned");
    return [];
  }
  const rel = releases.find((r) => !r.draft && !r.prerelease) || releases.find((r) => !r.draft);
  if (!rel) {
    problems.push("magisk: every release is a draft");
    return [];
  }
  const re = new RegExp(cfg.assetPattern);
  const asset = (rel.assets || []).find((a) => re.test(a.name));
  if (!asset) {
    problems.push(`magisk: ${rel.tag_name} has no matching apk asset`);
    return [];
  }
  console.log(`  Magisk: ${rel.tag_name} (${asset.name})`);
  return [
    makeRow({
      d: `Magisk ${rel.tag_name}`,
      c: "magisk",
      f: "Magisk",
      r: "Magisk",
      v: String(rel.tag_name).replace(/^v/, ""),
      b: ymd(rel.published_at),
      u: asset.browser_download_url,
      z: asset.size,
      h: sha(asset.digest),
    }),
  ];
}

async function fetchMindTheGapps(cfg, problems) {
  const rows = await mapLimit(cfg.repos, 3, async (repo) => {
    let rel;
    try {
      rel = await get(`https://api.github.com/repos/${cfg.org}/${repo}/releases/latest`);
    } catch (err) {
      problems.push(`gapps ${repo}: ${err.message}`);
      return null;
    }
    if (!rel) {
      problems.push(`gapps ${repo}: no published release`);
      return null;
    }
    const zip = (rel.assets || []).find((a) => /\.zip$/i.test(a.name));
    if (!zip) {
      problems.push(`gapps ${repo}: release ${rel.tag_name} has no zip`);
      return null;
    }
    const [version, arch] = String(repo).split("-");
    return makeRow({
      d: `MindTheGapps ${version} (${arch})`,
      c: `mtg-${repo}`,
      f: "GApps",
      r: "MindTheGapps",
      v: repo,
      b: ymd(rel.published_at),
      u: zip.browser_download_url,
      z: zip.size,
      h: sha(zip.digest),
    });
  });
  const kept = rows.filter(Boolean);
  console.log(`  GApps: ${kept.length}/${cfg.repos.length} MindTheGapps builds`);
  return kept;
}

/* ------------------------------------------------------- github json feeds */

// One api.github.com tree call per repo branch, reused by every family that
// reads the same repo. raw.githubusercontent.com is not rate limited.
const TREE_CACHE = new Map();

async function treePaths(owner, repo, branch, problems) {
  const key = `${owner}/${repo}@${branch}`;
  if (TREE_CACHE.has(key)) return TREE_CACHE.get(key);
  let data = null;
  try {
    data = await get(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  } catch (err) {
    problems.push(`tree ${key}: ${err.message}`);
  }
  const paths = ((data && data.tree) || []).filter((e) => e.type === "blob").map((e) => e.path);
  TREE_CACHE.set(key, paths);
  return paths;
}

/** Unix seconds from a feed field that may be a number or a date string. */
function feedTime(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 1e9) return Math.round(n);
  const p = Date.parse(String(value));
  return Number.isFinite(p) ? Math.round(p / 1000) : NaN;
}

const isoDay = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);

/** "Xiaomi" + "Redmi Note 13" -> "Xiaomi Redmi Note 13", no repeated words. */
function joinedName(entry, fields) {
  if (!fields || !entry) return "";
  const parts = fields.map((f) => String(entry[f] || "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    // "OnePlus" + "OnePlus 13R" -> "OnePlus 13R", not "OnePlus OnePlus 13R"
    const covered = out.findIndex((p) => lower.includes(p.toLowerCase()));
    if (covered >= 0) {
      out.splice(covered, 1, part);
      continue;
    }
    if (out.some((p) => p.toLowerCase().includes(lower))) continue;
    out.push(part);
  }
  return out.join(" ");
}

/**
 * Every family that publishes one JSON file per codename. The feed config in
 * families.json says where the files are and which fields hold what, so a new
 * family of this shape needs no code, only a config block.
 */
async function fetchGithubFeed(fam, cfg, problems) {
  const variants = cfg.variants && cfg.variants.length
    ? cfg.variants
    : (cfg.branches || [cfg.branch]).map((b) => ({ branch: b, dir: cfg.dir || "" }));
  // One number sets how far back the family goes (families.json, dumps.maxAgeDays).
  // A dump is often the only build that exists for a phone, so this is coverage, not freshness.
  const maxAge = (cfg.maxAgeDays || 1095) * 86400;
  const nowSec = Math.floor(Date.now() / 1000);
  const tsField = cfg.tsField || "timestamp";
  const best = new Map();
  let read = 0;

  for (const variant of variants) {
    const dir = variant.dir || "";
    const paths = (await treePaths(cfg.owner, cfg.repo, variant.branch, problems))
      .filter((p) => p.startsWith(dir) && p.endsWith(".json") && !p.slice(dir.length).includes("/"));
    if (!paths.length) {
      problems.push(`${fam.id}: no device files in ${variant.branch}/${dir}`);
      continue;
    }

    await mapLimit(paths, cfg.concurrency || 10, async (p) => {
      const code = p.slice(dir.length).replace(/\.json$/, "");
      const url = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${variant.branch}/${p}`;
      let data = null;
      try {
        data = await get(url);
      } catch (err) {
        problems.push(`${fam.id}/${code}: ${err.message}`);
        return;
      }
      const list = data && Array.isArray(data.response) ? data.response : Array.isArray(data) ? data : [];
      for (const entry of list) {
        if (!entry || typeof entry !== "object") continue;
        const when = feedTime(entry[tsField]);
        if (!Number.isFinite(when) || when < 1420070400 || nowSec - when > maxAge) continue;
        const link = String(entry[cfg.urlField || "download"] || entry.url || "");
        if (!/^https:\/\//.test(link)) continue;
        const cur = best.get(code);
        if (cur && cur.when >= when) continue;
        let hash = String(entry[cfg.hashField || "sha256"] || "").toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(hash)) hash = ""; // md5-only sources keep h empty
        best.set(code, { when, link, hash, entry });
      }
      if (++read % 150 === 0) console.log(`    ${fam.id}: ${read} device files read`);
    });
  }

  const codes = [...best.keys()].sort();
  const rows = await mapLimit(codes, cfg.concurrency || 10, async (code) => {
    const hit = best.get(code);
    const nameParts = cfg.nameFields ? cfg.nameFields.map((f) => String(hit.entry[f] || "").trim()).filter(Boolean) : [];
    let name = joinedName(hit.entry, cfg.nameFields);
    // "oem" alone ("samsung") is not a device name; treat it as missing.
    if (cfg.nameFields && cfg.nameFields.length > 1 && nameParts.length < 2) name = "";
    if (!name && cfg.deviceInfo) {
      const info = cfg.deviceInfo;
      try {
        const meta = await get(`https://raw.githubusercontent.com/${info.owner || cfg.owner}/${info.repo || cfg.repo}/${info.branch}/${info.dir || ""}${code}.json`);
        name = joinedName(meta, info.nameFields);
      } catch (err) {
        problems.push(`${fam.id}/${code} info: ${err.message}`);
      }
    }
    let version = cfg.versionPattern
      ? ((new RegExp(cfg.versionPattern).exec(String(hit.entry.filename || "")) || [])[1] || "")
      : String(hit.entry[cfg.versionField || "version"] || "");
    version = version.trim();
    if (!version) {
      problems.push(`${fam.id}/${code}: no version in the feed`);
      return null;
    }
    const row = makeRow({
      d: name || code,
      c: code,
      f: fam.name,
      r: fam.rom,
      v: version,
      b: isoDay(hit.when),
      u: hit.link,
      z: Number(hit.entry[cfg.sizeField || "size"]) || undefined,
      h: hit.hash || undefined,
    });
    row._needName = !name;
    return row;
  });

  const kept = rows.filter(Boolean);
  const named = kept.filter((r) => !r._needName).length;
  console.log(`  ${fam.name}: ${kept.length} devices from ${variants.length} feed(s), ${named} with a name in the feed`);
  return kept;
}

/* ----------------------------------------------------------------- gapps */

function rssItems(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
}
const rssTag = (item, tag) => ((new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(item) || [])[1] || "").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();

async function fetchNikGapps(cfg, problems) {
  const rows = [];
  for (const version of cfg.versions || []) {
    let xml = null;
    try {
      xml = await get(`https://sourceforge.net/projects/nikgapps/rss?path=/Releases/Android-${version}`, { json: false });
    } catch (err) {
      problems.push(`nikgapps ${version}: ${err.message}`);
      continue;
    }
    const re = new RegExp(`^NikGapps-${cfg.package || "core"}-${cfg.arch || "arm64"}-${version}-(\\d{8})-signed\\.zip$`);
    let pick = null;
    for (const item of rssItems(xml)) {
      const file = rssTag(item, "title").split("/").pop();
      const m = re.exec(file);
      if (!m) continue;
      const when = Date.parse(rssTag(item, "pubDate"));
      if (!Number.isFinite(when)) continue;
      if (!pick || when > pick.when) {
        pick = {
          when,
          file,
          stamp: m[1],
          link: rssTag(item, "link"),
          size: Number((/filesize="(\d+)"/.exec(item) || [])[1]) || undefined,
        };
      }
    }
    if (!pick || !/^https:\/\//.test(pick.link)) {
      problems.push(`nikgapps ${version}: no signed ${cfg.package || "core"} package in the feed`);
      continue;
    }
    rows.push(
      makeRow({
        d: `NikGApps ${cfg.package || "core"} A${version} (${cfg.arch || "arm64"})`,
        c: `nikgapps-a${version}-${cfg.package || "core"}-${cfg.arch || "arm64"}`,
        f: "GApps",
        r: "NikGApps",
        v: pick.stamp,
        b: isoDay(Math.floor(pick.when / 1000)),
        u: pick.link,
        z: pick.size,
      })
    );
  }
  console.log(`  GApps: ${rows.length} NikGApps packages`);
  return rows;
}

async function fetchLiteGapps(cfg, problems) {
  let rel = null;
  try {
    rel = await get(`https://api.github.com/repos/${cfg.repo}/releases/latest`);
  } catch (err) {
    problems.push(`litegapps: ${err.message}`);
    return [];
  }
  if (!rel) {
    problems.push("litegapps: no published release");
    return [];
  }
  const best = new Map();
  for (const asset of rel.assets || []) {
    const m = /^LiteGapps-(arm|arm64)-(\d+(?:\.\d+)?)-(\d{8})-official\.zip$/.exec(asset.name || "");
    if (!m) continue;
    const key = `${m[1]}|${m[2]}`;
    const when = Date.parse(asset.updated_at || rel.published_at || "");
    if (!Number.isFinite(when)) continue;
    const cur = best.get(key);
    if (cur && cur.when >= when) continue;
    best.set(key, { when, arch: m[1], version: m[2], stamp: m[3], asset });
  }
  const rows = [...best.values()].map((hit) => {
    const digest = String((hit.asset.digest || "").replace(/^sha256:/, "")).toLowerCase();
    return makeRow({
      d: `LiteGApps A${hit.version} (${hit.arch})`,
      c: `litegapps-a${hit.version}-${hit.arch}`,
      f: "GApps",
      r: "LiteGApps",
      v: hit.stamp,
      b: isoDay(Math.floor(hit.when / 1000)),
      u: hit.asset.browser_download_url,
      z: hit.asset.size || undefined,
      h: /^[a-f0-9]{64}$/.test(digest) ? digest : undefined,
    });
  });
  console.log(`  GApps: ${rows.length} LiteGApps packages`);
  return rows;
}

/** Give feed rows without a device name the name another family knows. */
function fillNames(rows) {
  const index = new Map();
  for (const row of rows) if (row.d && row.d !== row.c) index.set(String(row.c).toLowerCase(), row.d);
  let filled = 0;
  for (const row of rows) {
    if (row._needName) {
      const known = index.get(String(row.c).toLowerCase());
      if (known) {
        row.d = known;
        filled++;
      }
    }
    delete row._needName;
  }
  return filled;
}

/* ---------------------------------------------------------- device names */

/**
 * Android Dumps, the recovery mirror and the Motorola mirror publish a codename
 * and no marketing name, so their pages read "gts9 builds". Google's Play
 * supported-devices list is the only public list that maps a codename to the
 * name the phone was sold under at this scale, so a codename-only row takes its
 * name from there.
 *
 * The list is one CSV, UTF-16LE, four columns: retail brand, marketing name,
 * device codename, model. Only the codename and the marketing name are read.
 * One codename can be sold under several names (regions, rebrands), so the name
 * the list gives most often wins, and a codename carrying more than
 * `maxVariants` different names is left alone: there is no single answer there
 * and picking one would label the page with the wrong phone.
 *
 * The answer is cached in data/device-names.json, so an offline run names the
 * same devices and a fetch that fails cannot take the names away.
 */
const NAME_JUNK = /^(android tv|google tv|smart tv|tablet|unknown|n\/?a|phone|device|none|-)$/i;
const BRAND_ALIASES = { lge: "LG" };
// A name that starts with the brand's own sub-brand needs no brand in front:
// "REDMI Note 15 5G", not "Xiaomi REDMI Note 15 5G".
const SUB_BRANDS = {
  xiaomi: ["redmi", "poco", "mi"],
  oppo: ["realme", "oneplus"],
  vivo: ["iqoo"],
  motorola: ["moto"],
  huawei: ["honor"],
  tct: ["alcatel"],
  bbk: ["vivo", "oppo", "oneplus", "realme", "iqoo"],
};

/** "TCT (Alcatel)" -> "Alcatel": the consumer brand is the one in brackets. */
function brandWord(brand) {
  const raw = String(brand || "").replace(/\s+/g, " ").trim();
  const bracketed = /\(([^)]+)\)\s*$/.exec(raw);
  let word = (bracketed ? bracketed[1] : raw).trim();
  const alias = BRAND_ALIASES[word.toLowerCase()];
  if (alias) word = alias;
  if (!word || /^unknown$/i.test(word)) return "";
  return /^[A-Za-z][A-Za-z0-9&.+-]{0,15}$/.test(word) ? word : "";
}

/**
 * The label a list row would give its codename: the marketing name, with the
 * brand in front when the name does not already carry it ("A79 5G" ->
 * "Oppo A79 5G"), or "" when the name says nothing ("Android TV", "Tablet",
 * a semicolon list of three different watches).
 */
function deviceNameLabel(brand, name) {
  const clean = String(name || "").replace(/\s+/g, " ").trim();
  // A name that lists several models is not this device's name.
  if (!clean || NAME_JUNK.test(clean) || /[;,]/.test(clean)) return "";
  const word = brandWord(brand);
  if (!word) return clean;
  const has = new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`, "i");
  if (has.test(clean)) return clean;
  const first = clean.split(" ")[0].toLowerCase();
  if ((SUB_BRANDS[word.toLowerCase()] || []).includes(first)) return clean;
  return `${word} ${clean}`;
}

/** One CSV line, honouring quotes: a marketing name can carry a comma. */
function csvFields(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** The list is UTF-16LE with a BOM; anything else is read as UTF-8. */
function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

/** codename -> marketing name, for the codenames in `codes` only. */
function resolveDeviceNames(csv, codes, cfg) {
  const maxVariants = cfg.maxVariants || 6;
  const counts = new Map();
  const lines = String(csv).split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const fields = csvFields(line);
    const code = String(fields[2] || "").trim().toLowerCase();
    if (!code || !codes.has(code)) continue;
    const label = deviceNameLabel(fields[0], fields[1]);
    if (!label) continue;
    if (!counts.has(code)) counts.set(code, new Map());
    const seen = counts.get(code);
    seen.set(label, (seen.get(label) || 0) + 1);
  }

  const names = {};
  for (const [code, seen] of counts) {
    if (seen.size > maxVariants) continue; // no single answer for this codename
    let best = "";
    let bestN = -1;
    for (const [label, n] of seen) {
      const better =
        n > bestN ||
        (n === bestN && (label.length < best.length || (label.length === best.length && label < best)));
      if (better) {
        best = label;
        bestN = n;
      }
    }
    // "bolt" -> "Bolt" says nothing the codename did not already say.
    if (!best || best.toLowerCase() === code) continue;
    if (best.replace(/[^a-z0-9]/gi, "").length < 3 || /^[0-9]+$/.test(best)) continue;
    names[code] = best;
  }
  return names;
}

/** The map the last run committed, so an offline run still has names. */
async function readDeviceNames() {
  try {
    const raw = await readFile(DEVICE_NAMES_PATH, "utf8");
    const data = JSON.parse(raw);
    if (data && data.names && typeof data.names === "object") {
      return { names: data.names, updated: String(data.updated || ""), raw };
    }
    console.warn("data/device-names.json has no names object, ignoring it");
  } catch (err) {
    if (err && err.code !== "ENOENT") console.warn(`data/device-names.json: ${err.message}`);
  }
  return { names: {}, updated: "", raw: "" };
}

/** The cache file as it is written: sorted, so a run that changes nothing is quiet. */
function renderDeviceNames(names, updated, url) {
  const sorted = {};
  for (const code of Object.keys(names).sort()) sorted[code] = names[code];
  return `${JSON.stringify(
    {
      source: url,
      note: "Codename to marketing name, for the codenames in this index. Google publishes the Play supported-devices list without a stated licence; only the codename and the marketing name are taken from it. Written by build/build.mjs, do not edit by hand.",
      updated,
      count: Object.keys(sorted).length,
      names: sorted,
    },
    null,
    1
  )}\n`;
}

/**
 * Read the name map for this run: fresh from the list when the network is
 * there, from the committed cache otherwise. `cache` is the file to write when
 * the names changed, and "" when there is nothing to write.
 */
async function loadDeviceNames(rows, cfg, problems) {
  const cache = await readDeviceNames();
  const url = cfg.url || "https://storage.googleapis.com/play_public/supported_devices.csv";
  if (OFFLINE) return { names: cache.names, cache: "" };

  const codes = new Set();
  for (const row of rows) {
    const code = String(row.c || "").trim().toLowerCase();
    if (code) codes.add(code);
  }

  let names = null;
  try {
    const buf = await get(url, { bytes: true, timeout: 60000 });
    if (!buf || !buf.length) throw new Error("the list came back empty");
    names = resolveDeviceNames(decodeText(buf), codes, cfg);
    const resolved = Object.keys(names).length;
    if (resolved < 100) throw new Error(`only ${resolved} codenames resolved, the list looks wrong`);
    console.log(`  device names: ${resolved} of ${codes.size} codenames named from the Play list`);
  } catch (err) {
    problems.push(`device names: ${err.message}; kept the ${Object.keys(cache.names).length} cached names`);
    return { names: cache.names, cache: "" };
  }

  const updated = cache.raw && JSON.stringify(names) === JSON.stringify(cache.names) ? cache.updated : new Date().toISOString().slice(0, 10);
  const text = renderDeviceNames(names, updated, url);
  return { names, cache: text === cache.raw ? "" : text };
}

/**
 * Give a codename-only row the marketing name. A row whose family already
 * publishes a name keeps it: this only fills what the sources left empty.
 */
function applyDeviceNames(rows, names) {
  let filled = 0;
  for (const row of rows) {
    const code = String(row.c || "").trim();
    if (!code) continue;
    const current = String(row.d || "").trim();
    if (current && current.toLowerCase() !== code.toLowerCase()) continue;
    const name = names[code.toLowerCase()];
    if (!name || name.toLowerCase() === code.toLowerCase()) continue;
    row.d = name;
    filled++;
  }
  return filled;
}

/* ---------------------------------------------------------- android dumps */

const DUMPS_CACHE_PATH = join(ROOT, "data", "dumps-cache.json");

/** Small stable hash of the index line that tells us a device changed. */
function shortHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

// The index lists one row per repo: name, "N builds - latest: <fingerprint>", idle.
const DUMPS_ROW_RE = /<td class='sublevel-repo'><a href='\/dumps\/([^\/']+)\/([^\/']+)\/'>([^<]*)<\/a><\/td><td><a href='[^']*'>([^<]*)<\/a><\/td><td>([\s\S]*?)<\/td>/g;
// A device page lists one branch per build: branch name, commit message, author, age.
const DUMPS_BRANCH_RE = /<td><a href='\/dumps\/[^']*\/tree\/\?h=([^']+)'>([^<]*)<\/a><\/td><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><td colspan='2'>([\s\S]*?)<\/td><\/tr>/g;

/** "addison_factory-userdebug 6.0.1 MPN24.90-F1.3 10 release-keys" -> "A6.0.1 MPN24.90-F1.3" */
function dumpsVersion(fingerprint) {
  const parts = String(fingerprint || "").split(/\s+/).filter(Boolean);
  if (parts.length >= 3 && /^\d+(\.\d+)*$/.test(parts[1])) return `A${parts[1]} ${parts[2]}`.slice(0, 28);
  return String(fingerprint || "").slice(0, 28);
}

/**
 * Android Dumps: a cgit instance with one git repo per device, one branch per
 * build fingerprint. Every page is plain HTML, so this reads it directly.
 *
 * The index page (50 repos a page) carries "N builds - latest: <fingerprint>"
 * for every repo. That line is the change signal: a device whose line is
 * unchanged since the last run keeps its cached row and its page is never
 * fetched again. A cold cache costs one page read per device; a warm one only
 * the index scan plus whatever actually changed.
 */
async function fetchDumps(fam, cfg, problems) {
  const base = String(cfg.base || "https://dumps.tadiphone.dev/dumps").replace(/\/+$/, "");
  // One number sets how far back the family goes (families.json, dumps.maxAgeDays).
  // A dump is often the only build that exists for a phone, so this is coverage, not freshness.
  const maxAge = (cfg.maxAgeDays || 1095) * 86400;
  const nowSec = Math.floor(Date.now() / 1000);
  const pageSize = cfg.pageSize || 50;
  const maxPages = cfg.maxPages || 200;

  let cache = {};
  try {
    cache = JSON.parse(await readFile(DUMPS_CACHE_PATH, "utf8")).devices || {};
  } catch {
    cache = {};
  }
  const cachedCount = Object.keys(cache).length;

  const repos = new Map();
  const batch = 8; // pages are independent; eight at a time keeps the scan under a minute
  for (let start = 0; start < maxPages; start += batch) {
    const offsets = [];
    for (let i = 0; i < batch && start + i < maxPages; i++) offsets.push((start + i) * pageSize);
    const pages = await Promise.all(
      offsets.map((ofs) =>
        get(`${base}?ofs=${ofs}`, { json: false, timeout: 25000 }).catch((err) => {
          problems.push(`dumps index ofs=${ofs}: ${err.message}`);
          return null;
        })
      )
    );
    let found = 0;
    for (const txt of pages) {
      if (!txt) continue;
      for (const m of String(txt).matchAll(DUMPS_ROW_RE)) {
        found++;
        const key = `${m[1]}/${m[2]}`;
        if (!repos.has(key)) repos.set(key, { brand: m[1], dev: m[2], latest: String(m[4]).trim() });
      }
    }
    if (!found) break;
  }
  if (!repos.size) {
    problems.push("dumps: the index listed no repos");
    return [];
  }

  const changed = [];
  const entries = {};
  // A partial index scan (the server answers 429 when it is busy) must not
  // delete devices that are already cached: their entry is carried forward and
  // the row comes back when a later scan sees them again.
  let carried = 0;
  for (const [key, info] of repos) {
    const h = shortHash(info.latest);
    const hit = cache[key];
    if (hit && hit[0] === h) entries[key] = hit;
    else changed.push(key);
  }
  for (const [key, entry] of Object.entries(cache)) {
    if (repos.has(key) || entries[key]) continue;
    entries[key] = entry;
    carried++;
  }
  if (carried) console.log(`  ${fam.name}: ${carried} cached devices were not in this index scan and were kept`);
  console.log(`  ${fam.name}: ${repos.size} repos, ${changed.length} to read (${cachedCount} cached)`);

  let done = 0;
  await mapLimit(changed, cfg.concurrency || 6, async (key) => {
    const info = repos.get(key);
    const repo = `${base}/${encodeURIComponent(info.brand)}/${encodeURIComponent(info.dev)}`;
    const h = shortHash(info.latest);
    let page = null;
    try {
      page = await get(`${repo}/`, { json: false, timeout: 15000 });
    } catch (err) {
      problems.push(`dumps ${key}: ${err.message}`);
      return;
    }
    let best = null;
    for (const m of String(page).matchAll(DUMPS_BRANCH_RE)) {
      const ts = Number((/data-ut='(\d+)'/.exec(m[5]) || [])[1] || 0);
      const fingerprint = String(m[3]).replace(/<[^>]*>/g, "").trim();
      if (!ts || !fingerprint) continue;
      if (!best || ts > best.ts) best = { ts, branch: m[1], fingerprint };
    }
    if (!best || nowSec - best.ts > maxAge) {
      entries[key] = [h]; // nothing fresh here; remember the line so we skip it next time
    } else {
      // The file list, so the row links a real partition image rather than a page.
      let file = null;
      try {
        const tree = await get(`${repo}/tree/?h=${encodeURIComponent(best.branch)}`, { json: false, timeout: 15000 });
        const names = [...new Set([...String(tree).matchAll(/href='([^']*)\/plain\/([^'?]+)\?h=/g)]
          .filter((m) => m[1].endsWith(`/${info.brand}/${info.dev}`))
          .map((m) => decodeURIComponent(m[2])))];
        for (const wanted of cfg.filePreference || []) {
          if (names.includes(wanted)) { file = wanted; break; }
        }
        if (!file) file = names.find((n) => /\.img$/i.test(n)) || null;
      } catch (err) {
        problems.push(`dumps ${key} files: ${err.message}`);
      }
      entries[key] = [h, best.ts, dumpsVersion(best.fingerprint), best.branch, file];
    }
    if (++done % 100 === 0) console.log(`    ${fam.name}: ${done}/${changed.length} device pages read`);
  });

  const rows = [];
  for (const [key, entry] of Object.entries(entries)) {
    const info = repos.get(key) || { brand: key.split("/")[0], dev: key.split("/")[1] };
    if (!entry || entry.length < 2) continue;
    const ts = Number(entry[1]) || 0;
    if (!ts || nowSec - ts > maxAge) continue;
    const url = entry[4]
      ? `${base}/${info.brand}/${info.dev}/plain/${encodeURIComponent(entry[4])}?h=${encodeURIComponent(entry[3])}`
      : `${base}/${info.brand}/${info.dev}/tree/?h=${encodeURIComponent(entry[3])}`;
    const row = makeRow({
      d: info.dev,
      c: info.dev,
      f: fam.name,
      r: `Dump - ${info.brand}`,
      v: entry[2],
      b: isoDay(ts),
      u: url,
    });
    row._needName = true; // borrow the marketing name another family knows, if any
    rows.push(row);
  }

  await writeFile(
    DUMPS_CACHE_PATH,
    JSON.stringify({ version: 1, generated: new Date().toISOString().slice(0, 10), devices: entries }) + "\n"
  );
  console.log(`  ${fam.name}: ${rows.length} devices with a build in the last ${cfg.maxAgeDays || 540} days`);
  return rows;
}


/* ------------------------------------------------------------- orangefox */

/**
 * OrangeFox recovery: one JSON device list, then releases. The bulk release
 * feed is newest first and pages with skip, so the first pages already hold the
 * newest build of most devices; the rest are asked for one by one.
 */
async function fetchOrangeFox(fam, cfg, problems) {
  const base = String(cfg.api || "https://api.orangefox.download/v3").replace(/\/+$/, "");
  let devices = [];
  try {
    const d = await get(`${base}/devices?limit=200`);
    devices = ((d && d.data) || []).filter((x) => x && x.id && x.codename);
  } catch (err) {
    problems.push(`orangefox devices: ${err.message}`);
  }
  if (!devices.length) {
    problems.push("orangefox: the device list came back empty");
    return [];
  }
  const byId = new Map(devices.map((d) => [d.id, d]));
  const best = new Map();
  const take = (r) => {
    if (!r || !r.device_id || !byId.has(r.device_id)) return;
    const cur = best.get(r.device_id);
    if (cur && Number(cur.date) >= Number(r.date)) return;
    best.set(r.device_id, r);
  };
  const limit = 100;
  const maxPages = cfg.maxPages || 12;
  for (let page = 0; page < maxPages; page++) {
    let res = null;
    try {
      res = await get(`${base}/releases/?limit=${limit}&skip=${page * limit}`);
    } catch (err) {
      problems.push(`orangefox releases page ${page}: ${err.message}`);
      break;
    }
    const list = (res && res.data) || [];
    for (const r of list) take(r);
    if (!list.length || !res.has_more || best.size >= byId.size) break;
  }
  const missing = [...byId.keys()].filter((id) => !best.has(id));
  await mapLimit(missing, cfg.concurrency || 4, async (id) => {
    try {
      const res = await get(`${base}/releases/?device_id=${encodeURIComponent(id)}&limit=5`);
      for (const r of (res && res.data) || []) take(r);
    } catch (err) {
      problems.push(`orangefox ${id}: ${err.message}`);
    }
  });
  const rows = [];
  for (const [id, r] of best) {
    const dev = byId.get(id);
    const mirrors = r.mirrors || {};
    const url = mirrors.DL || mirrors.EU || mirrors.CN || r.url;
    if (!url || !/^https:\/\//.test(url)) {
      problems.push(`orangefox ${dev.codename}: release ${r.filename} has no mirror`);
      continue;
    }
    const when = Number(r.date) || 0;
    if (!when) continue;
    rows.push(
      makeRow({
        d: dev.full_name || dev.model_name || dev.codename,
        c: dev.codename,
        f: fam.name,
        r: fam.rom,
        v: String(r.version || r.filename || "").trim(),
        b: isoDay(when),
        u: url,
        z: Number(r.size) || undefined,
      })
    );
  }
  console.log(`  ${fam.name}: ${rows.length} of ${byId.size} devices have a release`);
  return rows;
}


/* ------------------------------------------------------- google factory */

const GOOGLE_CACHE_PATH = join(ROOT, "data", "google-cache.json");

/**
 * Google factory images, from the same endpoint Google's own flash tool uses.
 * The API key is read from that page on every run instead of being stored, and
 * the answer for a device is cached for days: factory images change a few times
 * a year, and the endpoint is not one to hammer. If Google stops answering, the
 * cached builds keep the family alive; with no cache at all the family is
 * dropped from the page rather than failing the build.
 */
async function fetchGoogle(fam, cfg, problems) {
  const products = Array.isArray(cfg.devices) ? cfg.devices.filter((p) => p && p.c) : [];
  if (!products.length) {
    problems.push("google: no device list configured");
    return [];
  }
  let store = {};
  try {
    store = JSON.parse(await readFile(GOOGLE_CACHE_PATH, "utf8"));
  } catch {
    store = {};
  }
  const cache = store.products && typeof store.products === "object" ? store.products : {};
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = (cfg.cacheDays || 3) * 86400;

  let key = String(store.key || "");
  try {
    const page = await get(cfg.keyUrl || "https://flash.android.com/", { json: false, timeout: 20000 });
    const m = /AIza[0-9A-Za-z_\-]{35}/.exec(String(page || ""));
    if (m) key = m[0];
  } catch (err) {
    problems.push(`google key page: ${err.message}`);
  }
  if (!key) problems.push("google: no API key found on the flash tool page, using the cached builds");

  const stale = products.filter((p) => !cache[p.c] || nowSec - Number(cache[p.c].at || 0) > ttl);
  if (key && stale.length) {
    const batch = stale.slice(0, cfg.maxPerRun || 14);
    await mapLimit(batch, 2, async (p) => {
      try {
        const res = await get(
          `https://content-flashstation-pa.googleapis.com/v1/builds?key=${key}&product=${encodeURIComponent(p.c)}`,
          { tries: 1, timeout: 20000, headers: { referer: "https://flash.android.com/" } }
        );
        const builds = ((res && res.flashstationBuild) || [])
          .map((b) => ({
            id: String(b.buildId || ""),
            rc: String(b.releaseCandidateName || ""),
            u: String(b.factoryImageDownloadUrl || ""),
          }))
          .filter((b) => b.id && /^https:\/\//.test(b.u));
        cache[p.c] = { at: nowSec, builds };
      } catch (err) {
        problems.push(`google ${p.c}: ${err.message}`);
      }
      await sleep(120);
    });
    console.log(`  ${fam.name}: asked Google for ${batch.length} device(s), ${stale.length} were stale`);
  }

  const rows = [];
  // Every build Google publishes for the device, not only the newest one. This
  // is the only source in the index that keeps a real archive: the release
  // candidate name carries the build date (CP4A.261205.008.B2 -> 2026-12-05),
  // and the download link is Google's own dl.google.com host. Builds whose name
  // carries no date are left out rather than shown with a guessed one.
  let undated = 0;
  for (const p of products) {
    const hit = cache[p.c];
    if (!hit || !Array.isArray(hit.builds) || !hit.builds.length) continue;
    for (const build of hit.builds) {
      const m = /(\d{2})(\d{2})(\d{2})/.exec(String(build.rc || ""));
      if (!m) {
        undated++;
        continue;
      }
      rows.push(
        makeRow({
          d: p.d || p.c,
          c: p.c,
          f: fam.name,
          r: fam.rom,
          v: build.rc,
          b: `20${m[1]}-${m[2]}-${m[3]}`,
          u: build.u,
        })
      );
    }
  }
  if (undated) console.log(`  ${fam.name}: ${undated} build(s) skipped, their name carries no date`);
  try {
    await writeFile(GOOGLE_CACHE_PATH, JSON.stringify({ version: 1, generated: new Date().toISOString().slice(0, 10), key, products: cache }) + "\n");
  } catch (err) {
    problems.push(`google cache: ${err.message}`);
  }
  console.log(`  ${fam.name}: ${rows.length} factory images across ${products.length} device(s)`);
  return rows;
}


/* ------------------------------------------------------ nothing archive */

/**
 * Nothing archive: one GitHub release per device build, tagged
 * <Device>_<version>-<yymmdd>-<hhmm>. The newest release per device wins and
 * the row links the firmware tarball; the release page rides along as s.
 */
async function fetchNothing(fam, cfg, problems) {
  const repo = cfg.repo || "spike0en/nothing_archive";
  const releases = [];
  for (let page = 1; page <= (cfg.maxPages || 2); page++) {
    let list = null;
    try {
      list = await get(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`);
    } catch (err) {
      problems.push(`nothing releases page ${page}: ${err.message}`);
      break;
    }
    if (!Array.isArray(list) || !list.length) break;
    releases.push(...list);
    if (list.length < 100) break;
  }
  if (!releases.length) {
    problems.push("nothing: no releases came back");
    return [];
  }
  const best = new Map();
  for (const rel of releases) {
    if (!rel || rel.draft || !rel.tag_name) continue;
    const m = /^([A-Za-z0-9]+)_(.+)$/.exec(rel.tag_name);
    if (!m) continue;
    const when = Date.parse(rel.published_at || "") || 0;
    const cur = best.get(m[1]);
    if (cur && cur.when >= when) continue;
    best.set(m[1], { when, tag: rel.tag_name, version: m[2], rel });
  }
  const maxAge = (cfg.maxAgeDays || 540) * 86400;
  const nowSec = Math.floor(Date.now() / 1000);
  const rows = [];
  for (const [device, hit] of best) {
    if (nowSec - Math.floor(hit.when / 1000) > maxAge) continue;
    const assets = hit.rel.assets || [];
    const pick =
      assets.find((a) => /-image-firmware\.(tar\.zst|7z)$/.test(a.name || "")) ||
      assets.find((a) => /\.(tar\.zst|7z)(\.\d+)?$/.test(a.name || ""));
    if (!pick) {
      problems.push(`nothing ${device}: no image tarball in ${hit.tag}`);
      continue;
    }
    const m = /(\d{2})(\d{2})(\d{2})-/.exec(hit.version);
    const b = m ? `20${m[1]}-${m[2]}-${m[3]}` : ymd(hit.rel.published_at);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) {
      problems.push(`nothing ${device}: no build date in ${hit.tag}`);
      continue;
    }
    const row = makeRow({
      d: device,
      c: device,
      f: fam.name,
      r: fam.rom,
      v: hit.version,
      b,
      u: pick.browser_download_url,
      s: hit.rel.html_url,
      z: pick.size || undefined,
    });
    row._needName = true;
    rows.push(row);
  }
  console.log(`  ${fam.name}: ${rows.length} devices from ${releases.length} releases`);
  return rows;
}


/* --------------------------------------------------------------- lolinet */

/**
 * lolinet is an h5ai mirror that also renders a plain HTML table (the
 * no-JavaScript fallback) with a name, a last-modified date and a size, so no
 * script and no JSON API is needed. Motorola and Lenovo sit under
 * lenomola/<year>/<codename>/official/<carrier>/<file>. One row per device,
 * the newest file across its carriers.
 */
const H5AI_ROW_RE = /<td class="fb-n"><a href="([^"]+)">([^<]*)<\/a><\/td><td class="fb-d">([^<]*)<\/td><td class="fb-s">([^<]*)<\/td>/g;

function h5aiRows(html) {
  const out = [];
  for (const m of String(html || "").matchAll(H5AI_ROW_RE)) {
    const name = m[2];
    if (!name || name === "Parent Directory") continue;
    const stamp = String(m[3]).trim();
    const when = stamp ? Date.parse(stamp.replace(" ", "T") + "Z") : 0;
    const kb = Number((/([0-9]+)\s*KB/.exec(m[4]) || [])[1]) || 0;
    out.push({ href: m[1], name, when: Number.isFinite(when) ? when : 0, kb, dir: /\/$/.test(m[1]) });
  }
  return out;
}

const LOLINET_BUILD_RE = /_(\d{2})_([A-Z][A-Z0-9.\-]{5,})_/;

async function fetchLolinet(fam, cfg, problems) {
  const base = String(cfg.base || "https://mirrors.lolinet.com/firmware").replace(/\/+$/, "");
  const dirs = cfg.dirs || ["lenomola"];
  const maxAge = (cfg.maxAgeDays || 1095) * 86400;
  const nowSec = Math.floor(Date.now() / 1000);
  const rows = [];

  for (const dir of dirs) {
    let years = [];
    try {
      years = h5aiRows(await get(`${base}/${dir}/`, { json: false, timeout: 25000 }));
    } catch (err) {
      problems.push(`lolinet ${dir}: ${err.message}`);
      continue;
    }
    const yearDirs = years.filter((e) => e.dir && /^\d{4}$/.test(e.name));
    const devices = [];
    for (const y of yearDirs) {
      let list = [];
      try {
        list = h5aiRows(await get(`${base}/${dir}/${y.name}/`, { json: false, timeout: 25000 }));
      } catch (err) {
        problems.push(`lolinet ${dir}/${y.name}: ${err.message}`);
        continue;
      }
      for (const d of list) {
        if (!d.dir || d.name.startsWith("_")) continue;
        devices.push({ year: y.name, code: d.name, path: `${base}/${dir}/${y.name}/${d.name}` });
      }
    }
    console.log(`  ${fam.name}: ${devices.length} device folders under ${dir}`);

    await mapLimit(devices, cfg.concurrency || 8, async (dev) => {
      let entries = [];
      try {
        entries = h5aiRows(await get(`${dev.path}/`, { json: false, timeout: 25000 }));
      } catch (err) {
        problems.push(`lolinet ${dev.code}: ${err.message}`);
        return;
      }
      // The device folder holds a channel folder (official), which holds one
      // folder per carrier. Descend until files show up, two levels at most.
      let files = entries.filter((e) => !e.dir && /\.(zip|tgz|tar\.gz|xml\.zip)$/i.test(e.name));
      if (!files.length) {
        const channels = entries.filter((e) => e.dir);
        const lists = await mapLimit(channels.slice(0, 4), 2, async (ch) => {
          try {
            return h5aiRows(await get(`${dev.path}/${ch.name}/`, { json: false, timeout: 25000 })).map((e) => ({ ...e, prefix: `${ch.name}/` }));
          } catch (err) {
            problems.push(`lolinet ${dev.code}/${ch.name}: ${err.message}`);
            return [];
          }
        });
        const inner = lists.flat();
        files = inner.filter((e) => !e.dir && /\.(zip|tgz|tar\.gz|xml\.zip)$/i.test(e.name));
        if (!files.length) {
          const carriers = inner.filter((e) => e.dir);
          const carrierLists = await mapLimit(carriers, 3, async (c) => {
            try {
              return h5aiRows(await get(`${dev.path}/${c.prefix}${c.name}/`, { json: false, timeout: 25000 })).map((e) => ({ ...e, prefix: `${c.prefix}${c.name}/` }));
            } catch (err) {
              problems.push(`lolinet ${dev.code}/${c.name}: ${err.message}`);
              return [];
            }
          });
          files = carrierLists.flat().filter((e) => !e.dir && /\.(zip|tgz|tar\.gz|xml\.zip)$/i.test(e.name));
        }
      }
      if (!files.length) {
        problems.push(`lolinet ${dev.code}: no firmware file found`);
        return;
      }
      const best = files.reduce((a, b) => (b.when > a.when ? b : a));
      if (!best.when || nowSec - Math.floor(best.when / 1000) > maxAge) return;
      const stem = best.name.replace(/\.(xml\.)?zip$/i, "");
      const m = LOLINET_BUILD_RE.exec(best.name);
      const version = (m ? m[2] : stem).slice(0, 28);
      const row = makeRow({
        d: dev.code,
        c: dev.code,
        f: fam.name,
        r: fam.rom,
        v: version,
        b: isoDay(Math.floor(best.when / 1000)),
        u: best.href.startsWith("http") ? best.href : `https://mirrors.lolinet.com${best.href}`,
        z: best.kb ? best.kb * 1024 : undefined,
      });
      row._needName = true;
      rows.push(row);
    });
  }
  // A device folder can sit under more than one year; keep its newest file.
  const best = new Map();
  for (const row of rows) {
    const cur = best.get(row.c);
    if (!cur || row.b > cur.b || (row.b === cur.b && row.v > cur.v)) best.set(row.c, row);
  }
  const kept = [...best.values()];
  console.log(`  ${fam.name}: ${kept.length} devices with a firmware file`);
  return kept;
}


/* -------------------------------------------------------------- telegram */

const TELEGRAM_CACHE_PATH = join(ROOT, "data", "telegram-cache.json");

/** The channel page is server-rendered HTML: one div per post. */
function telegramPosts(html) {
  const out = [];
  const blocks = String(html || "").split('<div class="tgme_widget_message_wrap').slice(1);
  for (const block of blocks) {
    const id = (/data-post="[^"/]+\/(\d+)"/.exec(block) || [])[1];
    if (!id) continue;
    const when = (/<time datetime="([^"]+)"/.exec(block) || [])[1] || "";
    const text = String((/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(block) || [])[1] || "")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    const links = [...block.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
    out.push({ id, when, text, links });
  }
  return out;
}

/** "#XiaomiPad8Pro #HyperOS4 Update Released | #Piano #Taiwan" -> the device name. */
function telegramDevice(text) {
  const m = /^#(\S+)\s+#/.exec(text || "");
  return m ? m[1].replace(/[^A-Za-z0-9+]/g, "") : "";
}

/**
 * Xiaomi firmware from the @miui_hyperos_download channel: one post per
 * device, region and build. The channel is plain HTML, and paging back with
 * ?before=<id> walks history. Everything parsed is kept in a cache keyed by
 * codename, so the daily run only reads the newest page and older devices stay
 * listed; the cache also enforces the hourly floor on reads.
 */
async function fetchTelegram(fam, cfg, problems) {
  const channel = cfg.channel || "miui_hyperos_download";
  const base = `https://t.me/s/${channel}`;
  let store = {};
  try {
    store = JSON.parse(await readFile(TELEGRAM_CACHE_PATH, "utf8"));
  } catch {
    store = {};
  }
  const posts = store.posts && typeof store.posts === "object" ? store.posts : {};
  const nowSec = Math.floor(Date.now() / 1000);
  const fetchedAt = Number(store.fetched_at || 0);
  const firstRun = !Object.keys(posts).length;

  if (nowSec - fetchedAt >= (cfg.minHours || 1) * 3600) {
    let before = "";
    const pages = firstRun ? cfg.seedPages || 50 : 1;
    for (let page = 0; page < pages; page++) {
      let html = "";
      try {
        html = await get(`${base}${before ? `?before=${before}` : ""}`, { json: false, timeout: 25000 });
      } catch (err) {
        problems.push(`telegram page ${page}: ${err.message}`);
        break;
      }
      const list = telegramPosts(html);
      if (!list.length) break;
      for (const post of list) {
        const version = (/HyperOS[^:]*:\s*([A-Za-z0-9._]+)/.exec(post.text) || [])[1];
        const zip = post.links.find((l) => /^https:\/\/[^/]*\.(miui\.com|aliyuncs\.com)\/.*\.zip$/.test(l));
        if (!version || !zip) continue;
        const code = (/^([A-Za-z0-9]+)_/.exec(zip.split("/").pop() || "") || [])[1];
        if (!code) continue;
        const android = (/Android:\s*([0-9.]+)/.exec(post.text) || [])[1] || "";
        const day = ymd(post.when);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const key = code.toLowerCase();
        const cur = posts[key];
        if (cur && String(cur.b) >= day) continue;
        posts[key] = {
          b: day,
          v: version,
          d: telegramDevice(post.text) || code,
          u: zip,
          s: `https://t.me/${channel}/${post.id}`,
          a: android,
        };
      }
      before = list[0].id;
    }
    store.fetched_at = nowSec;
    console.log(`  ${fam.name}: read ${firstRun ? cfg.seedPages || 50 : 1} page(s) of @${channel}`);
  }

  const maxAge = (cfg.maxAgeDays || 540) * 86400;
  const rows = [];
  for (const [code, p] of Object.entries(posts)) {
    const when = Date.parse(`${p.b}T00:00:00Z`);
    if (!Number.isFinite(when) || nowSec - when / 1000 > maxAge) continue;
    rows.push(
      makeRow({ d: p.d || code, c: code, f: fam.name, r: fam.rom, v: p.v, b: p.b, u: p.u, s: p.s })
    );
  }
  try {
    await writeFile(
      TELEGRAM_CACHE_PATH,
      JSON.stringify({ version: 1, generated: new Date().toISOString().slice(0, 10), fetched_at: store.fetched_at || 0, posts }) + "\n"
    );
  } catch (err) {
    problems.push(`telegram cache: ${err.message}`);
  }
  console.log(`  ${fam.name}: ${rows.length} devices from @${channel}`);
  return rows;
}

/* --------------------------------------------------------------- validate */

function validate(rows, sections, cfg, prev) {
  const errors = [];
  const seen = new Set();
  const famNames = new Set(sections.map((s) => s.name));

  for (const row of rows) {
    const where = `${row.f || "?"}/${row.c || "?"}/${row.v || "?"}`;
    if (!row.d || !row.c || !row.f || !row.r || !row.v) errors.push(`${where}: missing a text field`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.b || "")) errors.push(`${where}: bad build date ${row.b}`);
    if (!row.u && !row.s) errors.push(`${where}: no link`);
    for (const key of ["u", "s", "ri"]) {
      if (row[key] && !/^https:\/\//.test(row[key])) errors.push(`${where}: ${key} is not https`);
    }
    if (row.z && !Number.isFinite(row.z)) errors.push(`${where}: bad size`);
    if (row.h && !/^[a-f0-9]{64}$/.test(row.h)) errors.push(`${where}: bad sha256`);
    if (!famNames.has(row.f)) errors.push(`${where}: family ${row.f} is not in SECTIONS`);
    // two builds of the same version on different days are two real rows
    const key = `${row.f}\u0000${row.c}\u0000${row.v}\u0000${row.b}`;
    if (seen.has(key)) errors.push(`${where}: duplicate row`);
    seen.add(key);
  }

  const lineage = rows.filter((r) => r.f === "LineageOS").length;
  if (lineage < cfg.minDevices) errors.push(`only ${lineage} LineageOS rows (expected at least ${cfg.minDevices})`);
  if (rows.length < 150) errors.push(`only ${rows.length} rows in total`);

  // A family that is fetched automatically and comes back empty, or loses most
  // of its rows, means the source failed. Never publish that.
  // --offline cannot fetch anything, so an empty family there proves nothing.
  for (const fam of OFFLINE ? [] : sections) {
    if (fam.source === "manual") continue;
    const now = rows.filter((r) => r.f === fam.name).length;
    const before = (prev ? prev.rows : []).filter((r) => r.f === fam.name).length;
    if (!now) errors.push(`family ${fam.name}: no rows came back from ${fam.source}`);
    else if (before && now < Math.ceil(before / 2)) {
      errors.push(`family ${fam.name}: dropped from ${before} to ${now} rows`);
    }
    if (fam.minRows && now && now < fam.minRows) {
      errors.push(`family ${fam.name}: only ${now} rows (expected at least ${fam.minRows})`);
    }
    if (fam.feed && fam.feed.minRows && now && now < fam.feed.minRows) {
      errors.push(`family ${fam.name}: only ${now} rows (the feed usually has ${fam.feed.minRows})`);
    }
  }

  for (const id of ["lineageos", "crdroid", "pixelos", "evolution", "infinity", "xiaomi"]) {
    if (!sections.some((s) => s.id === id)) errors.push(`section ${id} disappeared`);
  }
  return errors;
}

/* ----------------------------------------------------------------- render */

/** The payload the page downloads: the rows as JSON, gzipped, then base64. */
function encodeData(json) {
  return gzipSync(Buffer.from(json, "utf8"), { level: 9 }).toString("base64") + "\n";
}

function renderData(rows, history, sections) {
  const data = rows.map((row) => `  ${JSON.stringify(row)},`).join("\n");
  // One history line per LineageOS codename: other families reuse codenames
  // (Pong, alioth, ...) and must not duplicate the block.
  const seenCodes = new Set();
  const hist = rows
    .filter((row) => {
      if (row.f !== "LineageOS" || seenCodes.has(row.c)) return false;
      if (!history[row.c] || !history[row.c].length) return false;
      seenCodes.add(row.c);
      return true;
    })
    .map((row) => `${JSON.stringify(row.c)}: [${history[row.c].map((h) => JSON.stringify(h)).join(",")}],`)
    .join("\n");
  const secs = sections.map((s) => {
    const out = { id: s.id, name: s.name, rom: s.rom, color: s.color };
    if (s.i18n) out.i18n = s.i18n;
    return out;
  });
  // One object, one fetch: the rows the table needs, the panel history and the
  // family list, so the page has everything after a single request.
  const payload = {
    generated: new Date().toISOString().slice(0, 10),
    count: rows.length,
    // The totals the page shows before its own counting runs, and keeps if the
    // script never gets to count: one definition, in the build.
    stats: {
      builds: rows.length,
      devices: deviceCount(rows),
      families: new Set(
        rows
          .map((r) => String(r.f))
          .filter((f) => f && f !== "Stock firmware" && !PACKAGE_FAMILIES.has(f))
      ).size,
    },
    sections: secs,
    history,
    rows,
  };
  return JSON.stringify(payload) + "\n";
}

/* ------------------------------------------------------------------- main */

async function main() {
  const sources = JSON.parse(await readFile(SOURCES_PATH, "utf8"));
  const settings = sources.settings || {};
  const families = Array.isArray(sources.families) ? sources.families : [];
  if (!families.length) throw new Error("data/families.json has no families");

  const html = await readFile(INDEX_PATH, "utf8");
  const prev = await readPrevious(html);
  console.log(`index.html: ${prev.rows.length} rows already in the page`);

  const problems = [];
  const rows = [];
  const history = {};

  for (const fam of families) {
    // A family may gather several feeds (GApps: MindTheGapps, NikGApps, LiteGApps).
    const srcs = Array.isArray(fam.sources) && fam.sources.length ? fam.sources : [fam.source];
    const generated = srcs.filter((s) => s !== "manual");

    if (OFFLINE || (ONLY && fam.id !== ONLY)) {
      // No network: keep whatever the page already has for this family. Manual
      // rows come from families.json anyway, so they are not carried over.
      if (generated.length) rows.push(...prev.rows.filter((r) => r.f === fam.name));
      if (srcs.includes("lineageos")) Object.assign(history, prev.history);
    } else {
      for (const src of generated) {
        if (src === "lineageos") {
          const cfg = settings.lineageos || {};
          const res = await fetchLineageos(
            { api: cfg.api, historyPerDevice: cfg.historyPerDevice || 3, concurrency: cfg.concurrency || 6, minDevices: cfg.minDevices || 300 },
            prev,
            problems
          );
          rows.push(...res.rows);
          Object.assign(history, res.history);
        } else if (src === "magisk") {
          rows.push(...(await fetchMagisk(settings.magisk || {}, problems)));
        } else if (src === "mindthegapps") {
          rows.push(...(await fetchMindTheGapps(settings.mindthegapps || {}, problems)));
        } else if (src === "nikgapps") {
          rows.push(...(await fetchNikGapps(settings.nikgapps || {}, problems)));
        } else if (src === "litegapps") {
          rows.push(...(await fetchLiteGapps(settings.litegapps || {}, problems)));
        } else if (src === "telegram") {
          rows.push(...(await fetchTelegram(fam, { ...(settings.telegram || {}), ...(fam.telegram || {}) }, problems)));
        } else if (src === "lolinet") {
          rows.push(...(await fetchLolinet(fam, { ...(settings.lolinet || {}), ...(fam.lolinet || {}) }, problems)));
        } else if (src === "nothing") {
          rows.push(...(await fetchNothing(fam, { ...(settings.nothing || {}), ...(fam.nothing || {}) }, problems)));
        } else if (src === "google") {
          rows.push(...(await fetchGoogle(fam, { ...(settings.google || {}), ...(fam.google || {}) }, problems)));
        } else if (src === "orangefox") {
          rows.push(...(await fetchOrangeFox(fam, settings.orangefox || {}, problems)));
        } else if (src === "stock") {
          rows.push(...(await fetchStock(fam, { ...(settings.stock || {}), ...(fam.stock || {}) }, problems)));
        } else if (src === "dumps") {
          rows.push(...(await fetchDumps(fam, fam.dumps || {}, problems)));
        } else if (src === "githubfeed") {
          rows.push(...(await fetchGithubFeed(fam, fam.feed || {}, problems)));
        } else {
          problems.push(`family ${fam.id}: unknown source ${src}`);
        }
      }
    }

    // Codenames that already own a device page: a stock row keyed by one of
    // these is a row the device page can show.
    const pageCodes = new Set(
      rows.filter((r) => r.f !== fam.name).map((r) => String(r.c || "").toLowerCase())
    );
    // Rows a human added by hand are always merged in, whatever the source is.
    // A hand-added stock row is a fallback for a model the source has not
    // reached yet: the day the source lists that codename, its row wins and the
    // hand-added one steps aside, so a model never shows two stock rows.
    for (const row of fam.rows || []) {
      const made = makeRow({ ...row, f: row.f || fam.name, r: row.r || fam.rom });
      if (fam.source === "stock" && stockSourceHas(rows, made, pageCodes)) continue;
      rows.push(made);
    }
  }

  // One phone under two codenames splits its builds across two thin pages that
  // then compete with each other. The map lives in data/families.json, and the
  // retired codename keeps a redirect page (device-pages.mjs) so an old link
  // still lands on the merged one.
  const aliases = settings.aliases || {};
  if (Object.keys(aliases).length) {
    let moved = 0;
    for (const row of rows) {
      const to = aliases[String(row.c).toLowerCase()];
      if (to && to !== row.c) {
        row.c = to;
        moved += 1;
      }
    }
    if (moved) console.log(`aliases: ${moved} row(s) moved onto their merged codename`);
  }

  // A family that mixes a hand list with a feed keeps one row per device.
  for (const fam of families) {
    if (!fam.oneRowPerDevice) continue;
    const keep = new Map();
    for (const row of rows) {
      if (row.f !== fam.name) continue;
      const cur = keep.get(row.c);
      if (!cur || String(row.b) > String(cur.b)) keep.set(row.c, row);
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].f !== fam.name) continue;
      if (keep.get(rows[i].c) !== rows[i]) rows.splice(i, 1);
    }
  }

  // A source that came back empty must not blank a family: the rows the last
  // run published are kept, the way a failed device call keeps its row.
  if (!OFFLINE) {
    for (const fam of families) {
      if (rows.some((r) => r.f === fam.name)) continue;
      const before = prev.rows.filter((r) => r.f === fam.name);
      if (!before.length) continue;
      rows.push(...before);
      problems.push(`${fam.name}: nothing came back this run, kept the ${before.length} rows from the last build`);
    }
  }

  // Feed rows for DerpFest and AxionOS carry no device name; borrow the one
  // another family publishes for the same codename.
  const namesFilled = fillNames(rows);
  if (namesFilled) console.log(`device names borrowed from other families: ${namesFilled}`);

  // Whatever is still codename-only takes the marketing name the Play
  // supported-devices list publishes for that codename. A name a family
  // already publishes is never replaced.
  const deviceNames = await loadDeviceNames(rows, settings.deviceNames || {}, problems);
  const namedFromList = applyDeviceNames(rows, deviceNames.names);
  if (namedFromList) console.log(`device names filled from the Play list: ${namedFromList} rows`);
  const stillCodeOnly = rows.filter(
    (r) => !r.d || String(r.d).toLowerCase() === String(r.c).toLowerCase()
  ).length;
  console.log(`codename-only rows left: ${stillCodeOnly} of ${rows.length}`);

  // Newest first, then family order, then device name: stable and diff friendly.
  const famOrder = new Map(families.map((f, i) => [f.name, i]));
  rows.sort(
    (a, b) =>
      String(b.b).localeCompare(String(a.b)) ||
      (famOrder.get(a.f) ?? 99) - (famOrder.get(b.f) ?? 99) ||
      String(a.d).localeCompare(String(b.d))
  );

  // A family that is allowed to fail (Google rate-limits its endpoint) is
  // dropped from the page rather than published empty.
  const live = families.filter((f) => {
    if (!f.optional) return true;
    return rows.some((r) => r.f === f.name);
  });
  const dropped = families.filter((f) => !live.includes(f));
  if (dropped.length) console.log(`dropped from the page this run: ${dropped.map((f) => f.name).join(", ")}`);

  const errors = validate(rows, live, { minDevices: (settings.lineageos || {}).minDevices || 300 }, prev);
  if (problems.length) {
    console.log(`\n${problems.length} problem(s) during the fetch:`);
    for (const p of problems.slice(0, 40)) console.log(`  - ${p}`);
    if (problems.length > 40) console.log(`  ... and ${problems.length - 40} more`);
  }
  if (errors.length) {
    console.error(`\nRefusing to write index.html, ${errors.length} validation error(s):`);
    for (const e of errors.slice(0, 40)) console.error(`  - ${e}`);
    process.exit(1);
  }

  const dataOut = renderData(rows, history, live);
  const a = html.indexOf(BLOCK_START);
  const b = html.indexOf(BLOCK_END);
  let out = html.slice(0, a) + DATA_STUB + html.slice(b + BLOCK_END.length);
  out = out.replace(/(\d+)( fresh Android builds)/g, `${rows.length}$2`);

  const footerRows = out.match(/<div class="foot-links">[\s\S]*?<\/div>/g) || [];
  if (footerRows.length !== 1) {
    throw new Error(`Expected one footer social row, found ${footerRows.length}`);
  }
  out = out.replace(footerRows[0], FOOTER_LINKS_HTML);

  // The build list is drawn by JavaScript, so the HTML a crawler reads first
  // held almost nothing. Fill the marked block with real text and real links.
  const ixStart = out.indexOf(INDEX_BLOCK_START);
  const ixEnd = out.indexOf(INDEX_BLOCK_END);
  if (ixStart < 0 || ixEnd < 0 || ixEnd < ixStart) {
    throw new Error("index.html is missing the device index markers");
  }
  out =
    out.slice(0, ixStart) +
    renderIndexCrawlBlock(rows, { brands: stockBrands(rows).length }) +
    out.slice(ixEnd + INDEX_BLOCK_END.length);

  // ... and the numbers on the first screen, so the two can never disagree.
  out = stampIndexCounts(out, rows);

  // The page is patched, not regenerated: point every absolute URL in it at the
  // host we publish to, then the twins inherit the same host.
  const beforeRetarget = (out.match(/https:\/\/elfaresgsm\.github\.io\/doctorfixpro/g) || []).length;
  out = retargetBase(out);
  if (beforeRetarget) console.log(`index.html: rewrote ${beforeRetarget} absolute URL(s) to ${SITE_URL}`);

  const counts = {};
  for (const row of rows) counts[row.f] = (counts[row.f] || 0) + 1;
  console.log(`\n${rows.length} rows: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  console.log(`history: ${Object.keys(history).length} devices, ${Object.values(history).reduce((n, h) => n + h.length, 0)} builds`);
  const payloadOut = encodeData(dataOut);
  console.log(
    `output: data/build-data.b64 ${(payloadOut.length / 1024).toFixed(0)} KB ` +
      `(json ${(dataOut.length / 1024).toFixed(0)} KB), index.html ${(out.length / 1024).toFixed(0)} KB`
  );

  if (CHECK_ONLY) {
    console.log("--check: not writing");
    return;
  }
  // A page that still carries the rows inline (the version before the split)
  // keeps them: rewriting its block here would blank the live page before the
  // new page is published. The payload is written either way.
  const pageUsesDataFile = html.includes('var DATA_URL = "data/build-data.b64"');
  let wrote = false;
  if (payloadOut !== prev.raw) {
    await writeFile(PAYLOAD_PATH, payloadOut);
    console.log("wrote data/build-data.b64");
    wrote = true;
  }
  if (out !== html) {
    if (pageUsesDataFile) {
      await writeFile(INDEX_PATH, out);
      console.log("wrote index.html");
      wrote = true;
    } else {
      console.log("index.html still carries its rows inline, so it was left alone");
    }
  }
  if (!wrote) console.log("index.html and data/build-data.b64 are already up to date");
  // The name map the run resolved: committed so the next offline run, and the
  // next run whose fetch fails, names the same devices.
  if (deviceNames.cache) {
    await writeFile(DEVICE_NAMES_PATH, deviceNames.cache);
    console.log("wrote data/device-names.json");
  }

  const generated = new Date().toISOString().slice(0, 10);
  const started = Date.now();

  // Today's builds first: new.html, the day page in new/, the plain text post
  // for Telegram, and the list of archived days the sitemap needs.
  const daily = await writeNewPages({
    root: ROOT,
    rows,
    sections: live,
    generated,
  });
  const dailyMs = Date.now() - started;
  console.log(
    `what's new: ${daily.rows} builds on ${daily.date} across ${daily.families} families, ` +
      `${daily.archive.length} archived day(s), ${daily.written} file(s) written, ${dailyMs} ms` +
      (daily.fallback ? " (today had no builds, showing the newest day)" : "")
  );

  // One static page per device, plus the sitemap and robots.txt. They are
  // written after validation passes, so a failed run never publishes pages
  // that disagree with the data file.
  const startedPages = Date.now();
  // Ten thousand stock models would mean ten thousand thin one-row pages, so a
  // stock row joins a device page only when another family already has that
  // codename; the rest are reachable from the index and the brand pages.
  const romCodes = new Set(
    rows.filter((r) => r.f !== STOCK_FAMILY).map((r) => String(r.c).toLowerCase())
  );
  const pageRows = rows.filter((r) => r.f !== STOCK_FAMILY || romCodes.has(String(r.c).toLowerCase()));
  const articles = await readArticles(ROOT);
  const postSitemap = await readPostIndex();
  if (Object.keys(articles).length) {
    console.log(`guides: ${Object.keys(articles).length} device page(s) link to a post`);
  }
  const pages = await writeDevicePages({
    root: ROOT,
    rows: pageRows,
    history,
    sections: live,
    indexHtml: out,
    generated,
    articles,
    aliases,
    sitemapExtra: [
      ...newSitemapEntries(daily.archive, generated),
      ...stockSitemapEntries(rows, generated),
      ...romSitemapEntries(rows, live, generated),
      ...firmwareSitemapEntries(rows, generated),
      ...toolsSitemapEntries(ROOT, generated),
      ...supportSitemapEntries(generated),
      ...errorsSitemapEntries(generated),
      ...lookupSitemapEntries(generated),
      ...android16SitemapEntries(ROOT, generated),
      ...guidesSitemapEntries(ROOT, generated),
      ...brandSitemapEntries(ROOT, generated),
      ...hubSitemapEntries(generated),
      ...localeSitemapEntries(generated),
      ...postSitemap,
    ],
  });
  // One crawlable page per stock brand, plus their index.
  const stockPages = await writeStockPages({ root: ROOT, rows, generated });
  if (stockPages.pages) console.log(`stock pages: ${stockPages.pages} (${stockPages.written} written)`);
  // One page per ROM family: every device it builds for, and the date of that
  // device's last build. The reverse of the index, which is what someone
  // searching "is <family> still building for my phone" is looking for.
  const roms = await writeRomPages({ root: ROOT, rows, sections: live, generated });
  console.log(
    `rom families: ${roms.pages} pages, ${roms.devices} device builds (${roms.still} inside ${STILL_DAYS} days), ${roms.written} file(s) written`
  );
  // The stock archive: brands, then models, then a page per model that also
  // has custom builds. Every row says where its file actually sits.
  const firmware = await writeFirmwarePages({ root: ROOT, rows, generated });
  console.log(
    `firmware archive: ${firmware.pages} pages (${firmware.brands} brands, ${firmware.models} model pages, ${firmware.rows} rows), ${firmware.written} file(s) written`
  );
  // The tools reference: one page, curated data, official links only.
  const tools = await writeToolsPages({ root: ROOT, generated });
  console.log(`tools: ${tools.tools} tools, checked ${tools.checked}, ${tools.written} file(s) written`);
  // /check and /compare: one small JSON of the per-device facts, and the two
  // client-side pages that read it.
  const support = await writeSupportPages({ root: ROOT, rows, sections: live, generated });
  console.log(
    `check + compare: ${support.devices} devices, ${support.families} families, data/devices.json ${(support.bytes / 1024).toFixed(0)} KB, ${support.written} file(s) written`
  );
  // The error messages page: field notes, English only for now.
  const errorPages = await writeErrorsPage({ root: ROOT, generated });
  // "Which device is mine?": a client-side search over the same device list.
  const lookup = await writeLookupPages({ root: ROOT, generated, devices: support.devices });
  console.log(`lookup: ${lookup.pages} page(s) x 3 languages, ${lookup.slugs} device pages linked, ${lookup.written} file(s) written`);
  // "Which devices have an Android 16 build": only families whose own release
  // notes state the Android version (data/android16.json).
  const a16 = await writeAndroid16Pages({ root: ROOT, rows, generated });
  // How to flash, by tool: steps are vendor-documented or marked as practice.
  const guides = await writeGuidesPages({ root: ROOT, generated });
  // Brand hubs: Samsung, Xiaomi, Redmi, Realme, Oppo, in every ready language.
  const brands = await writeBrandPages({ root: ROOT, rows, generated });
  console.log(`errors: ${errorPages.entries} entries in ${errorPages.groups} groups, ${errorPages.written} file(s) written`);
  // One page that gathers every ROM and every stock flash file, with the
  // search and the filters done in the browser on top of the static rows.
  const hub = await writeHubPage({ root: ROOT, rows, sections: live, generated });
  console.log(`flash hub: ${hub.roms} custom builds + ${hub.stock} stock files, ${(hub.bytes / 1024 / 1024).toFixed(1)} MB`);
  // The public repository's README, with this run's counts in it. Published
  // with the site so nobody edits it by hand and no number goes stale.
  // The Arabic and Russian twins of the five key pages, made from the pages
  // this run just wrote, plus the hreflang block and the language switch on
  // every version. The device pages carry their own translated chrome.
  const locales = await writeLocalePages({
    root: ROOT,
    generated,
    crawlBlockFor: (lang) =>
      renderIndexCrawlBlock(rows, { brands: stockBrands(rows).length, lang }),
  });
  console.log(
    `language twins: ${locales.pages} page(s) x ar, ru = ${locales.written} file(s) written`
  );
  const readme = await writeReadme({ root: ROOT, rows, sections: live, generated });
  console.log(`public README: ${readme.bytes} bytes`);
  const ms = Date.now() - startedPages;
  console.log(
    `device pages: ${pages.pages} pages (${(pages.bytes / 1024 / 1024).toFixed(1)} MB), ` +
      `${pages.written} written, ${pages.removed} removed, ${ms} ms; sitemap.xml + robots.txt`
  );
  // Structured data: the publisher and the site, on every page. Idempotent, so
  // a page that already carries them is not touched. The device pages add
  // their own build list in device-pages.mjs.
  const schema = await stampTree(ROOT);
  console.log(`structured data: ${schema.changed} of ${schema.pages} page(s) stamped with Organization + WebSite`);
  console.log(`total write time: ${Date.now() - started} ms`);
}

main().catch((err) => {
  console.error(`\nbuild failed: ${err.message}`);
  process.exit(1);
});

