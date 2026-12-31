/**
 * Doctor Fix Pro - the stock firmware archive
 * ---------------------------------------------------------------------------
 * The index keeps one row per stock model: the newest build the source
 * publishes, with the link it publishes. The stock pages group those rows by
 * brand. This module makes the archive browsable the way someone with a model
 * code in hand looks for it:
 *
 *   firmware/index.html              every brand, how many models, how many
 *                                    rows are a direct file and how many are
 *                                    the vendor's own record page
 *   firmware/<brand>.html            every model of that brand with version,
 *                                    build date, size, where the file actually
 *                                    sits, and the link
 *   firmware/<brand>/<model>.html    one page per model, where the data
 *                                    supports one: the stock file, the custom
 *                                    builds that exist for the same codename,
 *                                    and what the vendor publishes
 *
 * Two honesty rules shape it:
 *   1. Every row says where its file really sits. A vendor CDN, the vendor's
 *      own record page, Google Drive, a third-party mirror and a cloud drive
 *      are five different things, and calling them all "official" would be a
 *      lie a reader acts on. The label comes from the host of the link.
 *   2. A model page exists only when there is more to say than one row. The
 *      source publishes one file per model, so a page of its own would be a
 *      single line for 5,772 models. A model gets a page when the index also
 *      holds custom builds for its codename, which is the model-code entry
 *      point a search for "SM-A736B firmware" lands on. The brand page lists
 *      every model either way and says plainly which ones have no page.
 *
 * Nothing is re-hosted: every link is the URL the source publishes, opened in
 * a new tab.
 *
 * Node 20+, no dependencies.
 */

import { join } from "node:path";
import { SITE_URL, slugify, sizeLabel } from "./device-pages.mjs";
import {
  esc,
  presentSections,
  renderSectionPage,
  sectionSitemapEntries,
  t,
  writeSectionPage,
} from "./section-chrome.mjs";

const STOCK = "Stock firmware";

/* ------------------------------------------------------------ provenance */

/**
 * Where a stock link actually points. The host decides the label, because that
 * is the one thing that cannot be wrong: a drive.google.com link is not the
 * vendor's server however the source describes it.
 */
const HOSTS = [
  { match: /(^|\.)drive\.google\.com$|(^|\.)drive\.usercontent\.google\.com$/, kind: "drive" },
  { match: /(^|\.)docs\.google\.com$/, kind: "drive" },
  { match: /(^|\.)lolinet\.com$/, kind: "mirror" },
  { match: /(^|\.)archive\.org$/, kind: "archive" },
  { match: /(^|\.)cloud\.mail\.ru$/, kind: "cloud" },
  { match: /(^|\.)mega\.nz$|(^|\.)mediafire\.com$/, kind: "cloud" },
  { match: /(^|\.)ddixlab\.com$/, kind: "mirror" },
];

/** Vendor hosts the index reads, by the company that runs them. */
const VENDOR_HOSTS = [
  { match: /(^|\.)samsungmobile\.com$/, vendor: "Samsung" },
  { match: /(^|\.)allawnofs\.com$|(^|\.)allawnfs\.com$/, vendor: "OPPO, OnePlus and realme" },
  { match: /(^|\.)realme\.net$/, vendor: "realme" },
  { match: /(^|\.)miui\.com$|(^|\.)aliyuncs\.com$/, vendor: "Xiaomi" },
  { match: /(^|\.)umidigi\.com$/, vendor: "UMIDIGI" },
  { match: /(^|\.)asus\.com$/, vendor: "Asus" },
  { match: /(^|\.)nubia\.com$/, vendor: "Nubia" },
  { match: /(^|\.)vivo\.com\.cn$/, vendor: "vivo" },
  { match: /(^|\.)digitaloceanspaces\.com$/, vendor: "Fairphone" },
  { match: /(^|\.)googleapis\.com$/, vendor: "Google" },
  { match: /(^|\.)googleusercontent\.com$/, vendor: "Google" },
];

const hostOf = (url) => {
  try {
    return new URL(String(url || "")).host.toLowerCase();
  } catch {
    return "";
  }
};

/** kind + a short label + the host, for one row. */
export function provenance(row) {
  const host = hostOf(row.u);
  if (!host) return { kind: "none", host: "", key: "prov_none" };
  if (row.k === "page") {
    const vendor = VENDOR_HOSTS.find((v) => v.match.test(host));
    return { kind: "page", host, key: "prov_page", vendor: vendor ? vendor.vendor : "" };
  }
  const other = HOSTS.find((h) => h.match.test(host));
  if (other) return { kind: other.kind, host, key: `prov_${other.kind}` };
  const vendor = VENDOR_HOSTS.find((v) => v.match.test(host));
  if (vendor) return { kind: "vendor", host, key: "prov_vendor", vendor: vendor.vendor };
  return { kind: "other", host, key: "prov_other" };
}

/* --------------------------------------------------------------- the data */

const codeOf = (row) => String(row.c || "").trim();
const nameOf = (row) => String(row.d || row.c || "").trim();

/** Every stock brand, its models, and the counts the index page shows. */
export function firmwareBrands(rows) {
  const stock = rows.filter((r) => r.f === STOCK);
  const byBrand = new Map();
  for (const row of stock) {
    const brand = String(row.r || "Other").trim() || "Other";
    if (!byBrand.has(brand)) byBrand.set(brand, []);
    byBrand.get(brand).push(row);
  }
  const brands = [];
  for (const [brand, list] of byBrand) {
    list.sort(
      (a, b) => String(b.b || "").localeCompare(String(a.b || "")) || nameOf(a).localeCompare(nameOf(b))
    );
    const prov = list.map((row) => provenance(row));
    brands.push({
      brand,
      slug: slugify(brand),
      rows: list,
      files: prov.filter((p) => p.kind === "vendor" || p.kind === "drive" || p.kind === "mirror" || p.kind === "archive" || p.kind === "cloud" || p.kind === "other").length,
      pages: prov.filter((p) => p.kind === "page").length,
      newest: list.map((r) => String(r.b || "")).filter(Boolean).sort().pop() || "",
    });
  }
  brands.sort((a, b) => b.rows.length - a.rows.length || a.brand.localeCompare(b.brand));
  return brands;
}

/**
 * The models that also have custom builds in the index, keyed
 * "<brand>|<codename>". These are the model pages.
 */
export function modelPageKeys(rows) {
  const romByCode = new Map();
  for (const row of rows) {
    if (row.f === STOCK) continue;
    const code = codeOf(row).toLowerCase();
    if (!code) continue;
    if (!romByCode.has(code)) romByCode.set(code, []);
    romByCode.get(code).push(row);
  }
  const keys = new Map();
  for (const row of rows) {
    if (row.f !== STOCK) continue;
    const code = codeOf(row).toLowerCase();
    const roms = code ? romByCode.get(code) : null;
    if (!roms || !roms.length) continue;
    const brand = String(row.r || "Other").trim() || "Other";
    keys.set(`${brand}|${code}`, {
      row,
      brand,
      brandSlug: slugify(brand),
      modelSlug: slugify(code),
      roms,
    });
  }
  return keys;
}

/* ---------------------------------------------------------------- tables */

function provLabel(prov, lang) {
  const label = t(lang, prov.key, { host: prov.host });
  return prov.host
    ? `<span title="${esc(prov.host)}">${esc(label)}</span>`
    : esc(label);
}

function fileCell(row, prov, lang) {
  if (!row.u) return `<span class="none">-</span>`;
  const label = prov.kind === "page" ? t(lang, "official_page") : t(lang, "dl");
  return `<a href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}

function brandTable(brand, lang, up, models) {
  return `  <div class="card tblwrap">
    <table class="tbl">
      <caption>${esc(brand.brand)}</caption>
      <thead>
        <tr>
          <th scope="col">${t(lang, "th_model")}</th>
          <th scope="col">${t(lang, "th_code")}</th>
          <th scope="col">${t(lang, "th_version")}</th>
          <th scope="col">${t(lang, "th_last")}</th>
          <th scope="col">${t(lang, "th_size")}</th>
          <th scope="col">${t(lang, "th_provenance")}</th>
          <th scope="col">${t(lang, "th_link")}</th>
        </tr>
      </thead>
      <tbody>
${brand.rows
  .map((row) => {
    const prov = provenance(row);
    const key = `${brand.brand}|${codeOf(row).toLowerCase()}`;
    const page = models.has(key);
    const name = nameOf(row);
    const href = page ? `${up}firmware/${brand.slug}/${models.get(key).modelSlug}.html` : "";
    const size = sizeLabel(row.z);
    return `        <tr>
          <td data-l="${esc(t(lang, "th_model"))}">${href ? `<a href="${esc(href)}">${esc(name)}</a>` : esc(name)}</td>
          <td class="ver" data-l="${esc(t(lang, "th_code"))}">${esc(codeOf(row))}</td>
          <td class="ver" data-l="${esc(t(lang, "th_version"))}">${esc(row.v || "")}</td>
          <td class="date" data-l="${esc(t(lang, "th_last"))}">${esc(row.b || "")}</td>
          <td class="size" data-l="${esc(t(lang, "th_size"))}">${size ? esc(size) : "-"}</td>
          <td class="size" data-l="${esc(t(lang, "th_provenance"))}">${provLabel(prov, lang)}</td>
          <td class="dl" data-l="${esc(t(lang, "th_link"))}">${fileCell(row, prov, lang)}</td>
        </tr>`;
  })
  .join("\n")}
      </tbody>
    </table>
  </div>`;
}

/* ---------------------------------------------------------------- pages */

function indexPage({ brands, lang, up, present, generated, total, files, pages, modelCount }) {
  const letters = new Map();
  for (const b of brands) {
    const first = b.brand.charAt(0).toUpperCase();
    const key = /[A-Z]/.test(first) ? first : "num";
    if (!letters.has(key)) letters.set(key, []);
    letters.get(key).push(b);
  }
  const order = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "num"].filter((k) => letters.has(k));
  const jump = `<ul class="jump">${order
    .map((k) => `<li><a href="#${k}">${k === "num" ? "0-9" : k}</a></li>`)
    .join("")}</ul>`;
  const sections = order
    .map(
      (k) => `<h2 id="${k}">${k === "num" ? "0-9" : k} <span class="n">${letters.get(k).length}</span></h2>
  <div class="card tblwrap">
    <table class="tbl">
      <thead>
        <tr>
          <th scope="col">${t(lang, "th_brand")}</th>
          <th scope="col">${t(lang, "th_models")}</th>
          <th scope="col">${t(lang, "th_files")}</th>
          <th scope="col">${t(lang, "th_official_pages")}</th>
          <th scope="col">${t(lang, "th_newest")}</th>
        </tr>
      </thead>
      <tbody>
${letters
  .get(k)
  .map(
    (b) => `        <tr>
          <td data-l="${esc(t(lang, "th_brand"))}"><a href="${esc(`${up}firmware/${b.slug}.html`)}">${esc(b.brand)}</a></td>
          <td class="num" data-l="${esc(t(lang, "th_models"))}">${b.rows.length}</td>
          <td class="num" data-l="${esc(t(lang, "th_files"))}">${b.files}</td>
          <td class="num" data-l="${esc(t(lang, "th_official_pages"))}">${b.pages}</td>
          <td class="date" data-l="${esc(t(lang, "th_newest"))}">${esc(b.newest || "-")}</td>
        </tr>`
  )
  .join("\n")}
      </tbody>
    </table>
  </div>`
    )
    .join("\n");

  const legend = `  <h2>${t(lang, "legend_head")}</h2>
  <dl class="legend">
    <dt>${t(lang, "prov_vendor")}</dt><dd>${t(lang, "legend_vendor")}</dd>
    <dt>${t(lang, "prov_drive")}</dt><dd>${t(lang, "legend_drive")}</dd>
    <dt>${t(lang, "prov_page")}</dt><dd>${t(lang, "legend_page")}</dd>
    <dt>${t(lang, "prov_mirror")}</dt><dd>${t(lang, "legend_mirror")}</dd>
    <dt>${t(lang, "prov_cloud")}</dt><dd>${t(lang, "legend_cloud")}</dd>
    <dt>${t(lang, "prov_other")}</dt><dd>${t(lang, "legend_other")}</dd>
  </dl>`;

  const body = `${jump}
${sections}
${legend}
  <p class="sub">${t(lang, "fw_note_drive", { drive: files.drive, total })}</p>
  <p class="sub">${t(lang, "fw_note_one_file", { models: modelCount, total })}</p>
  <p class="sub">${t(lang, "fw_note_pages", { pages })}</p>`;

  return renderSectionPage({
    lang,
    page: "firmware/index.html",
    up,
    present,
    title: t(lang, "fw_title", { brands: brands.length, total }),
    desc: t(lang, "fw_desc", { brands: brands.length, total }),
    h1: t(lang, "fw_h1"),
    lead: t(lang, "fw_lead", { brands: brands.length, total, files: files.any }),
    crumbs: [{ label: t(lang, "nav_firmware") }],
    body,
    generated,
  });
}

function brandPage(brand, { lang, up, present, generated, models }) {
  const body = `${brandTable(brand, lang, up, models)}
  <p class="sub">${t(lang, "brand_note", { total: brand.rows.length, pages: brand.pages })}</p>`;
  return renderSectionPage({
    lang,
    page: `firmware/${brand.slug}.html`,
    up,
    present,
    title: t(lang, "brand_title", { brand: brand.brand, total: brand.rows.length }),
    desc: t(lang, "brand_desc", { brand: brand.brand, total: brand.rows.length }),
    h1: esc(t(lang, "brand_h1", { brand: brand.brand })),
    lead: t(lang, "brand_lead", { total: brand.rows.length, newest: esc(brand.newest || "-") }),
    crumbs: [{ href: `${up}firmware/index.html`, label: t(lang, "nav_firmware") }, { label: brand.brand }],
    body,
    generated,
  });
}

function modelPage(model, { lang, up, present, generated }) {
  const row = model.row;
  const prov = provenance(row);
  const size = sizeLabel(row.z);
  const code = codeOf(row);
  // Most sources already print the brand in the model name ("Samsung Galaxy
  // A13 5G"); a few do not ("Mi 10"). Never print it twice.
  const raw = nameOf(row);
  const name = raw.toLowerCase().startsWith(model.brand.toLowerCase()) ? raw : `${model.brand} ${raw}`;
  const families = [...new Set(model.roms.map((r) => String(r.f || "")))].sort();
  const newestRom = model.roms.map((r) => String(r.b || "")).filter(Boolean).sort().pop() || "";
  const deviceHref = `${up}device/${slugify(code.toLowerCase())}.html`;

  // A definition table: the row header already carries the label, so the cells
  // carry no data-l and the mobile layout does not print the label twice.
  const facts = `  <div class="card tblwrap">
    <table class="tbl facts">
      <caption>${esc(name)}</caption>
      <tbody>
        <tr><th scope="row">${t(lang, "th_code")}</th><td class="ver">${esc(code)}</td></tr>
        <tr><th scope="row">${t(lang, "th_version")}</th><td class="ver">${esc(row.v || "-")}</td></tr>
        <tr><th scope="row">${t(lang, "th_last")}</th><td class="date">${esc(row.b || "-")}</td></tr>
        <tr><th scope="row">${t(lang, "th_size")}</th><td class="size">${size ? esc(size) : "-"}</td></tr>
        <tr><th scope="row">${t(lang, "th_provenance")}</th><td>${provLabel(prov, lang)}</td></tr>
        <tr><th scope="row">${t(lang, "th_link")}</th><td class="dl">${fileCell(row, prov, lang)}</td></tr>
      </tbody>
    </table>
  </div>`;

  const romsBlock = families.length
    ? `  <h2>${t(lang, "model_roms_head")}</h2>
  <p class="sub">${t(lang, "model_roms_lead", {
    n: families.length,
    newest: esc(newestRom || "-"),
  })}</p>
  <p class="sub">${families
    .map((f) => {
      const fam = model.roms.find((r) => String(r.f) === f);
      const slug = slugify(f);
      const href = present.has("roms/index.html") ? `${up}roms/${slug}.html` : "";
      return href ? `<a href="${esc(href)}">${esc(f)}</a>` : esc(f);
    })
    .join(" &middot; ")} &middot; <a href="${esc(deviceHref)}">${esc(
        t(lang, "device_page")
      )}</a></p>`
    : `  <h2>${t(lang, "model_roms_head")}</h2>
  <p class="sub">${t(lang, "model_noroms")}</p>`;

  const notes = [];
  if (prov.kind === "page" && /samsung/i.test(model.brand)) {
    notes.push(t(lang, "model_note_samsung"));
  } else if (prov.kind === "page") {
    notes.push(t(lang, "model_note_expire"));
  }
  if (prov.kind === "drive") notes.push(t(lang, "model_note_drive"));
  if (prov.kind === "mirror") notes.push(t(lang, "model_note_mirror"));
  const notesHtml = notes.length
    ? notes.map((n) => `<p class="note">${n}</p>`).join("\n  ")
    : "";

  return renderSectionPage({
    lang,
    page: `firmware/${model.brandSlug}/${model.modelSlug}.html`,
    up,
    present,
    title: t(lang, "model_title", { brand: model.brand, name: raw }),
    desc: t(lang, "model_desc", {
      brand: model.brand,
      name: raw,
      code,
      version: row.v || "-",
      date: row.b || "-",
    }),
    h1: esc(name),
    lead: t(lang, "model_lead", { code: esc(code) }),
    crumbs: [
      { href: `${up}firmware/index.html`, label: t(lang, "nav_firmware") },
      { href: `${up}firmware/${model.brandSlug}.html`, label: model.brand },
      { label: name },
    ],
    body: `${facts}
${notesHtml}
${romsBlock}`,
    generated,
  });
}

/* -------------------------------------------------------------- writing */

export async function writeFirmwarePages({ root, rows, generated = "" }) {
  const brands = firmwareBrands(rows);
  if (!brands.length) return { pages: 0, written: 0, entries: [] };
  const models = modelPageKeys(rows);
  const present = await presentSections(root);
  present.add("firmware/index.html");

  const stock = rows.filter((r) => r.f === STOCK);
  const provs = stock.map((row) => provenance(row));
  const files = {
    drive: provs.filter((p) => p.kind === "drive").length,
    any: provs.filter((p) => p.kind !== "page").length,
  };

  let written = 0;
  written += await writeSectionPage({
    root,
    page: "firmware/index.html",
    present,
    generated,
    render: (ctx) =>
      indexPage({
        brands,
        ...ctx,
        total: stock.length,
        files,
        pages: provs.filter((p) => p.kind === "page").length,
        modelCount: models.size,
      }),
  });
  for (const brand of brands) {
    written += await writeSectionPage({
      root,
      page: `firmware/${brand.slug}.html`,
      present,
      generated,
      render: (ctx) => brandPage(brand, { ...ctx, models }),
    });
  }
  for (const model of models.values()) {
    written += await writeSectionPage({
      root,
      page: `firmware/${model.brandSlug}/${model.modelSlug}.html`,
      present,
      generated,
      render: (ctx) => modelPage(model, ctx),
    });
  }
  return {
    pages: brands.length + models.size + 1,
    written,
    brands: brands.length,
    models: models.size,
    rows: stock.length,
    entries: firmwareSitemapEntries(rows, generated),
  };
}

/** Sitemap rows: the index, every brand page, every model page and the twins. */
export function firmwareSitemapEntries(rows, generated = "") {
  const brands = firmwareBrands(rows);
  if (!brands.length) return [];
  const models = modelPageKeys(rows);
  const out = sectionSitemapEntries("firmware/index.html", generated, {
    changefreq: "weekly",
    priority: "0.8",
  });
  for (const brand of brands) {
    out.push(
      ...sectionSitemapEntries(`firmware/${brand.slug}.html`, brand.newest || generated, {
        changefreq: "weekly",
        priority: "0.7",
      })
    );
  }
  for (const model of models.values()) {
    out.push(
      ...sectionSitemapEntries(
        `firmware/${model.brandSlug}/${model.modelSlug}.html`,
        String(model.row.b || "") || generated,
        { changefreq: "monthly", priority: "0.6" }
      )
    );
  }
  return out;
}
