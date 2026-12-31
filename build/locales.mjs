/**
 * Doctor Fix Pro - the site in Arabic and Russian
 * ---------------------------------------------------------------------------
 * The site is built in English. This module turns the pages the build just
 * wrote into their Arabic and Russian twins, and adds the hreflang block and
 * the language switch to all three versions.
 *
 * Two rules decide how it works:
 *   1. The twins are made from the English page the same run produced, so every
 *      number, table row and link comes from the same data. Nothing is copied
 *      or translated twice.
 *   2. Only chrome is translated: headings, labels, table headers, footer. A
 *      device name, a version, a file name and a URL stay exactly as published.
 *
 * Device pages carry their own translated chrome in device-pages.mjs; this
 * module handles the five key pages.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SITE_URL } from "./device-pages.mjs";

/**
 * Every language the site is going to speak, in the order the switch shows
 * them. `ready` is the only thing that decides whether the build writes that
 * language today: a new language is a dictionary below plus `ready: true`, and
 * no page module has to change. Until a language is ready its pages are not
 * written, not linked and not put in the sitemap, so the site never advertises
 * a translation it does not have.
 */
export const LANGS = [
  { code: "en", dir: "ltr", label: "English", short: "EN", ready: true },
  { code: "ar", dir: "rtl", label: "العربية", short: "AR", ready: true },
  { code: "ru", dir: "ltr", label: "Русский", short: "RU", ready: true },
  { code: "es", dir: "ltr", label: "Español", short: "ES", ready: true, twins: false },
  { code: "pt", dir: "ltr", label: "Português", short: "PT", ready: true, twins: false },
  { code: "id", dir: "ltr", label: "Bahasa Indonesia", short: "ID", ready: true, twins: false },
];

/** The languages the build writes today. */
export const LOCALES = LANGS.filter((l) => l.ready);

/** The non-English ones: what every page module loops over. */
export const TWIN_LANGS = LOCALES.filter((l) => l.code !== "en");

/**
 * The languages that also get a twin of the five legacy key pages (index,
 * flash, stock, new, devices). Those pages carry their own hand-written string
 * tables, so a language joins them only once its table is written: es, pt and
 * id are built for the generated section pages first, which is where their
 * strings already exist.
 */
export const KEY_TWIN_LANGS = LOCALES.filter((l) => l.code !== "en" && l.twins !== false);

/** Writing direction for a language code, whether or not it is ready yet. */
export const dirFor = (lang) => (LANGS.find((l) => l.code === lang) || {}).dir || "ltr";

/** The five key pages, with the file name used in the public repository. */
export const KEY_PAGES = ["index.html", "flash.html", "stock.html", "new.html", "devices.html"];

/** Switch labels, from the one list above, so a new language is named once. */
const SWITCH_LABEL = Object.fromEntries(LANGS.map((l) => [l.code, l.label]));

/* --------------------------------------------------------------- chrome */

/**
 * Short strings, matched on a whole text node so a device name or a version
 * can never be caught by accident.
 */
/**
 * Adding a language: copy the `ar` block below, translate the values, add the
 * same code to HEAD and RULES. A key left out falls back to English, so a
 * half-finished language is safe to ship but never claimed as done.
 */
const NODES = {
  ar: {
    "Flash &amp; ROMs": "فلاشات ورومات",
    "Flash &amp; ROMs ": "فلاشات ورومات ",
    "All builds": "كل الإصدارات",
    "Index": "الفهرس",
    "Stock firmware": "فيرموير رسمي",
    "What&#39;s new": "الجديد",
    "What's new": "الجديد",
    "All devices A-Z": "كل الأجهزة أ-ي",
    "Android flash &amp; ROMs": "فلاشات ورومات أندرويد",
    "Doctor Fix Pro": "Doctor Fix Pro",
    "Device": "الجهاز",
    "Codename": "الكودنايم",
    "Version": "الإصدار",
    "Build date": "تاريخ البناء",
    "Size": "الحجم",
    "File": "الملف",
    "Family": "العائلة",
    "Download": "تحميل",
    "Recovery": "ريكفري",
    "Everything": "الكل",
    "Custom builds and ROMs": "إصدارات مخصصة ورومات",
    "Every family and brand": "كل العائلات والماركات",
    "Day pages": "صفحات الأيام",
    "Stock firmware by brand": "الفيرموير الرسمي حسب الماركة",
    "Flash files and ROMs": "ملفات الفلاش والرومات",
    "What's new today": "الجديد النهارده",
    "models": "موديل",
    "Back to the full index": "رجوع للفهرس الكامل",
    "Broken link? Tell us in the group": "رابط مش شغال؟ قولنا في الجروب",
    "Flashing is at your own risk. Back up your data first.": "الفلاش على مسؤوليتك. اعمل باك أب لبياناتك الأول.",
    "All download links point to the original source posts and open in a new tab.":
      "كل لينكات التحميل بتوصل للبوستات الأصلية وبتفتح في تاب جديد.",
    "All download links open the original source in a new tab.":
      "كل لينكات التحميل بتفتح المصدر الأصلي في تاب جديد.",
    "Builds are grouped by family. Every download link opens the original source in a new tab.":
      "الإصدارات مرتبة حسب العائلة. كل لينك تحميل بيفتح المصدر الأصلي في تاب جديد.",
    "Custom builds and stock firmware, one row per file. Stock firmware is the vendor's own package for that model.":
      "إصدارات مخصصة وفيرموير رسمي، صف لكل ملف. الفيرموير الرسمي هو باكدج الشركة المصنّعة لنفس الموديل.",
    "Every link points at the file on the source's own server, as the source publishes it. This page is rebuilt on every daily run, so it always matches the index.":
      "كل لينك بيوصل للملف على سيرفر المصدر نفسه، زي ما المصدر بينشره. الصفحة دي بتتبني تاني كل يوم، فدايمًا مطابقة للفهرس.",
    "Android flash &amp; ROMs &middot; download hub": "فلاشات ورومات أندرويد &middot; مركز التحميل",
    "Android flash &amp; ROMs &middot; what's new": "فلاشات ورومات أندرويد &middot; الجديد",
    "Android flash &amp; ROMs &middot; build index": "فلاشات ورومات أندرويد &middot; فهرس الإصدارات",
    "Flashing is at your own risk. Back up your data first.&nbsp;": "الفلاش على مسؤوليتك. اعمل باك أب لبياناتك الأول.",
    "Every flash file and ROM in one list": "كل ملفات الفلاش والرومات في لستة واحدة",
    "All devices": "كل الأجهزة",
    "Guides": "الدلائل",
    "New today": "جديد النهارده",
    "Every device page, A to Z": "كل صفحة جهاز، من الألف للياء",
    "Flashing is at your own risk. Back up your data first. &copy; 2026 Doctor Fix Pro":
      "الفلاش على مسؤوليتك. اعمل باك أب لبياناتك الأول. &copy; 2026 Doctor Fix Pro",
    "Every build the index picked up for today, grouped by family, with the version, the size and the download link. This page is rewritten on every daily run.":
      "كل إصدار دخل الفهرس النهارده، مرتب حسب العائلة، مع الإصدار والحجم ولينك التحميل. الصفحة دي بتتبني تاني كل يوم.",
    "Search all 1560 device pages": "ابحث في 1560 صفحة جهاز",
  },
  ru: {
    "Flash &amp; ROMs": "Прошивки и ROM",
    "Flash &amp; ROMs ": "Прошивки и ROM ",
    "All builds": "Все сборки",
    "Index": "Каталог",
    "Stock firmware": "Стоковые прошивки",
    "What&#39;s new": "Новое",
    "What's new": "Новое",
    "All devices A-Z": "Все устройства A-Z",
    "Guides": "Руководства",
    "Android flash &amp; ROMs": "Прошивки и ROM для Android",
    "Doctor Fix Pro": "Doctor Fix Pro",
    "Device": "Устройство",
    "Codename": "Кодовое имя",
    "Version": "Версия",
    "Build date": "Дата сборки",
    "Size": "Размер",
    "File": "Файл",
    "Family": "Семейство",
    "Download": "Скачать",
    "Recovery": "Recovery",
    "Everything": "Всё",
    "Custom builds and ROMs": "Кастомные сборки и ROM",
    "Every family and brand": "Все семейства и бренды",
    "Day pages": "Страницы дней",
    "Stock firmware by brand": "Стоковые прошивки по брендам",
    "Flash files and ROMs": "Файлы прошивок и ROM",
    "What's new today": "Что нового сегодня",
    "models": "моделей",
    "Back to the full index": "Вернуться к каталогу",
    "Broken link? Tell us in the group": "Ссылка не работает? Напишите в группу",
    "Flashing is at your own risk. Back up your data first.": "Прошивка на ваш риск. Сначала сделайте резервную копию.",
    "All download links point to the original source posts and open in a new tab.":
      "Все ссылки ведут на исходные посты и открываются в новой вкладке.",
    "All download links open the original source in a new tab.":
      "Все ссылки открывают исходный источник в новой вкладке.",
    "Builds are grouped by family. Every download link opens the original source in a new tab.":
      "Сборки сгруппированы по семействам. Каждая ссылка открывает исходный источник в новой вкладке.",
    "Custom builds and stock firmware, one row per file. Stock firmware is the vendor's own package for that model.":
      "Кастомные сборки и стоковые прошивки, одна строка на файл. Стоковая прошивка — это пакет производителя для этой модели.",
    "Every link points at the file on the source's own server, as the source publishes it. This page is rebuilt on every daily run, so it always matches the index.":
      "Каждая ссылка ведёт на файл на сервере источника, как он его публикует. Страница пересобирается каждый день и всегда совпадает с каталогом.",
    "Android flash &amp; ROMs &middot; download hub": "Прошивки и ROM для Android &middot; хаб загрузок",
    "Android flash &amp; ROMs &middot; what's new": "Прошивки и ROM для Android &middot; новое",
    "Android flash &amp; ROMs &middot; build index": "Прошивки и ROM для Android &middot; каталог сборок",
    "Flashing is at your own risk. Back up your data first.&nbsp;": "Прошивка на ваш риск. Сначала сделайте резервную копию.",
    "Every flash file and ROM in one list": "Все файлы прошивок и ROM одним списком",
    "All devices": "Все устройства",
    "New today": "Новое сегодня",
    "Every device page, A to Z": "Каждая страница устройства, от A до Z",
    "Flashing is at your own risk. Back up your data first. &copy; 2026 Doctor Fix Pro":
      "Прошивка на ваш риск. Сначала сделайте резервную копию. &copy; 2026 Doctor Fix Pro",
    "Every build the index picked up for today, grouped by family, with the version, the size and the download link. This page is rewritten on every daily run.":
      "Все сборки, которые каталог получил сегодня, по семействам, с версией, размером и ссылкой на скачивание. Страница пересобирается каждый день.",
    "Search all 1560 device pages": "Поиск по 1560 страницам устройств",
  },
};

/** Sentences that carry a number or a date, matched with a regex. */
const RULES = {
  ar: [
    [/^Every file in the index in one list:$/, "كل ملف في الفهرس في لستة واحدة:"],
    [/^custom ROM, recovery and flash builds across$/, "إصدار روم وريكفري وفلاش مخصص عبر"],
    [/^families, and$/, "عائلة، و"],
    [/^stock firmware files across$/, "ملف فيرموير رسمي عبر"],
    [/^brands\. Each row links straight to the file its source publishes\. Flashing is at your own risk: back up your data first\.$/,
      "ماركة. كل صف بيوصل مباشرة للملف اللي المصدر بينشره. الفلاش على مسؤوليتك: اعمل باك أب الأول."],
    [/^models across$/, "موديل عبر"],
    [/^brands, one row each: the newest vendor build and a direct file link\.$/, "ماركة، صف لكل واحد: أحدث إصدار من الشركة ولينك تحميل مباشر."],
    [/^(\d+) models$/, "$1 موديل"],
    [/^(.+) builds on this page$/, "إصدارات $1 في الصفحة دي"],
    [/^: (\d+) new builds across (\d+) families - (.+)\.$/, ": $1 إصدار جديد عبر $2 عائلات - $3."],
    [/^This page lists the builds dated (.+); older days stay in the archive\.$/, "الصفحة دي بتعرض الإصدارات بتاريخ $1؛ الأيام الأقدم بتفضل في الأرشيف."],
    [/^Every link above goes straight to the file on the vendor's own server or on Google Drive, as the source publishes it\. Generated (\d{4}-\d{2}-\d{2})\.$/,
      "كل لينك فوق بيوصل مباشرة للملف على سيرفر الشركة أو على جوجل درايف، زي ما المصدر بينشره. تم البناء $1."],
    [/^Every device page in the index, A to Z: (\d+) codenames.*$/, "كل صفحة جهاز في الفهرس، من الألف للياء: $1 كودنايم."],
  ],
  ru: [
    [/^Every file in the index in one list:$/, "Каждый файл каталога в одном списке:"],
    [/^custom ROM, recovery and flash builds across$/, "кастомных сборок ROM, recovery и прошивок в"],
    [/^families, and$/, "семействах, и"],
    [/^stock firmware files across$/, "файлов стоковых прошивок в"],
    [/^brands\. Each row links straight to the file its source publishes\. Flashing is at your own risk: back up your data first\.$/,
      "брендах. Каждая строка ведёт прямо на файл, который публикует источник. Прошивка на ваш риск: сначала сделайте резервную копию."],
    [/^models across$/, "моделей в"],
    [/^brands, one row each: the newest vendor build and a direct file link\.$/, "брендах, по строке на модель: свежая сборка производителя и прямая ссылка на файл."],
    [/^(\d+) models$/, "$1 моделей"],
    [/^(.+) builds on this page$/, "сборок $1 на этой странице"],
    [/^: (\d+) new builds across (\d+) families - (.+)\.$/, ": $1 новых сборок в $2 семействах - $3."],
    [/^This page lists the builds dated (.+); older days stay in the archive\.$/, "На этой странице сборки за $1; более ранние дни остаются в архиве."],
    [/^Every link above goes straight to the file on the vendor's own server or on Google Drive, as the source publishes it\. Generated (\d{4}-\d{2}-\d{2})\.$/,
      "Каждая ссылка ведёт прямо на файл на сервере производителя или на Google Drive, как его публикует источник. Собрано $1."],
    [/^Every device page in the index, A to Z: (\d+) codenames.*$/, "Каждая страница устройства в каталоге, от A до Z: $1 кодовых имён."],
  ],
};

/* ------------------------------------------------------------ head text */

const HEAD = {
  ar: {
    "index.html": {
      title: "Doctor Fix Pro | فلاشات ورومات أندرويد",
      desc: "Doctor Fix Pro: فهرس مرتب لأحدث إصدارات أندرويد والرومات وريكفري OrangeFox وصور Pixel الرسمية وفيرموير شاومي وموتورولا، مرتبة حسب العائلة.",
      h1: "Doctor Fix Pro",
    },
    "flash.html": {
      title: "ملفات الفلاش والرومات: كل التحميلات في مكان واحد | Doctor Fix Pro",
      desc: "كل إصدارات الرومات والريكفري والفلاش المخصصة، وملفات الفيرموير الرسمي، مع لينك تحميل مباشر لكل ملف.",
    },
    "stock.html": {
      title: "تحميل الفيرموير الرسمي حسب الماركة | Doctor Fix Pro",
      desc: "تحميل مباشر للفيرموير الرسمي لموديلات أندرويد، صف لكل موديل مع الإصدار وتاريخ البناء والحجم.",
    },
    "new.html": {
      title: "الجديد النهارده في الفهرس | Doctor Fix Pro",
      desc: "أحدث الإصدارات اللي دخلت الفهرس النهارده، مرتبة حسب العائلة، مع الإصدار والحجم ولينك التحميل.",
    },
    "devices.html": {
      title: "كل صفحات الأجهزة، من الألف للياء | Doctor Fix Pro",
      desc: "كل صفحة جهاز في فهرس Doctor Fix Pro، من الألف للياء: كودنايم لكل جهاز مع إصدارات الروم والريكفري والفيرموير الرسمي.",
    },
  },
  ru: {
    "index.html": {
      title: "Doctor Fix Pro | Прошивки и ROM для Android",
      desc: "Doctor Fix Pro: аккуратный каталог свежих сборок Android, ROM, recovery OrangeFox, заводских образов Pixel, прошивок Xiaomi и Motorola, по семействам.",
      h1: "Doctor Fix Pro",
    },
    "flash.html": {
      title: "Файлы прошивок и ROM: все загрузки в одном месте | Doctor Fix Pro",
      desc: "Кастомные сборки ROM, recovery и прошивки, а также файлы стоковых прошивок — с прямой ссылкой на скачивание для каждого файла.",
    },
    "stock.html": {
      title: "Стоковые прошивки по брендам | Doctor Fix Pro",
      desc: "Прямые ссылки на стоковые прошивки для моделей Android: по строке на модель, с версией, датой сборки и размером.",
    },
    "new.html": {
      title: "Что нового сегодня | Doctor Fix Pro",
      desc: "Свежие сборки, которые попали в каталог сегодня, по семействам, с версией, размером и ссылкой на скачивание.",
    },
    "devices.html": {
      title: "Все страницы устройств, от A до Z | Doctor Fix Pro",
      desc: "Каждая страница устройства в каталоге Doctor Fix Pro, от A до Z: кодовое имя, сборки ROM, recovery и стоковые прошивки.",
    },
  },
};

/* --------------------------------------------------------------- helpers */

const esc = (s) =>
  String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&middot;/g, "·")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—");

/** Public URL of a key page in a language. */
export function pageUrl(page, lang) {
  const name = page === "index.html" ? "" : page;
  if (lang === "en") return `${SITE_URL}/${name}`;
  return `${SITE_URL}/${lang}/${name}`;
}

/** The hreflang block: the same four lines on every version of a page. */
export function hreflangBlock(page, langs = LOCALES) {
  return [
    ...langs.map(
      (l) => `<link rel="alternate" hreflang="${l.code}" href="${pageUrl(page, l.code)}">`
    ),
    `<link rel="alternate" hreflang="x-default" href="${pageUrl(page, "en")}">`,
  ].join("\n");
}

/** The language switch, shown on every page, current language marked. */
export function languageSwitch(page, lang) {
  const links = LOCALES.map((l) => {
    const current = l.code === lang;
    return `<a class="lang-link${current ? " is-current" : ""}" href="${pageUrl(page, l.code)}" hreflang="${l.code}" lang="${l.code}"${
      current ? ' aria-current="true"' : ""
    }>${esc(SWITCH_LABEL[l.code])}</a>`;
  }).join("");
  return `<nav class="lang-switch" aria-label="Language">${links}</nav>`;
}

const SWITCH_CSS = `<style>
.lang-switch{display:inline-flex;gap:4px;align-items:center;margin-inline-start:8px;font-size:12px}
.lang-switch .lang-link{border:1px solid var(--line,#28313b);border-radius:999px;padding:3px 9px;color:inherit;text-decoration:none;line-height:1.6}
.lang-switch .lang-link.is-current{background:var(--accent-tint,#12303a);border-color:var(--accent-line,#27596a);font-weight:700}
[dir="rtl"] table th,[dir="rtl"] table td{text-align:right}
[dir="rtl"] .foot-links,[dir="rtl"] .brandbar,[dir="rtl"] .jump{direction:rtl}
</style>`;

/** Translate whole text nodes, leaving attributes and data cells alone. */
function translateNodes(html, lang) {
  const dict = NODES[lang];
  if (!dict) return html;
  const rules = RULES[lang] || [];
  return html.replace(/>([^<>]+)</g, (whole, raw) => {
    const text = raw.trim();
    if (!text) return whole;
    const flat = decode(text);
    let out = dict[text];
    if (!out) {
      for (const [re, replacement] of rules) {
        const m = re.exec(flat);
        if (m) {
          out = replacement.replace(/\$(\d)/g, (_, i) => decode(m[Number(i)] || ""));
          break;
        }
      }
    }
    if (!out) return whole;
    const lead = raw.match(/^\s*/)[0];
    const tail = raw.match(/\s*$/)[0];
    return `>${lead}${out}${tail}<`;
  });
}

/** Head: title, description, canonical, hreflang, og tags, lang and dir. */
function translateHead(html, page, lang) {
  const head = HEAD[lang] && HEAD[lang][page];
  const dir = dirFor(lang);
  let out = html.replace(/<html lang="en" dir="ltr">/, `<html lang="${lang}" dir="${dir}">`);
  if (head) {
    out = out
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(head.title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(head.desc)}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(head.title)}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(head.desc)}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(head.title)}$2`)
      .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(head.desc)}$2`);
  }
  const url = pageUrl(page, lang);
  const alternates = out.includes('hreflang="x-default"') ? "" : `\n${hreflangBlock(page, KEY_TWIN_LANGS)}`;
  out = out
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">${alternates}`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`);
  return out;
}

/** Absolute links to the other key pages, pointed at the right language. */
function retargetLinks(html, lang) {
  if (lang === "en") return html;
  const map = { "": "index.html", "flash.html": "flash.html", "stock.html": "stock.html", "new.html": "new.html", "devices.html": "devices.html" };
  return html.replace(/href="\/doctorfixpro\/([^"]*)"/g, (whole, rest) => {
    const [path] = rest.split(/[?#]/);
    if (Object.prototype.hasOwnProperty.call(map, path)) {
      return `href="/doctorfixpro/${lang}/${path}"`;
    }
    return whole;
  });
}

/** Relative links inside a page that now lives one directory down. */
function fixRelativeLinks(html) {
  return html
    .replace(/href="device\//g, 'href="../device/')
    .replace(/href="posts\//g, 'href="../posts/');
}

/** Add the switch and the hreflang block to an English page, in place. */
function annotateEnglish(html, page) {
  let out = html;
  // index.html shipped without a canonical tag; the hreflang block needs one
  // to sit next to, and a canonical URL is worth having on its own.
  if (!out.includes('rel="canonical"')) {
    out = out.replace(
      /(<meta property="og:url" content="[^"]*">)/,
      `<link rel="canonical" href="${pageUrl(page, "en")}">\n$1`
    );
  }
  if (!out.includes('hreflang="x-default"')) {
    out = out.replace(/(<link rel="canonical" href="[^"]*">)/, `$1\n${hreflangBlock(page, KEY_TWIN_LANGS)}`);
  }
  if (!out.includes('class="lang-switch"')) {
    out = out.replace("</head>", `${SWITCH_CSS}\n</head>`);
    out = out.replace(/<\/header>/, `  ${languageSwitch(page, "en")}\n</header>`);
  }
  return out;
}

/* ----------------------------------------------------------------- index */

/**
 * index.html carries its own translation table, so the twins only need the
 * language set before the script runs, the persistence off (a visitor on /ar/
 * should not flip the English page), and the static crawl block translated.
 */
function localizeIndex(html, lang, crawlBlock) {
  let out = html;
  if (lang !== "en") {
    out = out
      .replace(/var LANG = "en";/, `var LANG = "${lang}";`)
      .replace(/try\{ var saved = localStorage\.getItem\("dfp-lang"\); if\(saved && STR\[saved\]\) return saved; \}catch\(e\)\{\}/,
        "/* the twin keeps its own language; the switch links to the other one */")
      .replace(/if\(!quiet\)\{ try\{ localStorage\.setItem\("dfp-lang", l\); \}catch\(e\)\{\} \}/,
        "if(!quiet){ /* no persistence on the language twins */ }");
  }
  if (crawlBlock) {
    out = out.replace(/<!--DEVICE-INDEX:START-->[\s\S]*<!--DEVICE-INDEX:END-->/, crawlBlock);
  }
  return out;
}


/**
 * index.html swaps its labels at runtime from the STR table it already carries.
 * A crawler does not run that script, so the twin's static markup is filled
 * from the same table: one source of strings, no second copy.
 */
function localizeIndexStatic(html, lang) {
  const m = /var STR = (\{[\s\S]*?\});/.exec(html);
  if (!m) return html;
  let table;
  try {
    table = JSON.parse(m[1]);
  } catch {
    return html;
  }
  const dict = table[lang];
  if (!dict) return html;
  let out = html.replace(
    /<(\w+)([^>]*\sdata-i18n="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g,
    (whole, tag, attrs, key, inner) => {
      if (inner.includes("<")) return whole;
      const value = dict[key];
      return value == null ? whole : `<${tag}${attrs}>${value}</${tag}>`;
    }
  );
  out = out.replace(/(<[^>]*\sdata-i18n-ph="([^"]+)"[^>]*placeholder=")[^"]*(")/g, (whole, pre, key, post) =>
    dict[key] == null ? whole : `${pre}${String(dict[key]).replace(/"/g, "&quot;")}${post}`
  );
  out = out.replace(/(<[^>]*\sdata-i18n-aria="([^"]+)"[^>]*aria-label=")[^"]*(")/g, (whole, pre, key, post) =>
    dict[key] == null ? whole : `${pre}${String(dict[key]).replace(/"/g, "&quot;")}${post}`
  );
  return out;
}

/* ---------------------------------------------------------------- writing */

async function readOrNull(path) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

async function put(path, content) {
  const old = await readOrNull(path);
  if (old === content) return false;
  await writeFile(path, content);
  return true;
}

/**
 * Write the Arabic and Russian twins of the five key pages, and add the
 * hreflang block and the switch to the English pages. Returns what it wrote so
 * the build log can say so.
 */
export async function writeLocalePages({ root, crawlBlockFor = null, generated = "" }) {
  const stats = { written: 0, pages: 0, sitemap: [] };
  for (const page of KEY_PAGES) {
    const english = await readOrNull(join(root, page));
    if (!english) continue;
    stats.pages += 1;

    const annotated = annotateEnglish(english, page);
    if (await put(join(root, page), annotated)) stats.written += 1;

    for (const { code } of KEY_TWIN_LANGS) {
      const dir = join(root, code);
      await mkdir(dir, { recursive: true });
      let twin = translateHead(annotated, page, code);
      twin = translateNodes(twin, code);
      twin = retargetLinks(twin, code);
      twin = fixRelativeLinks(twin);
      if (page === "index.html") {
        twin = localizeIndex(twin, code, crawlBlockFor ? crawlBlockFor(code) : null);
        twin = localizeIndexStatic(twin, code);
      }
      // The switch has to point at the twin's own language now.
      twin = twin.replace(/<nav class="lang-switch"[\s\S]*?<\/nav>/, languageSwitch(page, code));
      if (await put(join(dir, page), twin)) stats.written += 1;
      stats.sitemap.push({ loc: pageUrl(page, code), lastmod: generated, lang: code, page });
    }
  }
  return stats;
}

/** Sitemap entries for the twins, with their alternates. */
export function localeSitemapEntries(generated) {
  const out = [];
  for (const { code } of KEY_TWIN_LANGS) {
    for (const page of KEY_PAGES) {
      out.push({ loc: pageUrl(page, code), lastmod: generated });
    }
  }
  return out;
}

