/**
 * Doctor Fix Pro - the flashing and repair tools reference
 * ---------------------------------------------------------------------------
 * One page listing the tools people actually need to flash or rescue a phone,
 * with the vendor's own page as the only link. Two rules decide what is on it:
 *
 *   1. Official source or nothing. Where the vendor publishes no public
 *      download (Odin, SP Flash Tool), the entry says so in a sentence and
 *      links nothing at all, because every copy on the web is a repack.
 *   2. A version and a checksum are shown only when the vendor publishes one,
 *      with the date the entry was checked. Where the vendor publishes SHA-1
 *      instead of SHA-256, the column says SHA-1 rather than pretending.
 *
 * The list itself is data/tools.json, curated by hand and read on every build,
 * so the page cannot drift from it. One field refreshes itself: the platform-
 * tools version and checksums are read from Google's own SDK repository
 * manifest on each build, and fall back to the values in the file if that
 * request fails.
 *
 * Node 20+, no dependencies.
 */

import { readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { presentSections, renderSectionPage, sectionSitemapEntries, writeSectionPage } from "./section-chrome.mjs";
import { KEY_TWIN_LANGS } from "./locales.mjs";
import { esc } from "./section-chrome.mjs";

const MANIFEST = "https://dl.google.com/android/repository/repository2-3.xml";

/* --------------------------------------------------------------- strings */

const STR = {
  en: {
    title: "Flashing and repair tools: official sources only | Doctor Fix Pro",
    desc: "The flashing and repair tools for Android phones, with what each one does, its platform, the version and checksum the vendor publishes, and a link to the vendor's own page. No mirrors, no repacks.",
    h1: "Flashing and repair tools",
    lead: "What each tool is for, what it runs on, and where the vendor actually publishes it. <b>{public}</b> of <b>{total}</b> have a public download from the vendor; the rest say plainly why not.",
    checked: "Checked {date} against the vendor's own pages.",
    jump: "Jump to",
    vendor: "Vendor",
    platform: "Runs on",
    purpose: "What it is for",
    version: "Version",
    checksum: "Checksum",
    link: "Official source",
    file: "File",
    status_public: "Public download",
    status_account: "Account required",
    status_page: "Vendor page only",
    status_none: "No official download",
    excluded_h: "Not listed here, and why",
    excluded_p:
      "Every \"Odin download\", \"SP Flash Tool download\" and \"MiFlash download\" page is a repack of a tool the vendor never published, whatever checksum it prints next to it. A repack can carry anything, and the page offering it cannot be checked the way a vendor page can. So this index links none of them. SamFirm, Frija and the various \"unlock\" utilities are third-party for the same reason.",
    verify_h: "How to check what you downloaded",
    verify_p:
      "Run the checksum yourself before you run the tool: <code>sha256sum file.zip</code> on Linux, <code>shasum -a 256 file.zip</code> on macOS, <code>Get-FileHash file.zip</code> in PowerShell. If it does not match the value the vendor publishes, do not run the file. Where the vendor publishes nothing, there is nothing to compare, and this page says so instead of inventing one.",
    warn_h: "One thing worth knowing before you flash",
    warn_p:
      "A bootloader unlock wipes the phone, and a vendor flash package restores the phone to the vendor's own build. Neither is a repair for a hardware fault, and neither can be undone by flashing again.",
    note_none_prefix: "",
    back: "Back to the full index",
  },
  ar: {
    title: "أدوات الفلاش والإصلاح: مصادر رسمية بس | Doctor Fix Pro",
    desc: "أدوات فلاش وإصلاح موبايلات أندرويد، مع وظيفة كل أداة ونظامها والإصدار والتشيكسام اللي بتنشره الشركة ولينك لصفحة الشركة نفسها. مفيش ميرورز ومفيش ريباكات.",
    h1: "أدوات الفلاش والإصلاح",
    lead: "كل أداة بتعمل إيه، وبتشتغل على إيه، والشركة بتنشرها فين بالظبط. <b>{public}</b> من <b>{total}</b> ليهم تحميل رسمي من الشركة، والباقي مكتوب فيه ليه لأ.",
    checked: "اتفحصت في {date} على صفحات الشركات نفسها.",
    jump: "روح لـ",
    vendor: "الشركة",
    platform: "بتشتغل على",
    purpose: "بتعمل إيه",
    version: "الإصدار",
    checksum: "التشيكسام",
    link: "المصدر الرسمي",
    file: "الملف",
    status_public: "تحميل متاح",
    status_account: "محتاج حساب",
    status_page: "صفحة الشركة بس",
    status_none: "مفيش تحميل رسمي",
    excluded_h: "مش موجودة هنا، وليه",
    excluded_p:
      "أي صفحة \"تحميل Odin\" أو \"تحميل SP Flash Tool\" أو \"تحميل MiFlash\" هي ريباك لأداة الشركة ما نشرتهاش، مهما كان التشيكسام اللي مكتوب جنبها. الريباك ممكن يكون فيه أي حاجة، والصفحة اللي بتقدمه مش ممكن تتفحص زي صفحة الشركة. عشان كده الفهرس ده مش بيوصل لأي واحدة منهم. SamFirm وFrija وأدوات \"فتح القفل\" من نفس النوع.",
    verify_h: "إزاي تتأكد من اللي نزّلته",
    verify_p:
      "شغّل التشيكسام بنفسك قبل ما تشغّل الأداة: <code>sha256sum file.zip</code> على لينكس، و<code>shasum -a 256 file.zip</code> على ماك، و<code>Get-FileHash file.zip</code> في PowerShell. لو مش مطابق للقيمة اللي الشركة بتنشرها، متشغّلش الملف. ولو الشركة مش بتنشر حاجة، مفيش حاجة نقارن بيها، والصفحة بتقول كده بدل ما تخترع رقم.",
    warn_h: "حاجة تستاهل تعرفها قبل الفلاش",
    warn_p:
      "فتح البوت لودر بيمسح الموبايل، وباكدج الفلاش الرسمي بترجّع الموبايل لإصدار الشركة. مفيش واحدة فيهم إصلاح لعطل هاردوير، ومفيش واحدة ترجع بالفلاش تاني.",
    note_none_prefix: "",
    back: "رجوع للفهرس الكامل",
  },
  ru: {
    title: "Инструменты прошивки и ремонта: только официальные источники | Doctor Fix Pro",
    desc: "Инструменты для прошивки и ремонта Android-телефонов: что делает каждый, на чём работает, версия и контрольная сумма от производителя и ссылка на его собственную страницу. Без мирроров и перепаковок.",
    h1: "Инструменты прошивки и ремонта",
    lead: "Что делает каждый инструмент, на чём работает и где производитель его действительно публикует. У <b>{public}</b> из <b>{total}</b> есть публичная загрузка от производителя, у остальных прямо сказано, почему нет.",
    checked: "Проверено {date} по собственным страницам производителей.",
    jump: "Перейти к",
    vendor: "Производитель",
    platform: "Работает на",
    purpose: "Для чего",
    version: "Версия",
    checksum: "Контрольная сумма",
    link: "Официальный источник",
    file: "Файл",
    status_public: "Публичная загрузка",
    status_account: "Нужен аккаунт",
    status_page: "Только страница производителя",
    status_none: "Официальной загрузки нет",
    excluded_h: "Чего здесь нет и почему",
    excluded_p:
      "Любая страница «скачать Odin», «скачать SP Flash Tool» или «скачать MiFlash» — это перепаковка инструмента, который производитель не публиковал, какой бы контрольной суммой она ни хвасталась. В перепаковке может быть что угодно, и проверить её так, как проверяется страница производителя, нельзя. Поэтому каталог не ссылается ни на одну из них. SamFirm, Frija и разные «разблокировщики» — по той же причине.",
    verify_h: "Как проверить скачанное",
    verify_p:
      "Сверьте контрольную сумму сами, прежде чем запускать: <code>sha256sum file.zip</code> в Linux, <code>shasum -a 256 file.zip</code> в macOS, <code>Get-FileHash file.zip</code> в PowerShell. Если значение не совпадает с опубликованным производителем, файл запускать нельзя. Если производитель ничего не публикует, сравнивать не с чем, и страница так и говорит, а не выдумывает число.",
    warn_h: "Что стоит знать до прошивки",
    warn_p:
      "Разблокировка загрузчика стирает телефон, а официальный пакет прошивки возвращает его к сборке производителя. Ни то, ни другое не лечит аппаратную неисправность и не отменяется повторной прошивкой.",
    note_none_prefix: "",
    back: "Вернуться к полному каталогу",
  },
};

const t = (lang, key, vars) => {
  const table = STR[lang] || STR.en;
  const value = table[key] != null ? table[key] : STR.en[key];
  return vars
    ? String(value).replace(/\{(\w+)\}/g, (w, k) => (vars[k] != null ? String(vars[k]) : w))
    : value;
};

/* ------------------------------------------------------- live refresh */

/** Read the platform-tools version and checksums out of Google's manifest. */
async function refreshPlatformTools(data) {
  const entry = data.tools.find((tool) => tool.manifest === "android-platform-tools");
  if (!entry) return false;
  let xml = "";
  try {
    const res = await fetch(MANIFEST, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    xml = await res.text();
  } catch (err) {
    console.log(`tools: Google manifest not read (${err.message}); keeping the values in data/tools.json`);
    return false;
  }
  const block = xml.split('<remotePackage path="platform-tools">')[1];
  if (!block) return false;
  const head = block.slice(0, block.indexOf("</remotePackage>"));
  const version = [head.match(/<major>(\d+)<\/major>/), head.match(/<minor>(\d+)<\/minor>/), head.match(/<micro>(\d+)<\/micro>/)]
    .map((m) => (m ? m[1] : ""))
    .join(".");
  const checksums = [...head.matchAll(
    /<checksum type="(sha1|sha256)">([a-f0-9]+)<\/checksum>[\s\S]*?<url>([^<]+)<\/url>[\s\S]*?<host-os>([a-z]+)<\/host-os>/g
  )].map((m) => ({ algo: m[1].toUpperCase(), value: m[2], file: m[3], host: m[4] }));
  if (!/^\d+\.\d+\.\d+$/.test(version) || !checksums.length) return false;

  const changed =
    entry.version !== version ||
    JSON.stringify(entry.checksums.map((c) => [c.value, c.file])) !==
      JSON.stringify(checksums.map((c) => [c.value, c.file]));
  if (!changed) return false;

  entry.version = version;
  entry.checksums = checksums.map((c) => {
    const size = head.match(new RegExp(`<size>(\\d+)</size>[\\s\\S]*?<url>${c.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</url>`));
    return { algo: c.algo, value: c.value, file: c.file, ...(size ? { size: Number(size[1]) } : {}) };
  });
  data.checked = new Date().toISOString().slice(0, 10);
  console.log(`tools: platform-tools ${version} read from Google's manifest`);
  return true;
}

/* ---------------------------------------------------------------- page */

function toolCard(tool, lang) {
  const statusKey = `status_${tool.status}`;
  const platforms = (tool.platforms || []).join(", ");
  const checksum = tool.checksums && tool.checksums.length
    ? `<ul class="sums">${tool.checksums
        .map(
          (c) =>
            `<li><code>${esc(c.algo)}</code> <code class="hex">${esc(c.value)}</code> <span class="fname">${esc(c.file)}</span></li>`
        )
        .join("")}</ul>${tool.checksumNote ? `<p class="small">${esc(tool.checksumNote)}</p>` : ""}`
    : `<span class="small">${esc(tool.checksumNote || "—")}</span>`;
  const link = tool.url
    ? `<a href="${esc(tool.url)}" target="_blank" rel="noopener noreferrer">${esc(tool.urlLabel || tool.url)}</a>`
    : `<span class="small">${esc(t(lang, "status_none"))}</span>`;
  const version = tool.version
    ? `<code>${esc(tool.version)}</code>${tool.versionNote ? `<p class="small">${esc(tool.versionNote)}</p>` : ""}`
    : `<span class="small">${esc(tool.versionNote || "—")}</span>`;
  return `  <section class="card tool" id="${esc(tool.id)}">
    <h2>${esc(tool.name)} <span class="badge badge-${esc(tool.status)}">${esc(t(lang, statusKey))}</span></h2>
    <p class="who">${esc(t(lang, "vendor"))}: ${esc(tool.vendor)}${
      platforms ? ` &middot; ${esc(t(lang, "platform"))}: ${esc(platforms)}` : ""
    }</p>
    <p>${esc(tool.purpose)}</p>
    ${tool.platformsNote ? `<p class="small">${esc(tool.platformsNote)}</p>` : ""}
    <dl class="facts">
      <dt>${esc(t(lang, "version"))}</dt><dd>${version}</dd>
      <dt>${esc(t(lang, "checksum"))}</dt><dd>${checksum}</dd>
      <dt>${esc(t(lang, "link"))}</dt><dd>${link}</dd>
    </dl>
    ${tool.statusNote ? `<p class="note">${esc(tool.statusNote)}</p>` : ""}
  </section>`;
}

function pageHtml({ data, lang, up, present, generated }) {
  const tools = data.tools || [];
  const publicCount = tools.filter((tool) => tool.status === "public").length;
  const jump = `<p class="small">${esc(t(lang, "jump"))}: ${tools
    .map((tool) => `<a href="#${esc(tool.id)}">${esc(tool.name)}</a>`)
    .join(" &middot; ")}</p>`;
  const body = `${jump}
${tools.map((tool) => toolCard(tool, lang)).join("\n")}

  <h2>${esc(t(lang, "excluded_h"))}</h2>
  <p class="sub">${esc(t(lang, "excluded_p"))}</p>

  <h2>${esc(t(lang, "verify_h"))}</h2>
  <p class="sub">${t(lang, "verify_p")}</p>

  <h2>${esc(t(lang, "warn_h"))}</h2>
  <p class="sub">${esc(t(lang, "warn_p"))}</p>

  <p class="small">${esc(t(lang, "checked", { date: data.checked || generated }))}</p>`;

  return renderSectionPage({
    lang,
    page: "tools/index.html",
    up,
    present,
    title: t(lang, "title"),
    desc: t(lang, "desc"),
    h1: t(lang, "h1"),
    lead: t(lang, "lead", { public: publicCount, total: tools.length }),
    crumbs: [{ label: t(lang, "h1") }],
    body,
    generated,
  });
}

/* -------------------------------------------------------------- writing */

const TOOLS_PATH = (root) => join(root, "data", "tools.json");

export async function writeToolsPages({ root, generated = "" }) {
  let data;
  try {
    data = JSON.parse(await readFile(TOOLS_PATH(root), "utf8"));
  } catch (err) {
    console.log(`tools: data/tools.json could not be read (${err.message}); no tools page written`);
    return { pages: 0, written: 0, entries: [] };
  }
  if (await refreshPlatformTools(data)) {
    await writeFile(TOOLS_PATH(root), `${JSON.stringify(data, null, 2)}\n`);
  }
  const present = await presentSections(root);
  present.add("tools/index.html");
  const written = await writeSectionPage({
    root,
    page: "tools/index.html",
    present, langs: KEY_TWIN_LANGS,
    generated,
    render: (ctx) => pageHtml({ data, ...ctx }),
  });
  return {
    pages: 1,
    written,
    tools: (data.tools || []).length,
    checked: data.checked || generated,
    entries: sectionSitemapEntries("tools/index.html", data.checked || generated, {
      changefreq: "monthly",
      priority: "0.7",
      langs: KEY_TWIN_LANGS,
    }),
  };
}

/**
 * Sitemap rows for the tools page and its twins. The lastmod is the date the
 * entries were checked against the vendors' pages, read straight from the data
 * file, because the sitemap is written before this module runs.
 */
export function toolsSitemapEntries(root, generated = "") {
  let lastmod = generated;
  try {
    lastmod = JSON.parse(readFileSync(TOOLS_PATH(root), "utf8")).checked || generated;
  } catch {
    /* no data file: the page is not written either */
  }
  return sectionSitemapEntries("tools/index.html", lastmod, { changefreq: "monthly", priority: "0.7", langs: KEY_TWIN_LANGS });
}
