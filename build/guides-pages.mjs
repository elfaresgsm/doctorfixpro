/**
 * Doctor Fix Pro - how to flash, by tool
 * ---------------------------------------------------------------------------
 * Three guides, one per tool family: fastboot, Odin, MiFlash.
 *
 * The rule: a step is either quoted from the vendor's own page, or it is
 * marked as field practice. The guide says which, at the top, in the vendor's
 * own words where they exist. No step is invented, and no step is device
 * specific: where a model differs, the source the reader downloaded from is the
 * authority, and the page says so.
 *
 * Content lives in data/guides.json, one object per language, so adding a
 * language is a data change (see build/locales.mjs for the language list).
 *
 * Node 20+, no dependencies.
 */

import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { esc, presentSections, renderSectionPage, sectionSitemapEntries, writeSectionPage } from "./section-chrome.mjs";
import { KEY_TWIN_LANGS } from "./locales.mjs";

export const PAGE = "guides/index.html";
const DATA = (root) => join(root, "data", "guides.json");

const STR = {
  en: {
    title: "How to flash: fastboot, Odin and MiFlash | Doctor Fix Pro",
    desc: "Three flashing guides: a Pixel back to stock with fastboot, a Samsung phone with Odin, a Xiaomi phone with MiFlash. Each step says whether it comes from the vendor or from practice.",
    h1: "How to flash: fastboot, Odin and MiFlash",
    lead: "<b>{guides}</b> guides, <b>{steps}</b> steps. Every guide opens with what the vendor itself documents, and marks the rest as practice.",
    how_h: "How to read these guides",
    source: "Source",
    steps_h: "Steps",
    warn: "Flashing can destroy the phone and the data on it. Back up first, read the whole guide before you start, and use the package built for your exact model.",
    pick: "Pick your tool",
    checked: "Checked",
  },
  ar: {
    title: "طريقة الفلاش: fastboot و Odin و MiFlash | Doctor Fix Pro",
    desc: "ثلاثة أدلة للفلاش: إرجاع بيكسل للأصلي بـ fastboot، وفلاش سامسونج بـ Odin، وفلاش شاومي بـ MiFlash. كل خطوة مكتوب جنبها إذا كانت من الشركة ولا خبرة عملية.",
    h1: "طريقة الفلاش: fastboot و Odin و MiFlash",
    lead: "<b>{guides}</b> أدلة، <b>{steps}</b> خطوة. كل دليل بيبدأ باللي الشركة نفسها بتوثقه، والباقي متحدد إنه خبرة عملية.",
    how_h: "اقرا الأدلة دي إزاي",
    source: "المصدر",
    steps_h: "الخطوات",
    warn: "الفلاش ممكن يضيّع الجهاز والبيانات اللي عليه. اعمل باك أب الأول، اقرا الدليل كله قبل ما تبدأ، واستخدم الباكدج المتعمل لموديلك بالظبط.",
    pick: "اختار الأداة",
    checked: "تاريخ المراجعة",
  },
  ru: {
    title: "Как прошивать: fastboot, Odin и MiFlash | Doctor Fix Pro",
    desc: "Три руководства: вернуть Pixel в заводское состояние через fastboot, прошить Samsung через Odin, прошить Xiaomi через MiFlash. У каждого шага сказано, откуда он: от производителя или из практики.",
    h1: "Как прошивать: fastboot, Odin и MiFlash",
    lead: "<b>{guides}</b> руководства, <b>{steps}</b> шагов. Каждое начинается с того, что документирует сам производитель, остальное помечено как практика.",
    how_h: "Как читать эти руководства",
    source: "Источник",
    steps_h: "Шаги",
    warn: "Прошивка может уничтожить телефон и данные на нём. Сначала резервная копия, прочитайте руководство целиком до начала и используйте пакет именно для своей модели.",
    pick: "Выберите инструмент",
    checked: "Проверено",
  },
  es: {}, pt: {}, id: {},
};

const s = (lang, key, vars) => {
  const own = STR[lang] || {};
  const value = own[key] != null ? own[key] : STR.en[key];
  return vars ? String(value).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? "" : vars[k])) : value;
};
const pick = (obj, lang, fallback = "") => (obj && (obj[lang] || obj.en)) || fallback;

function pageHtml({ data, lang, up, present, generated }) {
  const guides = data.guides || [];
  const steps = guides.reduce((n, g) => n + (g.steps || []).length, 0);
  const nav = guides
    .map((g) => `<a href="#${esc(g.id)}">${esc(g.tool)}</a>`)
    .join(" &middot; ");
  const body = guides
    .map((g) => {
      const list = (g.steps || [])
        .map((step, i) => `      <li><span class="n">${i + 1}</span><span>${esc(pick(step, lang))}</span></li>`)
        .join("\n");
      return `  <section class="guide" id="${esc(g.id)}">
    <h2>${esc(pick(g.title, lang))}</h2>
    <p class="who"><b>${esc(g.tool)}</b> &middot; ${esc(pick(g.device, lang))}</p>
    <p class="note">${esc(pick(g.official, lang))}</p>
    <p class="src">${esc(s(lang, "source"))}: <a href="${esc(g.source.url)}" target="_blank" rel="noopener noreferrer">${esc(g.source.label || g.source.url)}</a> &middot; ${esc(s(lang, "checked"))} ${esc(data.checked || "")}</p>
    <h3>${esc(s(lang, "steps_h"))}</h3>
    <ol class="steps">
${list}
    </ol>
  </section>`;
    })
    .join("\n");

  return renderSectionPage({
    lang,
    page: PAGE,
    up,
    present, langs: KEY_TWIN_LANGS,
    title: s(lang, "title"),
    desc: s(lang, "desc"),
    h1: esc(s(lang, "h1")),
    lead: s(lang, "lead", { guides: guides.length, steps }),
    crumbs: [{ label: s(lang, "h1") }],
    body: `<style>
.guide{margin:0 0 var(--s6)}
.guide h2{margin:0 0 6px}
.guide .who{margin:0 0 10px; color:var(--muted); font-size:var(--t-13)}
.guide .note{margin:0 0 10px; max-width:78ch}
.guide .warn{border-inline-start:3px solid var(--accent-line); padding-inline-start:12px}
.guide .src{margin:0 0 14px; font-size:var(--t-12); color:var(--muted)}
.steps{list-style:none; margin:0; padding:0; counter-reset:none}
.steps li{display:flex; gap:12px; align-items:flex-start; padding:10px 0; border-top:1px solid var(--line-2); max-width:82ch}
.steps li:first-child{border-top:0}
.steps .n{flex:0 0 26px; height:26px; border-radius:999px; background:var(--accent-tint); color:var(--accent-fg);
  display:inline-flex; align-items:center; justify-content:center; font-size:var(--t-12); font-weight:700}
.jump{margin:0 0 6px; font-size:var(--t-13)}
</style>
  <section class="guide">
    <h2>${esc(s(lang, "how_h"))}</h2>
    <p class="note">${esc(pick(data.note, lang))}</p>
    <p class="note warn">${esc(s(lang, "warn"))}</p>
    <p class="jump"><b>${esc(s(lang, "pick"))}:</b> ${nav}</p>
  </section>
${body}`,
    generated,
  });
}

export async function writeGuidesPages({ root, generated = "" }) {
  let data;
  try {
    data = JSON.parse(await readFile(DATA(root), "utf8"));
  } catch (err) {
    console.log(`guides: data/guides.json could not be read (${err.message}); no guides page written`);
    return { pages: 0, written: 0, entries: [], guides: 0 };
  }
  const present = await presentSections(root);
  const written = await writeSectionPage({
    root,
    page: PAGE,
    present, langs: KEY_TWIN_LANGS,
    generated,
    render: (ctx) => pageHtml({ data, ...ctx }),
  });
  const guides = (data.guides || []).length;
  const steps = (data.guides || []).reduce((n, g) => n + (g.steps || []).length, 0);
  console.log(`guides: ${guides} guides, ${steps} steps, ${written} file(s) written`);
  return {
    pages: 1,
    written,
    guides,
    steps,
    entries: sectionSitemapEntries(PAGE, data.checked || generated, { changefreq: "monthly", priority: "0.8", langs: KEY_TWIN_LANGS }),
  };
}

export function guidesSitemapEntries(root, generated = "") {
  let lastmod = generated;
  try {
    lastmod = JSON.parse(readFileSync(DATA(root), "utf8")).checked || generated;
  } catch {
    /* no data file: no page either */
  }
  return sectionSitemapEntries(PAGE, lastmod, { changefreq: "monthly", priority: "0.8", langs: KEY_TWIN_LANGS });
}
