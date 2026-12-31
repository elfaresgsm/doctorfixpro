/**
 * Doctor Fix Pro - brand hubs
 * ---------------------------------------------------------------------------
 * One page per brand: every device the index names under that brand, the ROM
 * families that build for it, and the newest build date. The link a reader
 * needs after "which ROMs exist for my Samsung".
 *
 * The rule: a device belongs to a hub because its own name starts with the
 * brand, nothing else. No codename pattern is decoded and no device is guessed
 * into a brand, so a device the index does not name under the brand is simply
 * not in that hub, and the page says so.
 *
 * Written in every language the build has ready (build/locales.mjs).
 *
 * Node 20+, no dependencies.
 */

import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { slugify } from "./device-pages.mjs";
import { esc, presentSections, renderSectionPage, sectionSitemapEntries, writeSectionPage } from "./section-chrome.mjs";

export const PAGE = (slug) => `brand/${slug}/index.html`;
const DATA = (root) => join(root, "data", "brands.json");

const STR = {
  en: {
    title: "{brand}: every device and its ROMs | Doctor Fix Pro",
    desc: "Every {brand} device in this index with the ROM families that build for it and the newest build date, one row per device.",
    h1: "{brand}: devices and ROMs",
    lead: "<b>{devices}</b> {brand} devices, <b>{builds}</b> builds across <b>{families}</b> ROM families. Newest build in this hub: <b>{newest}</b>.",
    th_device: "Device",
    th_code: "Codename",
    th_families: "ROM families",
    th_newest: "Newest build",
    th_page: "Page",
    open: "Open the device page",
    note: "A device is here because its own name in this index starts with {brand}. Nothing is guessed from a codename, so a device listed under another name is not in this hub.",
    empty: "No device named {brand} in the index yet.",
    back: "All brand hubs",
  },
  ar: {
    title: "{brand}: كل الأجهزة والرومات | Doctor Fix Pro",
    desc: "كل جهاز {brand} في الفهرس مع عائلات الروم اللي بتبني له وتاريخ أحدث إصدار، صف لكل جهاز.",
    h1: "{brand}: الأجهزة والرومات",
    lead: "<b>{devices}</b> جهاز {brand}، و<b>{builds}</b> إصدار عبر <b>{families}</b> عائلة روم. أحدث إصدار في الصفحة: <b>{newest}</b>.",
    th_device: "الجهاز",
    th_code: "الكودنايم",
    th_families: "عائلات الروم",
    th_newest: "أحدث إصدار",
    th_page: "الصفحة",
    open: "افتح صفحة الجهاز",
    note: "الجهاز بيظهر هنا لأن اسمه في الفهرس بيبدأ بـ {brand}. مفيش تخمين من الكودنايم، فأي جهاز مذكور باسم تاني مش هيبقى في الصفحة دي.",
    empty: "مفيش جهاز باسم {brand} في الفهرس لسه.",
    back: "كل صفحات الماركات",
  },
  ru: {
    title: "{brand}: все устройства и их ROM | Doctor Fix Pro",
    desc: "Каждое устройство {brand} в каталоге с семействами ROM, которые для него собирают, и датой свежей сборки, по строке на устройство.",
    h1: "{brand}: устройства и ROM",
    lead: "<b>{devices}</b> устройств {brand}, <b>{builds}</b> сборок в <b>{families}</b> семействах ROM. Свежая сборка здесь: <b>{newest}</b>.",
    th_device: "Устройство",
    th_code: "Кодовое имя",
    th_families: "Семейства ROM",
    th_newest: "Свежая сборка",
    th_page: "Страница",
    open: "Открыть страницу устройства",
    note: "Устройство попадает сюда потому, что его название в каталоге начинается с {brand}. По кодовому имени ничего не угадывается, поэтому устройство под другим названием сюда не входит.",
    empty: "В каталоге пока нет устройства с названием {brand}.",
    back: "Все страницы брендов",
  },
  es: {
    title: "{brand}: todos los dispositivos y sus ROM | Doctor Fix Pro",
    desc: "Todos los dispositivos {brand} de este índice con las familias de ROM que compilan para ellos y la fecha de la compilación más reciente, una fila por dispositivo.",
    h1: "{brand}: dispositivos y ROM",
    lead: "<b>{devices}</b> dispositivos {brand}, <b>{builds}</b> compilaciones de <b>{families}</b> familias de ROM. Compilación más reciente: <b>{newest}</b>.",
    th_device: "Dispositivo",
    th_code: "Nombre en clave",
    th_families: "Familias de ROM",
    th_newest: "Compilación más reciente",
    th_page: "Página",
    open: "Abrir la página del dispositivo",
    note: "Un dispositivo está aquí porque su nombre en este índice empieza por {brand}. No se adivina nada por el nombre en clave, así que un dispositivo listado con otro nombre no aparece en esta página.",
    empty: "Todavía no hay ningún dispositivo llamado {brand} en el índice.",
    back: "Todas las marcas",
  },
  pt: {
    title: "{brand}: todos os dispositivos e suas ROMs | Doctor Fix Pro",
    desc: "Todos os dispositivos {brand} deste índice com as famílias de ROM que compilam para eles e a data da compilação mais recente, uma linha por dispositivo.",
    h1: "{brand}: dispositivos e ROMs",
    lead: "<b>{devices}</b> dispositivos {brand}, <b>{builds}</b> compilações de <b>{families}</b> famílias de ROM. Compilação mais recente: <b>{newest}</b>.",
    th_device: "Dispositivo",
    th_code: "Nome de código",
    th_families: "Famílias de ROM",
    th_newest: "Compilação mais recente",
    th_page: "Página",
    open: "Abrir a página do dispositivo",
    note: "Um dispositivo está aqui porque o nome dele neste índice começa com {brand}. Nada é deduzido do nome de código, então um dispositivo listado com outro nome não aparece nesta página.",
    empty: "Ainda não há dispositivo chamado {brand} no índice.",
    back: "Todas as marcas",
  },
  id: {
    title: "{brand}: semua perangkat dan ROM-nya | Doctor Fix Pro",
    desc: "Semua perangkat {brand} di indeks ini dengan keluarga ROM yang membangunnya dan tanggal build terbaru, satu baris per perangkat.",
    h1: "{brand}: perangkat dan ROM",
    lead: "<b>{devices}</b> perangkat {brand}, <b>{builds}</b> build di <b>{families}</b> keluarga ROM. Build terbaru di halaman ini: <b>{newest}</b>.",
    th_device: "Perangkat",
    th_code: "Nama kode",
    th_families: "Keluarga ROM",
    th_newest: "Build terbaru",
    th_page: "Halaman",
    open: "Buka halaman perangkat",
    note: "Perangkat ada di sini karena namanya di indeks ini dimulai dengan {brand}. Tidak ada tebakan dari nama kode, jadi perangkat yang terdaftar dengan nama lain tidak masuk halaman ini.",
    empty: "Belum ada perangkat bernama {brand} di indeks.",
    back: "Semua merek",
  },
};

const s = (lang, key, vars) => {
  const own = STR[lang] || {};
  const value = own[key] != null ? own[key] : STR.en[key];
  return vars ? String(value).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : vars[k])) : value;
};

/** Devices whose own name starts with the brand, with their families and newest build. */
export function brandDevices(rows, brand) {
  let re;
  try {
    re = new RegExp(brand.match, "i");
  } catch {
    return { devices: [], builds: 0, families: 0, newest: "" };
  }
  const byCode = new Map();
  let builds = 0;
  const fams = new Set();
  for (const row of rows) {
    if (!re.test(String(row.d || ""))) continue;
    const code = String(row.c || "");
    if (!code) continue;
    builds += 1;
    fams.add(String(row.f || ""));
    const key = code.toLowerCase();
    const seen = byCode.get(key);
    if (!seen) byCode.set(key, { name: String(row.d || code), code, families: new Set([String(row.f || "")]), newest: String(row.b || "") });
    else {
      seen.families.add(String(row.f || ""));
      if (String(row.b || "") > seen.newest) seen.newest = String(row.b || "");
      if (String(row.d || "").length > seen.name.length) seen.name = String(row.d || "");
    }
  }
  const devices = [...byCode.values()]
    .map((d) => ({ ...d, families: [...d.families].filter(Boolean).sort() }))
    .sort((a, b) => String(b.newest).localeCompare(String(a.newest)) || a.name.localeCompare(b.name));
  const newest = devices.map((d) => d.newest).filter(Boolean).sort().pop() || "";
  return { devices, builds, families: fams.size, newest };
}

function pageHtml({ brand, rows, lang, up, present, generated }) {
  const list = brandDevices(rows, brand);
  const tableRows = list.devices
    .map(
      (d) => `      <tr>
        <td>${esc(d.name)}</td>
        <td class="ver"><code>${esc(d.code)}</code></td>
        <td>${esc(d.families.join(", "))}</td>
        <td class="date">${esc(d.newest || "-")}</td>
        <td class="dl"><a href="../../device/${esc(slugify(d.code))}.html">${esc(s(lang, "open"))}</a></td>
      </tr>`
    )
    .join("\n");
  const table = list.devices.length
    ? `  <div class="tbl-wrap"><table>
      <thead><tr><th>${esc(s(lang, "th_device"))}</th><th>${esc(s(lang, "th_code"))}</th><th>${esc(s(lang, "th_families"))}</th><th>${esc(s(lang, "th_newest"))}</th><th>${esc(s(lang, "th_page"))}</th></tr></thead>
      <tbody>
${tableRows}
      </tbody>
  </table></div>`
    : `  <p class="note">${esc(s(lang, "empty", { brand: brand.name }))}</p>`;

  return renderSectionPage({
    lang,
    page: PAGE(brand.slug),
    up,
    present,
    title: s(lang, "title", { brand: brand.name }),
    desc: s(lang, "desc", { brand: brand.name }),
    h1: esc(s(lang, "h1", { brand: brand.name })),
    lead: s(lang, "lead", { brand: brand.name, devices: list.devices.length, builds: list.builds, families: list.families, newest: list.newest || "-" }),
    crumbs: [{ label: s(lang, "h1", { brand: brand.name }) }],
    body: `  <p class="note">${esc(s(lang, "note", { brand: brand.name }))}</p>
${table}`,
    generated,
  });
}

export async function writeBrandPages({ root, rows, generated = "" }) {
  let data;
  try {
    data = JSON.parse(await readFile(DATA(root), "utf8"));
  } catch (err) {
    console.log(`brands: data/brands.json could not be read (${err.message}); no hub written`);
    return { pages: 0, written: 0, entries: [], brands: 0 };
  }
  const brands = data.brands || [];
  const present = await presentSections(root);
  let written = 0;
  const entries = [];
  const lines = [];
  for (const brand of brands) {
    const list = brandDevices(rows, brand);
    written += await writeSectionPage({
      root,
      page: PAGE(brand.slug),
      present,
      generated,
      render: (ctx) => pageHtml({ brand, rows, ...ctx }),
    });
    entries.push(...sectionSitemapEntries(PAGE(brand.slug), data.checked || generated, { changefreq: "weekly", priority: "0.8" }));
    lines.push(`${brand.name} ${list.devices.length}`);
  }
  console.log(`brand hubs: ${brands.length} brands (${lines.join(", ")}), ${written} file(s) written`);
  return { pages: brands.length, written, brands: brands.length, entries };
}

export function brandSitemapEntries(root, generated = "") {
  let data;
  try {
    data = JSON.parse(readFileSync(DATA(root), "utf8"));
  } catch {
    return [];
  }
  const out = [];
  for (const brand of data.brands || []) {
    out.push(...sectionSitemapEntries(PAGE(brand.slug), data.checked || generated, { changefreq: "weekly", priority: "0.8" }));
  }
  return out;
}
