/**
 * Doctor Fix Pro - the flash and ROM hub
 * ---------------------------------------------------------------------------
 * The index (index.html) filters its rows in the browser from the payload and
 * the device and brand pages carry one device or one brand each. Nothing yet
 * lists every download in one place, which is what someone who just wants the
 * file for their phone is looking for.
 *
 * This module writes that page:
 *
 *   flash.html   every ROM, recovery, firmware and flash file in the index,
 *                split into custom builds and stock firmware, searchable and
 *                filterable, one row per file with a direct download link
 *
 * The page is static HTML, so a crawler sees every row and every link; a small
 * inline script adds the search and the filters on top of it. It is rewritten
 * by build/build.mjs on the daily run, so it follows the index instead of
 * drifting from it.
 *
 * Node 20+, no dependencies.
 */

import { writeFile } from "node:fs/promises";
import { renderHeader, renderCrumbs, THEME_HEAD, THEME_CSS, THEME_SCRIPT } from "./chrome.mjs";
import { join } from "node:path";
import { FOOTER_LINKS_HTML, SITE_URL, sizeLabel } from "./device-pages.mjs";

export const HUB_PAGE = "flash.html";
const STOCK = "Stock firmware";

/* ---------------------------------------------------------------- helpers */

const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const byDate = (a, b) => String(b.b).localeCompare(String(a.b));

/** Custom builds first in the index's own family order, stock last. */
function splitRows(rows, sections = []) {
  const order = new Map(sections.map((s, i) => [s.name, i]));
  const roms = rows.filter((r) => r.f !== STOCK);
  const stock = rows.filter((r) => r.f === STOCK);

  roms.sort(
    (a, b) =>
      (order.get(a.f) ?? 99) - (order.get(b.f) ?? 99) ||
      byDate(a, b) ||
      String(a.d || a.c).localeCompare(String(b.d || b.c))
  );
  stock.sort(
    (a, b) =>
      String(a.r || "").localeCompare(String(b.r || "")) ||
      byDate(a, b) ||
      String(a.d || a.c).localeCompare(String(b.d || b.c))
  );
  return { roms, stock };
}

const count = (rows, key) => new Set(rows.map((r) => String(r[key] || ""))).size;

function links(row) {
  const out = [];
  if (row.u) out.push(`<a href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">Download</a>`);
  if (row.ri) out.push(`<a href="${esc(row.ri)}" target="_blank" rel="noopener noreferrer">Recovery</a>`);
  if (row.s) out.push(`<a href="${esc(row.s)}" target="_blank" rel="noopener noreferrer">Source post</a>`);
  return out.length ? out.join(" ") : '<span class="none">No link</span>';
}

/** One table row. `label` is the family (custom builds) or the brand (stock). */
function rowHtml(row, label) {
  const size = sizeLabel(row.z);
  const name = row.d || row.c;
  return `      <tr data-f="${esc(label)}">
        <td class="fam">${esc(label)}</td>
        <td>${esc(name)}</td>
        <td class="ver">${esc(row.c)}</td>
        <td class="ver">${esc(row.v)}</td>
        <td class="date">${esc(row.b)}</td>
        <td class="size">${size ? esc(size) : "-"}</td>
        <td class="dl">${links(row)}</td>
      </tr>`;
}

function tableHtml(id, caption, rows, labelOf) {
  const head = `<thead>
        <tr><th scope="col">${esc(caption)}</th><th scope="col">Device</th><th scope="col">Codename</th><th scope="col">Version</th><th scope="col">Build date</th><th scope="col">Size</th><th scope="col">Download</th></tr>
      </thead>`;
  const body = rows.map((r) => rowHtml(r, labelOf(r))).join("\n");
  return `  <div class="card">
    <table class="tbl" id="${esc(id)}">
      <caption>${esc(caption)}</caption>
      ${head}
      <tbody>
${body || '        <tr><td class="empty" colspan="7">Nothing in the index for this group yet.</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/** The filter: a text box, a group switch and a family/brand list. */
function filterHtml(families, brands) {
  const options = (list) => list.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  return `<form class="tools" id="tools" onsubmit="return false">
    <input id="q" type="search" placeholder="Search device, codename, version or family" aria-label="Search the hub" autocomplete="off">
    <select id="group" aria-label="Show">
      <option value="all">Everything</option>
      <option value="rom">Custom builds and ROMs</option>
      <option value="stock">Stock firmware</option>
    </select>
    <select id="fam" aria-label="Family or brand">
      <option value="">Every family and brand</option>
      <optgroup label="Custom builds">${options(families)}</optgroup>
      <optgroup label="Stock firmware">${options(brands)}</optgroup>
    </select>
    <span class="hint" id="shown"></span>
  </form>`;
}

const SCRIPT = `<script>
(function () {
  var q = document.getElementById("q");
  var group = document.getElementById("group");
  var fam = document.getElementById("fam");
  var shown = document.getElementById("shown");
  if (!q || !group || !fam) return;
  var romTable = document.getElementById("roms");
  var stockTable = document.getElementById("stock");
  var rows = [];
  function collect(table, kind) {
    if (!table) return;
    var list = table.tBodies[0] ? table.tBodies[0].rows : [];
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (row.cells.length < 7) continue;
      rows.push({
        el: row,
        kind: kind,
        fam: (row.getAttribute("data-f") || "").toLowerCase(),
        text: row.textContent.toLowerCase()
      });
    }
  }
  collect(romTable, "rom");
  collect(stockTable, "stock");
  function apply() {
    var term = q.value.trim().toLowerCase();
    var kind = group.value;
    var want = fam.value.toLowerCase();
    var hits = 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var ok = (kind === "all" || r.kind === kind) && (!want || r.fam === want) && (!term || r.text.indexOf(term) !== -1);
      r.el.style.display = ok ? "" : "none";
      if (ok) hits++;
    }
    if (shown) shown.textContent = hits + " of " + rows.length + " downloads";
  }
  q.addEventListener("input", apply);
  group.addEventListener("change", apply);
  fam.addEventListener("change", apply);
  apply();
})();
</script>`;

/* ------------------------------------------------------------------ page */

export async function writeHubPage({ root, rows, sections = [], generated = "" }) {
  const { roms, stock } = splitRows(rows, sections);
  const families = [...new Set(roms.map((r) => String(r.f || "")))];
  const brands = [...new Set(stock.map((r) => String(r.r || "")))].sort((a, b) => a.localeCompare(b));
  const famOrder = new Map(sections.map((s, i) => [s.name, i]));
  families.sort((a, b) => (famOrder.get(a) ?? 99) - (famOrder.get(b) ?? 99) || a.localeCompare(b));

  const title = "Flash files and ROMs: every download in one place | Doctor Fix Pro";
  const desc = `${roms.length} custom ROM, recovery and flash builds across ${families.length} families, and ${stock.length} stock firmware files across ${brands.length} brands, each with a direct download link.`;
  const url = `${SITE_URL}/${HUB_PAGE}`;

  const body = `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Doctor Fix Pro">
<meta property="og:title" content="Flash files and ROMs | Doctor Fix Pro">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0f1317">
<meta name="color-scheme" content="dark">
<link rel="stylesheet" href="device/device.css">
${THEME_HEAD}
<style>
  .tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 var(--s5)}
  .tools input,.tools select{height:38px;padding:0 10px;border:1px solid var(--line-2);border-radius:var(--r-sm);
    background:var(--card);color:var(--ink);font:inherit;font-size:var(--t-13);min-width:180px;max-width:100%}
  .tools input{flex:1 1 260px}
  .tools input:focus,.tools select:focus{outline:none;border-color:var(--accent-line);box-shadow:var(--ring)}
  .tools .hint{font-size:var(--t-12);color:var(--muted);font-variant-numeric:tabular-nums}
  .grouphead{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--s2) var(--s3);margin:var(--s6) 0 var(--s3)}
  .grouphead h2{margin:0;font-size:var(--t-18);color:var(--ink)}
  .grouphead p{margin:0;font-size:var(--t-12);color:var(--muted)}
  .tbl tbody td{padding:9px 12px}
</style>
</head>
<body>
${renderHeader({ base: "", active: "flash" })}

<main class="wrap">
  ${renderCrumbs({ base: "", sectionId: "flash" })}
  <div class="hero">
    <h1>Flash files and ROMs</h1>
  </div>
  <p class="sub">Every file in the index in one list: <b>${roms.length}</b> custom ROM, recovery and flash builds across <b>${families.length}</b> families, and <b>${stock.length}</b> stock firmware files across <b>${brands.length}</b> brands. Each row links straight to the file its source publishes. Flashing is at your own risk: back up your data first.</p>

  ${filterHtml(families, brands)}

  <div class="grouphead" id="roms-head">
    <h2>Custom builds and ROMs</h2>
    <p>${roms.length} files across ${families.length} families, newest first within each family.</p>
  </div>
${tableHtml("roms", "Family", roms, (r) => String(r.f || "Other"))}

  <div class="grouphead" id="stock-head">
    <h2>Stock firmware and flash files</h2>
    <p>${stock.length} files across ${brands.length} brands, newest first within each brand. <a href="stock.html">Browse by brand</a>.</p>
  </div>
${tableHtml("stock", "Brand", stock, (r) => String(r.r || "Other"))}

  <p class="sub" style="margin-top:var(--s5)">Every link points at the file on the source's own server, as the source publishes it. This page is rebuilt on every daily run, so it always matches the index. <a href="./">Back to the full index</a>.</p>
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
        <span>Android flash &amp; ROMs &middot; download hub</span>
      </div>
    </div>
    ${FOOTER_LINKS_HTML}
  </div>
  <div class="wrap foot-legal">
    <p>Custom builds and stock firmware, one row per file. Stock firmware is the vendor's own package for that model.</p>
    <p>All download links open the original source in a new tab.</p>
    <p class="foot-risk">Flashing is at your own risk. Back up your data first.</p>
    <p><a class="foot-broken" href="https://t.me/doctorfixpro_group" target="_blank" rel="noopener noreferrer">Broken link? Tell us in the group</a></p>
    <p class="copy">&copy; ${esc(String(generated || "").slice(0, 4) || "2026")} Doctor Fix Pro</p>
  </div>
</footer>
${SCRIPT}
${THEME_SCRIPT}
</body>
</html>
`;

  await writeFile(join(root, HUB_PAGE), body);
  return { page: HUB_PAGE, roms: roms.length, stock: stock.length, bytes: body.length };
}

/** The hub's sitemap entry, added to the sitemap build.mjs already writes. */
export function hubSitemapEntries(generated) {
  return [{ loc: `${SITE_URL}/${HUB_PAGE}`, lastmod: generated }];
}

