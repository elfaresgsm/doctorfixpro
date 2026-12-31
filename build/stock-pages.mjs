/**
 * Doctor Fix Pro - stock firmware pages
 * ---------------------------------------------------------------------------
 * The index renders its rows in the browser from the payload, so a crawler
 * sees one page with no builds in the HTML. The device pages fix that for the
 * ROM families. This module does the same for stock firmware, at brand level
 * rather than per model: one page per brand, every model on it with its
 * version, build date, size and direct file link.
 *
 * Brand pages rather than one page per model on purpose. Stock models are
 * model codes (SM-A055F, CPH2363) and a page per code would be 5,000 thin
 * one-row pages; a brand page carries several hundred real rows and is worth
 * crawling.
 *
 * Called by build/build.mjs after the rows pass validation. Node 20+, no
 * dependencies.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { renderHeader, renderCrumbs, THEME_HEAD, THEME_CSS, THEME_SCRIPT } from "./chrome.mjs";
import { join } from "node:path";
import { SITE_URL, slugify, sizeLabel } from "./device-pages.mjs";

const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const STOCK = "Stock firmware";

/** The brand pages, grouped and sorted, without writing anything. */
export function stockBrands(rows) {
  const byBrand = new Map();
  for (const row of rows) {
    if (row.f !== STOCK) continue;
    const brand = String(row.r || "Other").trim() || "Other";
    if (!byBrand.has(brand)) byBrand.set(brand, []);
    byBrand.get(brand).push(row);
  }
  const brands = [];
  for (const [brand, list] of byBrand) {
    list.sort((a, b) => String(b.b).localeCompare(String(a.b)) || String(a.d).localeCompare(String(b.d)));
    brands.push({ brand, slug: slugify(brand), rows: list, newest: list[0] ? list[0].b : "" });
  }
  brands.sort((a, b) => b.rows.length - a.rows.length || a.brand.localeCompare(b.brand));
  return brands;
}

/** Sitemap entries for the brand pages and their index. */
export function stockSitemapEntries(rows, generated) {
  const brands = stockBrands(rows);
  if (!brands.length) return [];
  return [
    { loc: `${SITE_URL}/stock.html`, lastmod: generated },
    ...brands.map((b) => ({ loc: `${SITE_URL}/stock/${b.slug}.html`, lastmod: b.newest || generated })),
  ];
}

function shell({ title, desc, canonical, h1, lead, body, generated }) {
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
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="robots" content="index, follow">
<link rel="stylesheet" href="../device/device.css">
${THEME_HEAD}
<style>
  .brandbar{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 6px}
  .brandbar a{border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12px;background:var(--card)}
  table.stock{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}
  table.stock th,table.stock td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
  table.stock th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  table.stock td.code{font-family:var(--mono);font-size:12px}
  table.stock td.num{font-family:var(--mono);font-size:12px;white-space:nowrap}
  table.stock a.dl{display:inline-block;padding:2px 9px;border:1px solid var(--line-2);border-radius:6px;font-weight:600;white-space:nowrap}
  .pass{font-size:11px;color:var(--muted)}
</style>
</head>
<body>
${renderHeader({ base: "../", active: "stock" })}
<main class="wrap">
  ${renderCrumbs({ base: "../", sectionId: "stock", trail: [{ label: esc(h1) }] })}
  <h1>${esc(h1)}</h1>
  <p class="lead">${lead}</p>
  ${body}
  <p class="pass">Every link above goes straight to the file on the vendor's own server or on Google Drive, as the source publishes it. Generated ${esc(generated)}. <a href="../flash.html">Every flash file and ROM in one list</a> &middot; <a href="../index.html">Back to the full index</a>.</p>
</main>
${THEME_SCRIPT}
</body>
</html>
`;
}

function rowHtml(row) {
  const size = sizeLabel(row.z);
  return `      <tr>
        <td>${esc(row.d)}</td>
        <td class="code">${esc(row.c)}</td>
        <td class="code">${esc(row.v)}</td>
        <td class="num">${esc(row.b)}</td>
        <td class="num">${size ? esc(size) : "-"}</td>
        <td><a class="dl" href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">${row.k === "page" ? "Official page" : "Download"}</a></td>
      </tr>`;
}

export async function writeStockPages({ root, rows, generated = "" }) {
  const brands = stockBrands(rows);
  if (!brands.length) return { pages: 0, written: 0, entries: [] };
  const dir = join(root, "stock");
  await mkdir(dir, { recursive: true });

  const total = brands.reduce((n, b) => n + b.rows.length, 0);
  const list = brands
    .map((b) => `<li><a href="../stock/${b.slug}.html">${esc(b.brand)}</a> <span class="pass">${b.rows.length} models</span></li>`)
    .join("\n");

  const index = shell({
    title: "Stock firmware downloads by brand | Doctor Fix Pro",
    desc: `Direct stock firmware downloads for ${total} Android models across ${brands.length} brands, one row per model with version, build date and size.`,
    canonical: `${SITE_URL}/firmware/`,
    h1: "Stock firmware by brand",
    lead: `<b>${total}</b> models across <b>${brands.length}</b> brands, one row each: the newest vendor build and a direct file link. The same list with a page per model and a label on every file lives in the <a href="${SITE_URL}/firmware/">firmware archive</a>.`,
    body: `<ul class="brands">\n${list}\n</ul>`,
    generated,
  });

  let written = 0;
  await writeFile(join(root, "stock.html"), index);
  written += 1;
  for (const b of brands) {
    const table = b.rows.map(rowHtml).join("\n");
    const html = shell({
      title: `${b.brand} stock firmware download list | Doctor Fix Pro`,
      desc: `${b.rows.length} ${b.brand} models with their newest stock firmware: version, build date, size and a direct download link.`,
      canonical: `${SITE_URL}/firmware/${b.slug}.html`,
      h1: `${b.brand} stock firmware`,
      lead: `<b>${b.rows.length}</b> models, newest build per model. Newest in this list: ${esc(b.newest || "-")}. This brand in the <a href="${SITE_URL}/firmware/${b.slug}.html">firmware archive</a>, with a page per model and the location of every file.`,
      body: `<table class="stock">
      <thead><tr><th>Device</th><th>Codename</th><th>Version</th><th>Build date</th><th>Size</th><th>File</th></tr></thead>
      <tbody>
${table}
      </tbody></table>`,
      generated,
    });
    await writeFile(join(dir, `${b.slug}.html`), html);
    written += 1;
  }
  return { pages: brands.length + 1, written, entries: stockSitemapEntries(rows, generated) };
}

