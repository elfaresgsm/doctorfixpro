/**
 * Doctor Fix Pro - one page per ROM family
 * ---------------------------------------------------------------------------
 * The index lists every build of every family on one page. What someone
 * searching "is LineageOS still building for my phone" needs is the other way
 * round: one page per family, every device that family builds for, and the
 * date of that device's last build.
 *
 * This module writes those pages, from the rows the build already holds:
 *
 *   roms/index.html          the families, how many devices each one builds
 *                            for, how many are still getting builds, and the
 *                            family's newest build date
 *   roms/<family>.html       one page per family: every device, its last build
 *                            date, version, size and the link its source
 *                            publishes, split into the devices still getting
 *                            builds and the ones that are not
 *
 * "Still building" is a build dated in the last STILL_DAYS days, counted from
 * the day the page is written. That is the only claim the page makes: it never
 * says a family supports a device, only that the family published a build for
 * it and when. Nothing is inferred and no row is invented.
 *
 * Each page is written in English, Arabic and Russian from the same rows, with
 * the site's own hreflang block and language switch (build/locales.mjs).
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
  upFor,
  writeSectionPage,
} from "./section-chrome.mjs";

const STOCK = "Stock firmware";

/** Packages that carry no device builds: they stay in the index, not here. */
const PACKAGES = new Set(["GApps", "Magisk"]);

/** A build dated inside this window means the family is still building. */
export const STILL_DAYS = 180;

/**
 * Where each family's builds come from, taken from the sources the build
 * itself reads (README "What the build collects"). `note` is the plain
 * sentence a source needs when it is a mirror or a hand-kept list.
 */
const UPSTREAM = {
  LineageOS: { url: "https://download.lineageos.org/", label: "download.lineageos.org" },
  crDroid: {
    url: "https://github.com/crdroidandroid/android_vendor_crDroidOTA",
    label: "the crDroid OTA repository",
  },
  "Evolution X": { url: "https://github.com/Evolution-X/OTA", label: "the Evolution X OTA repository" },
  DerpFest: { url: "https://github.com/DerpFest-AOSP/Updater-Stuff", label: "the DerpFest OTA repository" },
  PixelOS: { url: "https://github.com/PixelOS-AOSP/official_devices", label: "the PixelOS device repository" },
  Matrixx: {
    url: "https://github.com/Matrixx-Devices/android_vendor_MatrixxOTA",
    label: "the Matrixx OTA repository",
  },
  AxionOS: { url: "https://github.com/AxionAOSP/official_devices", label: "the AxionOS device repository" },
  "RisingOS Revived": {
    url: "https://github.com/RisingOS-Revived/official_devices",
    label: "the RisingOS Revived device repository",
  },
  "Infinity X": { url: "", label: "the build's own data file, edited by hand" },
  "Xiaomi firmware": { url: "https://t.me/s/miui_hyperos_download", label: "the miui_hyperos_download Telegram channel" },
  Recovery: { url: "https://api.orangefox.download/v3", label: "the OrangeFox release API" },
  "Android Dumps": { url: "https://dumps.tadiphone.dev/dumps", label: "dumps.tadiphone.dev" },
  "Google factory images": {
    url: "https://developers.google.com/android/images",
    label: "Google's factory image and OTA pages",
  },
  "Nothing archive": { url: "https://github.com/spike0en/nothing_archive", label: "the Nothing archive releases" },
  "Motorola firmware": {
    url: "https://mirrors.lolinet.com/firmware/lenomola",
    label: "mirrors.lolinet.com, a third-party mirror",
  },
};

/* ------------------------------------------------------------- the data */

/** One entry per device, the newest build that family holds for it. */
function familyDevices(rows) {
  const byCode = new Map();
  for (const row of rows) {
    const code = String(row.c || "").trim();
    if (!code) continue;
    const key = code.toLowerCase();
    const seen = byCode.get(key);
    if (!seen || String(row.b || "").localeCompare(String(seen.b || "")) > 0) byCode.set(key, row);
  }
  return [...byCode.values()].sort(
    (a, b) =>
      String(b.b || "").localeCompare(String(a.b || "")) ||
      String(a.d || a.c).localeCompare(String(b.d || b.c))
  );
}

/** Every family that ships per-device builds, with its devices and counts. */
export function romFamilies(rows, sections = [], generated = "") {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(generated)) ? generated : new Date().toISOString().slice(0, 10);
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - STILL_DAYS * 86400000)
    .toISOString()
    .slice(0, 10);
  const order = new Map(sections.map((s, i) => [s.name, i]));
  const byFamily = new Map();
  for (const row of rows) {
    const name = String(row.f || "").trim();
    if (!name || name === STOCK || PACKAGES.has(name)) continue;
    if (!byFamily.has(name)) byFamily.set(name, []);
    byFamily.get(name).push(row);
  }
  const families = [];
  for (const [name, list] of byFamily) {
    const devices = familyDevices(list);
    if (!devices.length) continue;
    const still = devices.filter((d) => String(d.b || "") >= cutoff);
    const dated = devices.map((d) => String(d.b || "")).filter(Boolean).sort();
    families.push({
      name,
      slug: slugify(name),
      devices,
      total: devices.length,
      still: still.length,
      newest: dated[dated.length - 1] || "",
      oldest: dated[0] || "",
      cutoff,
      upstream: UPSTREAM[name] || null,
      order: order.get(name) ?? 99,
    });
  }
  families.sort((a, b) => a.order - b.order || b.total - a.total || a.name.localeCompare(b.name));
  return { families, cutoff, today };
}

/* --------------------------------------------------------------- tables */

const deviceLink = (up, row) =>
  row.c ? `${up}device/${slugify(String(row.c).toLowerCase())}.html` : "";

function fileCell(row, lang) {
  if (!row.u) return `<span class="none">-</span>`;
  const label = row.k === "page" ? t(lang, "official_page") : t(lang, "dl");
  return `<a href="${esc(row.u)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}

function deviceRows(list, up, lang) {
  return list
    .map((row) => {
      const name = String(row.d || row.c || "");
      const href = deviceLink(up, row);
      const size = sizeLabel(row.z);
      return `        <tr>
          <td data-l="${esc(t(lang, "th_device"))}">${href ? `<a href="${esc(href)}">${esc(name)}</a>` : esc(name)}</td>
          <td class="ver" data-l="${esc(t(lang, "th_code"))}">${esc(row.c || "")}</td>
          <td class="date" data-l="${esc(t(lang, "th_last"))}">${esc(row.b || "")}</td>
          <td class="ver" data-l="${esc(t(lang, "th_version"))}">${esc(row.v || "")}</td>
          <td class="size" data-l="${esc(t(lang, "th_size"))}">${size ? esc(size) : "-"}</td>
          <td class="dl" data-l="${esc(t(lang, "th_link"))}">${fileCell(row, lang)}</td>
        </tr>`;
    })
    .join("\n");
}

function table(list, up, lang, caption) {
  return `  <div class="card tblwrap">
    <table class="tbl">
      <caption>${esc(caption)}</caption>
      <thead>
        <tr>
          <th scope="col">${t(lang, "th_device")}</th>
          <th scope="col">${t(lang, "th_code")}</th>
          <th scope="col">${t(lang, "th_last")}</th>
          <th scope="col">${t(lang, "th_version")}</th>
          <th scope="col">${t(lang, "th_size")}</th>
          <th scope="col">${t(lang, "th_link")}</th>
        </tr>
      </thead>
      <tbody>
${deviceRows(list, up, lang)}
      </tbody>
    </table>
  </div>`;
}

/* ---------------------------------------------------------------- pages */

function familyPage(family, { lang, up, present, generated }) {
  const still = family.devices.filter((d) => String(d.b || "") >= family.cutoff);
  const dormant = family.devices.filter((d) => !(String(d.b || "") >= family.cutoff));
  const newest = family.devices[0];
  const title = t(lang, "family_title", { family: family.name });
  const desc = t(lang, "family_desc", {
    family: family.name,
    still: family.still,
    total: family.total,
    days: STILL_DAYS,
  });
  const upstream = family.upstream
    ? `<p class="note">${t(lang, "family_upstream", {
        source: family.upstream.url
          ? `<a href="${esc(family.upstream.url)}" target="_blank" rel="noopener noreferrer">${esc(
              family.upstream.label
            )}</a>`
          : esc(family.upstream.label),
      })}</p>`
    : "";
  const body = [
    upstream,
    still.length
      ? `  <div class="grouphead"><h2>${t(lang, "still_head")} <span class="count">(${still.length})</span></h2>
    <p class="note">${t(lang, "still_note", { days: STILL_DAYS })}</p></div>
${table(still, up, lang, t(lang, "still_head"))}`
      : `  <p class="note">${t(lang, "family_nostale", { days: STILL_DAYS })}</p>`,
    dormant.length
      ? `  <div class="grouphead"><h2>${t(lang, "dormant_head")} <span class="count">(${dormant.length})</span></h2>
    <p class="note">${t(lang, "dormant_note", { days: STILL_DAYS })}</p></div>
${table(dormant, up, lang, t(lang, "dormant_head"))}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return renderSectionPage({
    lang,
    page: `roms/${family.slug}.html`,
    up,
    present,
    title,
    desc,
    h1: esc(t(lang, "family_h1", { family: family.name })),
    lead: t(lang, "family_lead", {
      total: family.total,
      still: family.still,
      days: STILL_DAYS,
      newest: newest ? `${esc(newest.d || newest.c)} &middot; ${esc(newest.b || "")}` : "-",
    }),
    crumbs: [{ href: `${up}roms/index.html`, label: t(lang, "nav_roms") }, { label: family.name }],
    body,
    generated,
  });
}

/** The cutoff date for a run: the day the page is written, minus STILL_DAYS. */
export const stillCutoff = (generated) => {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(generated)) ? generated : new Date().toISOString().slice(0, 10);
  return new Date(Date.parse(`${today}T00:00:00Z`) - STILL_DAYS * 86400000).toISOString().slice(0, 10);
};

function indexPage({ families, lang, up, present, generated }) {
  const devices = families.reduce((n, f) => n + f.total, 0);
  const rows = families
    .map(
      (f) => `        <tr>
          <td data-l="${esc(t(lang, "th_family"))}"><a href="${esc(`${up}roms/${f.slug}.html`)}">${esc(f.name)}</a></td>
          <td class="num" data-l="${esc(t(lang, "th_devices"))}">${f.total}</td>
          <td class="num" data-l="${esc(t(lang, "th_still"))}">${f.still}</td>
          <td class="date" data-l="${esc(t(lang, "th_newest"))}">${esc(f.newest || "-")}</td>
        </tr>`
    )
    .join("\n");
  const body = `  <div class="card tblwrap">
    <table class="tbl">
      <caption>${t(lang, "roms_h1")}</caption>
      <thead>
        <tr>
          <th scope="col">${t(lang, "th_family")}</th>
          <th scope="col">${t(lang, "th_devices")}</th>
          <th scope="col">${t(lang, "th_still")}</th>
          <th scope="col">${t(lang, "th_newest")}</th>
        </tr>
      </thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>
  <p class="sub">${t(lang, "roms_note_window", { days: STILL_DAYS })}</p>
  <p class="sub">${t(lang, "roms_note_packages")}</p>
  <p class="sub">${t(lang, "roms_note_stock", {
    link: present.has("firmware/index.html")
      ? `<a href="${esc(`${up}firmware/index.html`)}">${esc(`${SITE_URL}/firmware/`)}</a>`
      : esc(`${SITE_URL}/firmware/`),
  })}</p>`;

  return renderSectionPage({
    lang,
    page: "roms/index.html",
    up,
    present,
    title: t(lang, "roms_title"),
    desc: t(lang, "roms_desc", { families: families.length }),
    h1: t(lang, "roms_h1"),
    lead: t(lang, "roms_lead", { families: families.length, devices }),
    crumbs: [{ label: t(lang, "nav_roms") }],
    body,
    generated,
  });
}

/* -------------------------------------------------------------- writing */

export async function writeRomPages({ root, rows, sections = [], generated = "" }) {
  const { families } = romFamilies(rows, sections, generated);
  if (!families.length) return { pages: 0, written: 0, entries: [] };

  const present = await presentSections(root);
  present.add("roms/index.html");

  let written = 0;
  written += await writeSectionPage({
    root,
    page: "roms/index.html",
    present,
    generated,
    render: (ctx) => indexPage({ families, ...ctx }),
  });
  for (const family of families) {
    written += await writeSectionPage({
      root,
      page: `roms/${family.slug}.html`,
      present,
      generated,
      render: (ctx) => familyPage(family, ctx),
    });
  }
  return {
    pages: families.length + 1,
    written,
    devices: families.reduce((n, f) => n + f.total, 0),
    still: families.reduce((n, f) => n + f.still, 0),
    entries: romSitemapEntries(rows, sections, generated),
  };
}

/** Sitemap rows: the family index, each family page, and their twins. */
export function romSitemapEntries(rows, sections = [], generated = "") {
  const { families } = romFamilies(rows, sections, generated);
  if (!families.length) return [];
  const out = sectionSitemapEntries("roms/index.html", generated, { changefreq: "weekly", priority: "0.8" });
  for (const family of families) {
    out.push(
      ...sectionSitemapEntries(`roms/${family.slug}.html`, family.newest || generated, {
        changefreq: "weekly",
        priority: "0.8",
      })
    );
  }
  return out;
}
