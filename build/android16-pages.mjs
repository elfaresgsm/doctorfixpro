/**
 * Doctor Fix Pro - which devices have an Android 16 build
 * ---------------------------------------------------------------------------
 * One question, one page: for each ROM family, which of its builds are Android
 * 16, and which devices have one in this index.
 *
 * The rule this page lives by: a family is listed only when the family itself
 * says which Android version its builds are based on. Version numbers are not
 * decoded by pattern (16.x is not Android 16 because it looks like it), and a
 * third-party build tag is not the family's own word. A family without a
 * sourced mapping is named at the bottom with the reason, so a reader can see
 * the gap instead of guessing at it.
 *
 * The mapping lives in data/android16.json: adding a family there is the whole
 * change. Every device row links to the device page that carries the builds.
 *
 * Written in every language the build has ready (build/locales.mjs), so a new
 * language needs no change here.
 *
 * Node 20+, no dependencies.
 */

import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE_URL, slugify } from "./device-pages.mjs";
import {
  esc,
  presentSections,
  renderSectionPage,
  sectionSitemapEntries,
  writeSectionPage,
} from "./section-chrome.mjs";
import { KEY_TWIN_LANGS } from "./locales.mjs";

export const PAGE = "android16/index.html";
const DATA = (root) => join(root, "data", "android16.json");

const STR = {
  en: {
    title: "Which devices have an Android 16 build | Doctor Fix Pro",
    desc: "Every device in this index with an Android 16 build, by ROM family, with the newest build date and a link to the device page. Only families whose own release notes state the Android version are listed.",
    h1: "Which devices have an Android 16 build",
    lead: "<b>{devices}</b> devices across <b>{families}</b> ROM families, from builds in this index. Newest build in the list: <b>{newest}</b>.",
    how_h: "How this list is built",
    how_p: "A family is here only when its own release notes say which Android version its builds are based on, and every row comes from a build this index actually holds. Version numbers are not decoded by pattern, and a tag on someone else's build is not the family's word. The families left out are listed at the bottom with the reason.",
    source: "Source",
    checked: "Mapping checked",
    th_device: "Device",
    th_code: "Codename",
    th_ver: "Version",
    th_date: "Newest build",
    th_page: "Page",
    count: "{n} devices",
    none: "No device in this index has a build of this family on Android 16.",
    out_h: "Families left out, and why",
    out_p: "These families build for devices in this index, but nothing they publish states which Android version a version number maps to. They stay out rather than be guessed at.",
    open: "Open the device page",
  },
  ar: {
    title: "أي الأجهزة لها إصدار أندرويد 16 | Doctor Fix Pro",
    desc: "كل جهاز في الفهرس له إصدار أندرويد 16، حسب عائلة الروم، مع تاريخ أحدث إصدار ولينك صفحة الجهاز. العائلات المذكورة هي اللي بتقول بنفسها إن إصداراتها على أندرويد 16.",
    h1: "أي الأجهزة لها إصدار أندرويد 16",
    lead: "<b>{devices}</b> جهاز عبر <b>{families}</b> عائلة روم، من الإصدارات اللي في الفهرس. أحدث إصدار في اللستة: <b>{newest}</b>.",
    how_h: "اللستة دي مبنية إزاي",
    how_p: "العائلة بتظهر هنا بس لما ملاحظات الإصدار بتاعتها تقول إصداراتها مبنية على أي نسخة أندرويد، وكل صف جاي من إصدار موجود فعلًا في الفهرس. أرقام الإصدارات مش بتتفسر بالتخمين، وتاج على إصدار حد تاني مش كلام العائلة. العائلات المستبعدة مذكورة تحت مع السبب.",
    source: "المصدر",
    checked: "تاريخ التأكد",
    th_device: "الجهاز",
    th_code: "الكودنايم",
    th_ver: "الإصدار",
    th_date: "أحدث إصدار",
    th_page: "الصفحة",
    count: "{n} جهاز",
    none: "مفيش جهاز في الفهرس له إصدار من العائلة دي على أندرويد 16.",
    out_h: "عائلات مستبعدة، وليه",
    out_p: "العائلات دي بتبني لأجهزة في الفهرس، بس مفيش حاجة منشورة منها بتقول رقم الإصدار بيقابل أي نسخة أندرويد. بتفضل برة بدل التخمين.",
    open: "افتح صفحة الجهاز",
  },
  ru: {
    title: "У каких устройств есть сборка Android 16 | Doctor Fix Pro",
    desc: "Все устройства в каталоге со сборкой Android 16, по семействам ROM, с датой свежей сборки и ссылкой на страницу устройства. Указаны только семейства, которые сами называют версию Android.",
    h1: "У каких устройств есть сборка Android 16",
    lead: "<b>{devices}</b> устройств в <b>{families}</b> семействах ROM, по сборкам из этого каталога. Свежая сборка в списке: <b>{newest}</b>.",
    how_h: "Как составлен этот список",
    how_p: "Семейство попадает сюда только если его собственные заметки о выпуске называют версию Android, на которой основаны сборки, и каждая строка взята из сборки, которая действительно есть в каталоге. Номера версий не расшифровываются по шаблону, а метка на чужой сборке не считается словом семейства. Исключённые семейства перечислены ниже с причиной.",
    source: "Источник",
    checked: "Сверено",
    th_device: "Устройство",
    th_code: "Кодовое имя",
    th_ver: "Версия",
    th_date: "Свежая сборка",
    th_page: "Страница",
    count: "{n} устройств",
    none: "В каталоге нет устройства со сборкой этого семейства на Android 16.",
    out_h: "Семейства, которые остались за списком",
    out_p: "Эти семейства собирают для устройств каталога, но ничего опубликованного ими не говорит, какой версии Android соответствует номер версии. Они остаются за списком, а не угадываются.",
    open: "Открыть страницу устройства",
  },
  /* es, pt, id: strings go here when the translation pass starts. */
  es: {},
  pt: {},
  id: {},
};

const s = (lang, key, vars) => {
  const own = STR[lang] || {};
  const value = own[key] != null ? own[key] : STR.en[key];
  return vars ? String(value).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : vars[k])) : value;
};

/** Devices with a build of `family` whose version starts with one of `versions`. */
export function android16Devices(rows, mapping) {
  const prefixes = mapping.versions || [];
  const byCode = new Map();
  for (const row of rows) {
    if (row.f !== mapping.family) continue;
    const v = String(row.v || "");
    if (!prefixes.some((p) => v.startsWith(p))) continue;
    const code = String(row.c || "");
    if (!code) continue;
    const key = code.toLowerCase();
    const seen = byCode.get(key);
    if (!seen || String(row.b || "") > String(seen.b || "")) byCode.set(key, row);
  }
  return [...byCode.values()].sort(
    (a, b) => String(b.b || "").localeCompare(String(a.b || "")) || String(a.d || "").localeCompare(String(b.d || ""))
  );
}

function familyTable(devices, lang) {
  if (!devices.length) return `<p class="note">${esc(s(lang, "none"))}</p>`;
  const rows = devices
    .map((row) => {
      const slug = slugify(row.c);
      return `      <tr>
        <td>${esc(row.d || row.c)}</td>
        <td class="ver"><code>${esc(row.c)}</code></td>
        <td>${esc(row.v || "")}</td>
        <td class="date">${esc(row.b || "")}</td>
        <td class="dl"><a href="../../device/${esc(slug)}.html">${esc(s(lang, "open"))}</a></td>
      </tr>`;
    })
    .join("\n");
  return `  <div class="tbl-wrap"><table>
      <thead><tr><th>${esc(s(lang, "th_device"))}</th><th>${esc(s(lang, "th_code"))}</th><th>${esc(s(lang, "th_ver"))}</th><th>${esc(s(lang, "th_date"))}</th><th>${esc(s(lang, "th_page"))}</th></tr></thead>
      <tbody>
${rows}
      </tbody>
  </table></div>`;
}

function pageHtml({ data, groups, totals, lang, up, present, generated }) {
  const body = groups
    .map((g) => {
      const m = g.mapping;
      return `  <section class="fam-block">
    <h2 id="${esc(m.family.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(m.label || m.family)} <span class="tag">${esc(m.android)}</span></h2>
    <p class="src">${esc(s(lang, "source"))}: <a href="${esc(m.source)}" target="_blank" rel="noopener noreferrer">${esc(m.sourceLabel || m.source)}</a> &middot; ${esc(s(lang, "checked"))} ${esc(data.checked || "")} &middot; ${esc(s(lang, "count", { n: g.devices.length }))}</p>
${familyTable(g.devices, lang)}
  </section>`;
    })
    .join("\n");

  const out = (data.excluded || []).length
    ? `  <section class="fam-block">
    <h2>${esc(s(lang, "out_h"))}</h2>
    <p class="note">${esc(s(lang, "out_p"))}</p>
    <ul class="out">
${(data.excluded || []).map((x) => `      <li><b>${esc(x.family)}</b> ${esc(x.reason)}</li>`).join("\n")}
    </ul>
  </section>`
    : "";

  return renderSectionPage({
    lang,
    page: PAGE,
    up,
    present, langs: KEY_TWIN_LANGS,
    title: s(lang, "title"),
    desc: s(lang, "desc"),
    h1: esc(s(lang, "h1")),
    lead: s(lang, "lead", { devices: totals.devices, families: groups.length, newest: totals.newest || "-" }),
    crumbs: [{ label: s(lang, "h1") }],
    body: `  <section class="fam-block">
    <h2>${esc(s(lang, "how_h"))}</h2>
    <p class="note">${esc(s(lang, "how_p"))}</p>
  </section>
${body}
${out}`,
    generated,
  });
}

export async function writeAndroid16Pages({ root, rows, generated = "" }) {
  let data;
  try {
    data = JSON.parse(await readFile(DATA(root), "utf8"));
  } catch (err) {
    console.log(`android16: data/android16.json could not be read (${err.message}); no page written`);
    return { pages: 0, written: 0, entries: [], families: 0, devices: 0 };
  }
  const groups = (data.families || [])
    .map((mapping) => ({ mapping, devices: android16Devices(rows, mapping) }))
    .filter((g) => g.devices.length);
  const seen = new Set();
  let newest = "";
  for (const g of groups) {
    for (const d of g.devices) {
      seen.add(String(d.c || "").toLowerCase());
      if (String(d.b || "") > newest) newest = String(d.b || "");
    }
  }
  const totals = { devices: seen.size, newest };
  const present = await presentSections(root);
  const written = await writeSectionPage({
    root,
    page: PAGE,
    present, langs: KEY_TWIN_LANGS,
    generated,
    render: (ctx) => pageHtml({ data, groups, totals, ...ctx }),
  });
  console.log(
    `android 16: ${groups.length} families with a sourced mapping, ${totals.devices} devices, ${written} file(s) written`
  );
  return {
    pages: 1,
    written,
    families: groups.length,
    devices: totals.devices,
    entries: sectionSitemapEntries(PAGE, data.checked || generated, { changefreq: "weekly", priority: "0.7", langs: KEY_TWIN_LANGS }),
  };
}

export function android16SitemapEntries(root, generated = "") {
  let lastmod = generated;
  try {
    lastmod = JSON.parse(readFileSync(DATA(root), "utf8")).checked || generated;
  } catch {
    /* no data file: no page either */
  }
  return sectionSitemapEntries(PAGE, lastmod, { changefreq: "weekly", priority: "0.7", langs: KEY_TWIN_LANGS });
}
