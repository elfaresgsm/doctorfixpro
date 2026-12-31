/**
 * Doctor Fix Pro - /check and /compare
 * ---------------------------------------------------------------------------
 * Both pages answer the same question from the same data: what does this index
 * actually hold for one phone, and is anyone still building for it?
 *
 *   data/devices.json   one compact record per codename: its name, its newest
 *                       build, whether stock firmware exists, and one entry per
 *                       family with that family's newest build date. Written on
 *                       every run, so both pages follow the index.
 *   check/index.html    pick or type a model, see the newest build across
 *                       families, which families are still building for it,
 *                       the last build date, and whether it is stock-only
 *   compare.html        two models side by side on the same four facts
 *
 * Both are client-side: the pages ship with no server work, load one small
 * JSON, and do the lookup in the browser. The JSON is a tuple format rather
 * than objects, which keeps it small enough to load in one request.
 *
 * Nothing is inferred. "Still building" is a build dated in the last 180 days,
 * and a device with no build in that window says so.
 *
 * Node 20+, no dependencies.
 */

import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { slugify } from "./device-pages.mjs";
import { esc, presentSections, renderSectionPage, sectionSitemapEntries, upFor, writeSectionPage } from "./section-chrome.mjs";
import { KEY_TWIN_LANGS } from "./locales.mjs";

const STOCK = "Stock firmware";
const PACKAGES = new Set(["GApps", "Magisk"]);
export const STILL_DAYS = 180;
export const DATA_FILE = "data/devices.json";

/* ---------------------------------------------------------------- data */

/**
 * One record per codename across every family that ships device builds.
 * `st`: 0 no stock firmware, 1 stock and custom builds, 2 stock only.
 */
export function deviceIndex(rows, sections = [], generated = "") {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(generated)) ? generated : new Date().toISOString().slice(0, 10);
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - STILL_DAYS * 86400000).toISOString().slice(0, 10);
  const order = new Map(sections.map((s, i) => [s.name, i]));
  const familyNames = [
    ...new Set(rows.map((r) => String(r.f || "")).filter((f) => f && f !== STOCK && !PACKAGES.has(f))),
  ];
  familyNames.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99) || a.localeCompare(b));
  const families = familyNames.map((name) => ({ s: slugify(name), n: name }));
  const index = new Map(families.map((f, i) => [f.n, i]));

  const byCode = new Map();
  for (const row of rows) {
    const code = String(row.c || "").trim();
    if (!code) continue;
    const family = String(row.f || "");
    if (!family || PACKAGES.has(family)) continue;
    const key = code.toLowerCase();
    if (!byCode.has(key)) byCode.set(key, { code, name: "", newest: "", stock: false, roms: new Map(), aka: new Set() });
    const dev = byCode.get(key);
    const name = String(row.d || "").trim();
    // Prefer a real marketing name over a bare codename.
    if (name && (!dev.name || dev.name.toLowerCase() === dev.code.toLowerCase())) dev.name = name;
    if (family === STOCK) {
      dev.stock = true;
      // A model code is what people type, and the index keys on the codename.
      // Samsung's own record page carries the model code in its URL, so take it
      // from there rather than guessing it out of a firmware version string.
      const doc = /doc\.samsungmobile\.com\/([A-Za-z0-9-]+)\//.exec(String(row.u || ""));
      if (doc) dev.aka.add(doc[1].toUpperCase());
      const prefix = /^(SM-[A-Za-z0-9]{3,8})/.exec(String(row.v || ""));
      if (prefix) dev.aka.add(prefix[1].toUpperCase());
    } else {
      const seen = dev.roms.get(family);
      if (!seen || String(row.b || "") > seen.date) {
        dev.roms.set(family, { date: String(row.b || ""), version: String(row.v || "") });
      }
    }
    if (String(row.b || "") > dev.newest) dev.newest = String(row.b || "");
  }

  const devices = [...byCode.values()]
    .map((dev) => {
      const fams = [...dev.roms.entries()]
        .map(([name, info]) => [index.get(name), info.date])
        .filter(([i]) => i != null)
        .sort((a, b) => String(b[1]).localeCompare(String(a[1])));
      const st = dev.stock ? (fams.length ? 1 : 2) : 0;
      const name = dev.name && dev.name !== dev.code ? dev.name : dev.code;
      const slug = slugify(dev.code.toLowerCase());
      const aka = [...dev.aka].filter(Boolean);
      // A stock-only model has no families and no device page, so it needs
      // three fields, not six. It keeps its name so the search still finds it,
      // and any model code the vendor publishes for it as a fourth field.
      if (st === 2) return aka.length ? [slug, name, dev.newest, aka] : [slug, name, dev.newest];
      return aka.length ? [slug, name, dev.code, dev.newest, st, fams, aka] : [slug, name, dev.code, dev.newest, st, fams];
    })
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])));

  return { generated: today, still: STILL_DAYS, cutoff, families, devices };
}

export async function writeDeviceIndex({ root, rows, sections = [], generated = "" }) {
  const data = deviceIndex(rows, sections, generated);
  const json = JSON.stringify(data);
  // Gzipped and base64 encoded, the same shape as data/build-data.b64: the page
  // unzips it in the browser with DecompressionStream, so one request carries
  // the whole list at a fraction of the size.
  await writeFile(join(root, DATA_FILE), json);
  return { devices: data.devices.length, families: data.families.length, bytes: json.length, data };
}

/* -------------------------------------------------------------- strings */

const STR = {
  en: {
    check_title: "Is my phone still getting updates? | Doctor Fix Pro",
    check_desc: "Pick a phone and see the newest build in this index, which families still build for it, the date of its last build, and whether stock firmware exists.",
    check_h1: "Is my phone still getting updates?",
    check_lead: "Pick a model or type its name or codename. The answer comes from the same rows as the index: <b>{devices}</b> devices across <b>{families}</b> families, rebuilt every day.",
    check_label: "Model or codename",
    check_placeholder: "Start typing: Pixel 9, a73xq, SM-A736B...",
    check_go: "Check",
    check_empty: "Type a model name, a codename or a model code above, or pick one from the list.",
    check_hint: "Nothing is sent anywhere: the list is one small file this page loads once.",
    result_none: "No device by that name in this index. Try the model name, the codename, or the model code.",
    result_newest: "Newest build in the index",
    result_last: "Last build date",
    result_families: "Families still building",
    result_still_none: "None. No family in this index has published a build for this device in the last {days} days.",
    result_all_families: "Every family in the index for this device",
    result_stock_yes: "Stock firmware: yes, this model has a stock row in the archive.",
    result_stock_no: "Stock firmware: no stock row in this index for this device.",
    result_stock_only: "Stock only: the index has no custom ROM for this device, only stock firmware.",
    result_roms_only: "No stock row: the index has custom builds but no stock firmware for this device.",
    result_device_page: "Full build list on the device page",
    result_family_page: "Family page",
    days: "{n} days ago",
    never: "no dated build",
    compare_title: "Compare two phones: builds, families and stock firmware | Doctor Fix Pro",
    compare_desc: "Two Android models side by side: which still gets builds, how many families build for each, and whether stock firmware exists.",
    compare_h1: "Compare two phones",
    compare_lead: "The same four facts for two models, from the same rows as the index. Useful when you are choosing between two phones that both look supported.",
    compare_a: "First model",
    compare_b: "Second model",
    row_newest: "Newest build",
    row_families: "Families still building (last {days} days)",
    row_total: "Families in the index",
    row_stock: "Stock firmware in the archive",
    row_stock_only: "Custom builds exist",
    yes: "Yes",
    no: "No",
    none: "None",
    shared: "Families building for both",
    pick_two: "Pick two models to compare them.",
    devices_note: "The list holds {devices} devices, including the stock-only models from the firmware archive. A stock-only model has no custom builds and no device page, so it shows its stock row only.",
    page_of: "Device page",
  },
  ar: {
    check_title: "موبايلك لسه بياخد تحديثات؟ | Doctor Fix Pro",
    check_desc: "اختار موبايل وشوف أحدث إصدار في الفهرس، وأنهي عائلات لسه بتعمل له إصدارات، وتاريخ آخر إصدار، وهل ليه فيرموير رسمي.",
    check_h1: "موبايلك لسه بياخد تحديثات؟",
    check_lead: "اختار موديل أو اكتب اسمه أو الكودنايم. الإجابة من نفس صفوف الفهرس: <b>{devices}</b> جهاز في <b>{families}</b> عائلة، وبتتبني كل يوم.",
    check_label: "الموديل أو الكودنايم",
    check_placeholder: "ابدأ تكتب: Pixel 9 أو a73xq أو SM-A736B...",
    check_go: "افحص",
    check_empty: "اكتب اسم الموديل أو الكودنايم أو كود الموديل فوق، أو اختار من اللستة.",
    check_hint: "مفيش حاجة بتتبعت لأي مكان: اللستة ملف صغير الصفحة بتحمّله مرة واحدة.",
    result_none: "مفيش جهاز بالاسم ده في الفهرس. جرّب اسم الموديل أو الكودنايم أو كود الموديل.",
    result_newest: "أحدث إصدار في الفهرس",
    result_last: "تاريخ آخر إصدار",
    result_families: "عائلات لسه بتعمل إصدارات",
    result_still_none: "مفيش. مفيش عائلة في الفهرس عملت إصدار للجهاز ده في آخر {days} يوم.",
    result_all_families: "كل العائلات في الفهرس للجهاز ده",
    result_stock_yes: "الفيرموير الرسمي: أيوه، الموديل ده ليه صف في الأرشيف.",
    result_stock_no: "الفيرموير الرسمي: مفيش صف للجهاز ده في الفهرس.",
    result_stock_only: "فيرموير رسمي بس: مفيش روم مخصص للجهاز ده في الفهرس، فيرموير رسمي بس.",
    result_roms_only: "مفيش صف فيرموير رسمي: الفهرس فيه إصدارات مخصصة بس من غير فيرموير رسمي.",
    result_device_page: "كل الإصدارات في صفحة الجهاز",
    result_family_page: "صفحة العائلة",
    days: "من {n} يوم",
    never: "مفيش إصدار بتاريخ",
    compare_title: "قارن موبايلين: الإصدارات والعائلات والفيرموير الرسمي | Doctor Fix Pro",
    compare_desc: "موديلين أندرويد جنب بعض: مين لسه بياخد إصدارات، وكام عائلة بتعمل له، وهل ليه فيرموير رسمي.",
    compare_h1: "قارن موبايلين",
    compare_lead: "نفس الأربع حقائق لموديلين، من نفس صفوف الفهرس. مفيدة لما تختار بين موبايلين شكلهم الاتنين مدعومين.",
    compare_a: "الموديل الأول",
    compare_b: "الموديل التاني",
    row_newest: "أحدث إصدار",
    row_families: "عائلات لسه بتعمل إصدارات (آخر {days} يوم)",
    row_total: "عائلات في الفهرس",
    row_stock: "فيرموير رسمي في الأرشيف",
    row_stock_only: "فيه إصدارات مخصصة",
    yes: "أيوه",
    no: "لأ",
    none: "مفيش",
    shared: "عائلات بتعمل إصدارات للاتنين",
    pick_two: "اختار موديلين عشان تقارنهم.",
    devices_note: "اللستة فيها {devices} جهاز، ومنهم موديلات الفيرموير الرسمي بس. الموديل ده مفيش له إصدارات مخصصة ولا صفحة جهاز، فبيتعرض صف الفيرموير الرسمي بس.",
    page_of: "صفحة الجهاز",
  },
  ru: {
    check_title: "Мой телефон ещё получает обновления? | Doctor Fix Pro",
    check_desc: "Выберите телефон и увидите новую сборку в каталоге, какие семейства ещё собирают для него, дату последней сборки и есть ли стоковая прошивка.",
    check_h1: "Мой телефон ещё получает обновления?",
    check_lead: "Выберите модель или введите название либо кодовое имя. Ответ из тех же строк, что и каталог: <b>{devices}</b> устройств в <b>{families}</b> семействах, пересобирается каждый день.",
    check_label: "Модель или кодовое имя",
    check_placeholder: "Начните вводить: Pixel 9, a73xq, SM-A736B...",
    check_go: "Проверить",
    check_empty: "Введите название модели, кодовое имя или код модели выше либо выберите из списка.",
    check_hint: "Ничего никуда не отправляется: список — один небольшой файл, который страница загружает один раз.",
    result_none: "Устройства с таким названием в каталоге нет. Попробуйте название модели, кодовое имя или код модели.",
    result_newest: "Новая сборка в каталоге",
    result_last: "Дата последней сборки",
    result_families: "Семейства, которые ещё собирают",
    result_still_none: "Ни одного. Ни одно семейство каталога не выпускало сборку для этого устройства за последние {days} дней.",
    result_all_families: "Все семейства каталога для этого устройства",
    result_stock_yes: "Стоковая прошивка: да, у этой модели есть строка в архиве.",
    result_stock_no: "Стоковая прошивка: строки для этого устройства в каталоге нет.",
    result_stock_only: "Только сток: кастомных ROM для этого устройства в каталоге нет, только стоковая прошивка.",
    result_roms_only: "Без стока: в каталоге есть кастомные сборки, но нет стоковой прошивки.",
    result_device_page: "Полный список сборок на странице устройства",
    result_family_page: "Страница семейства",
    days: "{n} дней назад",
    never: "нет сборки с датой",
    compare_title: "Сравнить два телефона: сборки, семейства и стоковые прошивки | Doctor Fix Pro",
    compare_desc: "Две модели Android рядом: какая ещё получает сборки, сколько семейств собирают для каждой и есть ли стоковая прошивка.",
    compare_h1: "Сравнить два телефона",
    compare_lead: "Одни и те же четыре факта для двух моделей, из тех же строк, что и каталог. Полезно, когда выбираете между двумя телефонами, которые оба выглядят поддерживаемыми.",
    compare_a: "Первая модель",
    compare_b: "Вторая модель",
    row_newest: "Новая сборка",
    row_families: "Семейства, которые ещё собирают (последние {days} дней)",
    row_total: "Семейств в каталоге",
    row_stock: "Стоковая прошивка в архиве",
    row_stock_only: "Есть кастомные сборки",
    yes: "Да",
    no: "Нет",
    none: "Нет ни одного",
    shared: "Семейства, собирающие для обоих",
    pick_two: "Выберите две модели для сравнения.",
    devices_note: "В списке {devices} устройств, включая модели только со стоковой прошивкой. У такой модели нет кастомных сборок и страницы устройства, поэтому показывается только стоковая строка.",
    page_of: "Страница устройства",
  },
};

const t = (lang, key, vars) => {
  const table = STR[lang] || STR.en;
  const value = table[key] != null ? table[key] : STR.en[key];
  return vars ? String(value).replace(/\{(\w+)\}/g, (w, k) => (vars[k] != null ? String(vars[k]) : w)) : value;
};

/* --------------------------------------------------------------- script */

/**
 * The lookup, shared by both pages. It reads the same tuple format the build
 * writes, so there is one parser, not two.
 */
const SCRIPT = `<script>
(function () {
  var el = document.getElementById("dfp-data");
  if (!el) return;
  var DATA = null;
  function unpack(b64) {
    var bin = atob(b64.replace(/\s+/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  function load(cb) {
    if (DATA) return cb(DATA);
    if (typeof DecompressionStream === "undefined") {
      var box = document.getElementById("dfp-out");
      if (box) box.textContent = "This browser is too old to unzip the device list. Use a current Chrome, Firefox or Safari.";
      return;
    }
    fetch(el.getAttribute("data-src")).then(function (r) { return r.json(); }).then(function (d) {
      DATA = d; cb(d);
    }).catch(function () {
      var out = document.getElementById("dfp-out");
      if (out) out.textContent = "The device list could not be loaded. Reload the page to try again.";
    });
  }
  function fmtDate(s) { return s || "—"; }
  function stillSet(d) {
    var cutoff = new Date(Date.parse(d.generated + "T00:00:00Z") - d.still * 86400000).toISOString().slice(0, 10);
    return cutoff;
  }
  window.dfpLoad = load;
  window.dfpStill = stillSet;
  window.dfpFmt = fmtDate;
})();
</script>`;

const CHECK_SCRIPT = `<script>
(function () {
  var input = document.getElementById("dfp-q");
  var list = document.getElementById("dfp-list");
  var out = document.getElementById("dfp-out");
  if (!input || !out) return;
  var DATA = null, FAMS = [], STILL = 180, CUTOFF = "";
  var T = JSON.parse(document.getElementById("dfp-strings").textContent);
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }
  // A stock-only record is [slug, name, date, aka?]; every other record is
  // [slug, name, code, date, st, fams, aka?]. aka holds model codes.
  function aka(d) {
    if (d.length === 4 && Object.prototype.toString.call(d[3]) === "[object Array]") return d[3];
    if (d.length === 7) return d[6] || [];
    return [];
  }
  function hit(d, n) {
    if (norm(d[0]) === n || norm(d[1]) === n || norm(d[2] || "") === n) return true;
    var codes = aka(d);
    for (var k = 0; k < codes.length; k++) if (norm(codes[k]) === n) return true;
    return false;
  }
  function part(d, n) {
    if (norm(d[1]).indexOf(n) !== -1 || norm(d[2] || "").indexOf(n) !== -1) return true;
    var codes = aka(d);
    for (var k = 0; k < codes.length; k++) if (norm(codes[k]).indexOf(n) !== -1) return true;
    return false;
  }
  function find(q) {
    var n = norm(q);
    if (!n) return null;
    for (var i = 0; i < DATA.devices.length; i++) if (hit(DATA.devices[i], n)) return DATA.devices[i];
    for (var j = 0; j < DATA.devices.length; j++) if (part(DATA.devices[j], n)) return DATA.devices[j];
    return null;
  }
  function stillList(d) { return d[5].filter(function (f) { return String(f[1]) >= CUTOFF; }); }
  function render(d) {
    if (!d) { out.innerHTML = '<p class="note">' + T.none + '</p>'; return; }
    var still = stillList(d);
    var fams = d[5] || [];
    var newestFam = fams[0] ? FAMS[fams[0][0]] : null;
    var rows = [];
    rows.push('<tr><th scope="row">' + T.newest + '</th><td>' + (newestFam ? '<a href="../roms/' + newestFam.s + '.html">' + newestFam.n + '</a> ' : '') + fmt(d[3]) + '</td></tr>');
    rows.push('<tr><th scope="row">' + T.last + '</th><td>' + fmt(d[3]) + '</td></tr>');
    rows.push('<tr><th scope="row">' + T.families + '</th><td>' + (still.length
      ? still.map(function (f) { return '<a href="../roms/' + FAMS[f[0]].s + '.html">' + FAMS[f[0]].n + '</a> <span class="small">' + fmt(f[1]) + '</span>'; }).join('<br>')
      : '<span class="small">' + T.none_still + '</span>') + '</td></tr>');
    rows.push('<tr><th scope="row">' + T.all_families + '</th><td>' + (fams.length
      ? fams.map(function (f) { return '<a href="../roms/' + FAMS[f[0]].s + '.html">' + FAMS[f[0]].n + '</a> <span class="small">' + fmt(f[1]) + '</span>'; }).join('<br>')
      : '<span class="small">—</span>') + '</td></tr>');
    var stockLine = d[4] === 2 ? T.stock_only : (d[4] === 1 ? T.stock_yes : (fams.length ? T.roms_only : T.stock_no));
    rows.push('<tr><th scope="row">' + T.stock_label + '</th><td>' + stockLine + '</td></tr>');
    var link = d[4] === 2
      ? ''
      : '<p class="sub"><a href="../device/' + d[0] + '.html">' + T.device_page + '</a></p>';
    var codes = aka(d);
    out.innerHTML = '<div class="card"><h2>' + d[1] + (d[2] && d[2] !== d[1] ? ' <span class="small">' + d[2] + '</span>' : '') +
      (codes.length ? ' <span class="small">' + codes.join(", ") + '</span>' : '') + '</h2>' +
      '<table class="tbl facts"><tbody>' + rows.join('') + '</tbody></table>' + link + '</div>';
  }
  function fmt(s) { return s || T.never; }
  window.dfpLoad(function (data) {
    DATA = data; FAMS = data.families; STILL = data.still;
    CUTOFF = new Date(Date.parse(data.generated + "T00:00:00Z") - data.still * 86400000).toISOString().slice(0, 10);
    T.none_still = T.none_still.replace("{days}", data.still);
    if (list) {
      var html = '';
      for (var i = 0; i < data.devices.length; i++) {
        var d = data.devices[i];
      html += '<option value="' + d[1] + (d[2] && d[2] !== d[1] ? ' (' + d[2] + ')' : '') + '"></option>';
      }
      list.innerHTML = html;
    }
    input.addEventListener("input", function () { render(find(input.value)); });
    var form = document.getElementById("dfp-form");
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); render(find(input.value)); });
    var q = new URLSearchParams(location.search).get("q");
    if (q) { input.value = q; render(find(q)); }
  });
})();
</script>`;

const COMPARE_SCRIPT = `<script>
(function () {
  var a = document.getElementById("dfp-a");
  var b = document.getElementById("dfp-b");
  var out = document.getElementById("dfp-out");
  if (!a || !b || !out) return;
  var DATA = null, FAMS = [], CUTOFF = "";
  var T = JSON.parse(document.getElementById("dfp-strings").textContent);
  function bySlug(s) {
    for (var i = 0; i < DATA.devices.length; i++) if (DATA.devices[i][0] === s) return DATA.devices[i];
    return null;
  }
  function still(d) { return d[5].filter(function (f) { return String(f[1]) >= CUTOFF; }); }
  function cell(d, kind) {
    if (!d) return "—";
    if (kind === "newest") {
      var f = d[5][0] ? FAMS[d[5][0][0]] : null;
      return (f ? '<a href="roms/' + f.s + '.html">' + f.n + '</a> ' : '') + (d[3] || T.no_date);
    }
    if (kind === "still") {
      var s = still(d);
      return s.length ? s.map(function (x) { return FAMS[x[0]].n; }).join(", ") : T.none;
    }
    if (kind === "total") return d[5].length;
    if (kind === "stock") return d[4] === 0 ? T.no : T.yes;
    if (kind === "roms") return d[5].length ? T.yes : T.no;
    return "";
  }
  function render() {
    var A = bySlug(a.value), B = bySlug(b.value);
    if (!A || !B) { out.innerHTML = '<p class="note">' + T.pick + '</p>'; return; }
    var shared = A[5].filter(function (x) {
      return String(x[1]) >= CUTOFF && B[5].some(function (y) { return y[0] === x[0] && String(y[1]) >= CUTOFF; });
    }).map(function (x) { return '<a href="roms/' + FAMS[x[0]].s + '.html">' + FAMS[x[0]].n + '</a>'; });
    var rows = [
      ["newest", T.newest], ["still", T.still], ["total", T.total], ["stock", T.stock], ["roms", T.roms]
    ].map(function (r) {
      return '<tr><th scope="row">' + r[1] + '</th><td>' + cell(A, r[0]) + '</td><td>' + cell(B, r[0]) + '</td></tr>';
    }).join('');
    out.innerHTML = '<div class="card tblwrap"><table class="tbl"><thead><tr><th></th><th>' + A[1] +
      '<br><span class="small">' + A[2] + '</span></th><th>' + B[1] + '<br><span class="small">' + B[2] +
      '</span></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sub">' + T.shared + ': ' + (shared.length ? shared.join(", ") : T.none) + '</p>';
  }
  window.dfpLoad(function (data) {
    DATA = data; FAMS = data.families;
    CUTOFF = new Date(Date.parse(data.generated + "T00:00:00Z") - data.still * 86400000).toISOString().slice(0, 10);
    var html = '';
    for (var i = 0; i < data.devices.length; i++) {
      var d = data.devices[i];
      if (!d[5] || !d[5].length) continue; // stock only: nothing to compare
      html += '<option value="' + d[0] + '">' + d[1] + (d[2] && d[2] !== d[1] ? ' (' + d[2] + ')' : '') + '</option>';
    }
    a.innerHTML = html; b.innerHTML = html;
    a.selectedIndex = 0; b.selectedIndex = Math.min(1, data.devices.length - 1);
    a.addEventListener("change", render); b.addEventListener("change", render);
    render();
  });
})();
</script>`;

/* ---------------------------------------------------------------- pages */

const PAGE_CSS = `<style>
  .dfp-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 var(--s4)}
  .dfp-form input,.dfp-form select{height:40px;padding:0 12px;border:1px solid var(--line-2);border-radius:var(--r-sm);
    background:var(--card);color:var(--ink);font:inherit;font-size:var(--t-14);min-width:220px;max-width:100%}
  .dfp-form input{flex:1 1 320px}
  .dfp-form button{height:40px;padding:0 16px;border:1px solid var(--accent-line);border-radius:var(--r-sm);
    background:var(--accent-tint);color:var(--ink);font:inherit;font-weight:650;cursor:pointer}
  .tbl.facts tbody th{width:40%;text-align:start;font-size:var(--t-12);color:var(--muted);font-weight:600}
  @media(max-width:620px){ .tbl.facts tbody th{width:auto;display:block;padding:0} .tbl.facts tbody td{display:block} }
  .small{font-size:var(--t-12);color:var(--muted)}
  .tbl thead th{text-transform:none;letter-spacing:0;font-size:var(--t-12)}
</style>`;

function checkPage({ lang, up, present, generated, data }) {
  const strings = {
    none: t(lang, "result_none"),
    newest: t(lang, "result_newest"),
    last: t(lang, "result_last"),
    families: t(lang, "result_families"),
    none_still: t(lang, "result_still_none"),
    all_families: t(lang, "result_all_families"),
    stock_label: t(lang, "row_stock"),
    stock: t(lang, "result_stock_yes"),
    stock_only: t(lang, "result_stock_only"),
    stock_yes: t(lang, "result_stock_yes"),
    roms_only: t(lang, "result_roms_only"),
    stock_no: t(lang, "result_stock_no"),
    device_page: t(lang, "result_device_page"),
    never: t(lang, "never"),
  };
  const body = `  <form class="dfp-form" id="dfp-form" role="search" onsubmit="return false">
    <label class="small" for="dfp-q" style="flex-basis:100%">${esc(t(lang, "check_label"))}</label>
    <input id="dfp-q" type="search" list="dfp-list" autocomplete="off" placeholder="${esc(t(lang, "check_placeholder"))}">
    <datalist id="dfp-list"></datalist>
    <button type="submit">${esc(t(lang, "check_go"))}</button>
  </form>
  <p class="small">${esc(t(lang, "check_hint"))}</p>
  <div id="dfp-out" aria-live="polite"><p class="sub">${esc(t(lang, "check_empty"))}</p></div>
  <p class="small">${esc(t(lang, "devices_note", { devices: data.devices.length }))}</p>
  <div id="dfp-data" data-src="${esc(up)}data/devices.json" hidden></div>
  <script type="application/json" id="dfp-strings">${JSON.stringify(strings).replace(/</g, "\\u003c")}</script>
${SCRIPT}
${CHECK_SCRIPT}
${PAGE_CSS}`;

  return renderSectionPage({
    lang,
    page: "check/index.html",
    up,
    present, langs: KEY_TWIN_LANGS,
    title: t(lang, "check_title"),
    desc: t(lang, "check_desc"),
    h1: t(lang, "check_h1"),
    lead: t(lang, "check_lead", { devices: data.devices.length, families: data.families.length }),
    crumbs: [{ label: t(lang, "check_h1") }],
    body,
    generated,
  });
}

function comparePage({ lang, up, present, generated, data }) {
  const strings = {
    pick: t(lang, "pick_two"),
    newest: t(lang, "row_newest"),
    still: t(lang, "row_families", { days: data.still }),
    total: t(lang, "row_total"),
    stock: t(lang, "row_stock"),
    roms: t(lang, "row_stock_only"),
    yes: t(lang, "yes"),
    no: t(lang, "no"),
    shared: t(lang, "shared"),
    none: t(lang, "none"),
    no_date: t(lang, "never"),
  };
  const body = `  <div class="dfp-form">
    <label class="small" for="dfp-a" style="flex-basis:100%">${esc(t(lang, "compare_a"))} / ${esc(t(lang, "compare_b"))}</label>
    <select id="dfp-a" aria-label="${esc(t(lang, "compare_a"))}"></select>
    <select id="dfp-b" aria-label="${esc(t(lang, "compare_b"))}"></select>
  </div>
  <div id="dfp-out" aria-live="polite"></div>
  <p class="small">${esc(t(lang, "devices_note", { devices: data.devices.length }))}</p>
  <div id="dfp-data" data-src="${esc(up)}data/devices.json" hidden></div>
  <script type="application/json" id="dfp-strings">${JSON.stringify(strings).replace(/</g, "\\u003c")}</script>
${SCRIPT}
${COMPARE_SCRIPT}
${PAGE_CSS}`;

  return renderSectionPage({
    lang,
    page: "compare.html",
    up,
    present, langs: KEY_TWIN_LANGS,
    title: t(lang, "compare_title"),
    desc: t(lang, "compare_desc"),
    h1: t(lang, "compare_h1"),
    lead: t(lang, "compare_lead"),
    crumbs: [{ label: t(lang, "compare_h1") }],
    body,
    generated,
  });
}

/* -------------------------------------------------------------- writing */

export async function writeSupportPages({ root, rows, sections = [], generated = "" }) {
  const index = await writeDeviceIndex({ root, rows, sections, generated });
  const present = await presentSections(root);
  present.add("check/index.html");
  present.add("compare.html");
  let written = 0;
  written += await writeSectionPage({
    root,
    page: "check/index.html",
    present, langs: KEY_TWIN_LANGS,
    generated,
    render: (ctx) => checkPage({ ...ctx, data: index.data }),
  });
  written += await writeSectionPage({
    root,
    page: "compare.html",
    present, langs: KEY_TWIN_LANGS,
    generated,
    render: (ctx) => comparePage({ ...ctx, data: index.data }),
  });
  return {
    pages: 2,
    written,
    devices: index.devices,
    families: index.families,
    bytes: index.bytes,
    entries: supportSitemapEntries(generated),
  };
}

/** Sitemap rows for /check/ and /compare and their twins. */
export function supportSitemapEntries(generated = "") {
  return [
    ...sectionSitemapEntries("check/index.html", generated, { changefreq: "weekly", priority: "0.8", langs: KEY_TWIN_LANGS }),
    ...sectionSitemapEntries("compare.html", generated, { changefreq: "weekly", priority: "0.7", langs: KEY_TWIN_LANGS }),
  ];
}
