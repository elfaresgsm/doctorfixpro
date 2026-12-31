/**
 * Doctor Fix Pro - "which device is mine?"
 * ---------------------------------------------------------------------------
 * One page where someone types a marketing name, a codename or a model code
 * and gets the device back: its codename, the ROM families that build for it,
 * the date of the newest build in each, whether there is stock firmware, and a
 * link to its device page.
 *
 * The page reads data/devices.json, the same file the check page reads and the
 * same rows the device pages are built from, so it cannot drift from them. It
 * is a client-side search: nothing is generated per device here, and the page
 * works the moment the data file loads.
 *
 * Three languages, the same hreflang pairing the rest of the site uses.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { esc, presentSections, renderSectionPage, sectionSitemapEntries, writeSectionPage } from "./section-chrome.mjs";
import { KEY_TWIN_LANGS } from "./locales.mjs";

export const PAGE = "lookup/index.html";
export const DATA_FILE = "data/devices.json";

const STR = {
  en: {
    title: "Which device is mine? Model name, codename or model code",
    desc: "Type a phone's marketing name, its codename or its model code and get the exact device: the ROM families that build for it, the newest build in each, and whether stock firmware exists.",
    h1: "Which device is mine?",
    lead: "Type the name on the box, the codename, or the model code. <b>{devices}</b> devices, the same list the device pages are built from.",
    ph: "Redmi Note 10 Pro, sweet, M2101K6G, a52…",
    btn: "Find it",
    hint: "Spaces, capitals and dashes do not matter. If several devices match, you get the list and pick.",
    covers: "It matches marketing names, codenames, and the model codes the index holds (Samsung's own model codes today). Xiaomi model codes are not in the index yet, so a code like M2101K6G will not find anything.",
    none: "Nothing in the index matches that. Try fewer letters, or the codename instead of the model code.",
    one: "One match.",
    many: "Several devices match. Pick the one you mean.",
    families: "ROM families",
    stock_yes: "Stock firmware: yes, in the firmware archive",
    stock_no: "Stock firmware: none in the index for this model",
    page: "Open the device page",
    no_page: "This model has no device page: the index holds its stock firmware only.",
    newest: "Newest build",
    none_builds: "No custom builds in the index",
    loading: "Loading the device list…",
    failed: "Could not load the device list. Reload the page.",
    updated: "Device list generated {date}.",
    crumb: "Which device is mine?",
    firmware: "Firmware archive",
  },
  ar: {
    title: "اعرف موديل جهازك: الاسم أو الكودنايم أو كود الموديل",
    desc: "اكتب اسم الموبايل أو الكودنايم أو كود الموديل، وهيطلعلك الجهاز بالظبط: العائلات اللي بتبني له، وأحدث إصدار في كل عائلة، وهل له فيرموير رسمي.",
    h1: "اعرف موديل جهازك",
    lead: "اكتب الاسم اللي على العلبة، أو الكودنايم، أو كود الموديل. <b>{devices}</b> جهاز، نفس اللستة اللي صفحات الأجهزة بتتبني منها.",
    ph: "Redmi Note 10 Pro أو sweet أو M2101K6G أو a52…",
    btn: "دوّر",
    hint: "المسافات والحروف الكبيرة والشرطات مش مهمة. لو فيه أكتر من جهاز مطابق هتظهرلك اللستة وتختار منها.",
    covers: "بيدوّر بالاسم التجاري والكودنايم وأكواد الموديل الموجودة في الفهرس (أكواد سامسونج حاليًا). أكواد شاومي مش موجودة في الفهرس لسه، فكود زي M2101K6G مش هيلاقي حاجة.",
    none: "مفيش حاجة في الفهرس مطابقة للكلام ده. جرّب حروف أقل، أو الكودنايم بدل كود الموديل.",
    one: "نتيجة واحدة.",
    many: "فيه أكتر من جهاز مطابق. اختار اللي تقصده.",
    families: "عائلات الرومات",
    stock_yes: "الفيرموير الرسمي: موجود في أرشيف الفيرموير",
    stock_no: "الفيرموير الرسمي: مش موجود في الفهرس للموديل ده",
    page: "افتح صفحة الجهاز",
    no_page: "الموديل ده ملهوش صفحة جهاز: الفهرس فيه فيرمويره الرسمي بس.",
    newest: "أحدث إصدار",
    none_builds: "مفيش إصدارات مخصصة في الفهرس",
    loading: "بنجيب لستة الأجهزة…",
    failed: "مش قادرين نجيب لستة الأجهزة. اعمل تحديث للصفحة.",
    updated: "لستة الأجهزة اتبنت في {date}.",
    crumb: "اعرف موديل جهازك",
    firmware: "أرشيف الفيرموير",
  },
  ru: {
    title: "Какое у меня устройство: название, кодовое имя или код модели",
    desc: "Введите название телефона, кодовое имя или код модели и получите точное устройство: какие семейства ROM для него собирают, свежая сборка в каждом и есть ли стоковая прошивка.",
    h1: "Какое у меня устройство?",
    lead: "Введите название с коробки, кодовое имя или код модели. <b>{devices}</b> устройств, тот же список, из которого построены страницы устройств.",
    ph: "Redmi Note 10 Pro, sweet, M2101K6G, a52…",
    btn: "Найти",
    hint: "Пробелы, регистр и дефисы не важны. Если подходит несколько устройств, вы получите список и выберете нужное.",
    covers: "Ищет по названию, кодовому имени и тем кодам моделей, что есть в каталоге (сегодня это коды Samsung). Кодов моделей Xiaomi в каталоге пока нет, поэтому код вроде M2101K6G ничего не найдёт.",
    none: "В каталоге нет совпадений. Попробуйте меньше букв или кодовое имя вместо кода модели.",
    one: "Одно совпадение.",
    many: "Подходит несколько устройств. Выберите нужное.",
    families: "Семейства ROM",
    stock_yes: "Стоковая прошивка: есть в архиве прошивок",
    stock_no: "Стоковой прошивки для этой модели в каталоге нет",
    page: "Открыть страницу устройства",
    no_page: "У этой модели нет страницы устройства: в каталоге только её стоковая прошивка.",
    newest: "Свежая сборка",
    none_builds: "Своих сборок в каталоге нет",
    loading: "Загружаем список устройств…",
    failed: "Не удалось загрузить список устройств. Обновите страницу.",
    updated: "Список устройств собран {date}.",
    crumb: "Какое у меня устройство?",
    firmware: "Архив прошивок",
  },
  /* es, pt, id: strings go here when the translation pass starts; a missing
     key falls back to English, never to a blank label. */
  es: {},
  pt: {},
  id: {},
};

const css = `<style>
  .lk-form{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 var(--s3)}
  .lk-form input{flex:1 1 260px;min-width:0;height:44px;padding:0 14px;border:1px solid var(--line-2);border-radius:var(--r-sm);
    background:var(--card);color:var(--ink);font:inherit;font-size:var(--t-14)}
  .lk-form input:focus{outline:2px solid var(--accent-line);outline-offset:1px}
  .lk-form button{height:44px;padding:0 18px;border:1px solid var(--accent-d);border-radius:var(--r-sm);cursor:pointer;
    background:linear-gradient(180deg,#2aa9bd,var(--accent-d));color:#f7fdff;font:inherit;font-weight:700}
  .lk-hint{color:var(--muted);font-size:var(--t-13);margin:0 0 var(--s4)}
  .lk-state{color:var(--muted);font-size:var(--t-13);margin:var(--s4) 0}
  .lk-card{border:1px solid var(--line);border-radius:var(--r-lg);background:var(--card);padding:var(--s4);margin:var(--s3) 0}
  .lk-card h2{margin:0 0 2px;font-size:var(--t-20)}
  .lk-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--accent-fg);font-size:var(--t-14)}
  .lk-list{list-style:none;padding:0;margin:var(--s3) 0;display:grid;gap:6px}
  .lk-list a{display:flex;justify-content:space-between;gap:10px;padding:9px 12px;border:1px solid var(--line);
    border-radius:var(--r-sm);text-decoration:none;background:var(--card)}
  .lk-list a:hover{border-color:var(--accent-line)}
  .lk-list .c{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);font-size:var(--t-12)}
  .lk-fam{display:grid;gap:4px;margin:var(--s3) 0 0;padding:0;list-style:none}
  .lk-fam li{display:flex;justify-content:space-between;gap:10px;font-size:var(--t-13);border-bottom:1px solid var(--hair);padding:5px 0}
  .lk-fam .d{color:var(--muted);font-variant-numeric:tabular-nums}
  .lk-note{color:var(--muted);font-size:var(--t-13);margin:var(--s3) 0 0}
  .lk-note a{color:var(--accent-fg)}
</style>`;

/** The page itself. `slugs` is the set of codenames that have a device page. */
export function lookupPage({ lang, up, present, generated, slugs = [], devices = 0 }) {
  // Per-key fallback: a language that has not been translated yet renders
  // English words, never a blank label.
  const own = STR[lang] || {};
  const s = new Proxy(own, { get: (o, k) => (k in o ? o[k] : STR.en[k]) });
  const dataUrl = `${up}${DATA_FILE}`;
  const deviceBase = `${up}device/`;
  const firmwareBase = `${up}firmware/`;
  const body = `${css}
<div class="lk">
  <form class="lk-form" id="lkForm" role="search">
    <input id="lkQ" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(s.ph)}" aria-label="${esc(s.h1)}" aria-describedby="lkHint">
    <button type="submit">${esc(s.btn)}</button>
  </form>
  <p class="lk-hint" id="lkHint">${s.hint}</p>
  <p class="lk-hint">${esc(s.covers)}</p>
  <div id="lkOut" class="lk-out"><p class="lk-state">${esc(s.loading)}</p></div>
  <p class="lk-note">${s.updated.replace("{date}", esc(generated || ""))}</p>
</div>
<script>
(function(){
  var DATA_URL=${JSON.stringify(dataUrl)}, DEVICE_BASE=${JSON.stringify(deviceBase)}, FIRMWARE_BASE=${JSON.stringify(firmwareBase)};
  var PAGES=${JSON.stringify(slugs)};
  var T=${JSON.stringify({
    none: s.none, many: s.many, one: s.one, families: s.families, stock_yes: s.stock_yes, stock_no: s.stock_no,
    page: s.page, no_page: s.no_page, newest: s.newest, none_builds: s.none_builds, failed: s.failed, firmware: s.firmware,
  })};
  var PAGE_SET={}; for (var i=0;i<PAGES.length;i++) PAGE_SET[PAGES[i]]=1;
  var DEV=null, FAM=[];
  var out=document.getElementById("lkOut"), input=document.getElementById("lkQ"), form=document.getElementById("lkForm");
  function norm(v){ return String(v==null?"":v).toLowerCase().replace(/[^a-z0-9]+/g,""); }
  function esc(v){ return String(v==null?"":v).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];}); }
  // [slug, name] | [slug, name, newest] | [slug, name, code, newest, st, fams, aka]
  function index(d){
    var list=d.devices||[];
    for (var i=0;i<list.length;i++){
      var r=list[i], full=r.length>=6;
      var rec={ slug:r[0], name:r[1]||r[0], code:full?r[2]:"", newest:full?r[3]:(r[2]||""), st:full?r[4]:2, fams:full?r[5]:[], aka:full?(r[6]||[]):(r.length>=4?(r[3]||[]):[]) };
      rec.nName=norm(rec.name); rec.nCode=norm(rec.code); rec.nSlug=norm(rec.slug);
      rec.nAka=(rec.aka||[]).map(norm);
      list[i]=rec;
    }
    return list;
  }
  function score(rec,q){
    if(!q) return 0;
    if(rec.nCode===q||rec.nSlug===q) return 100;
    if(rec.nAka.indexOf(q)>=0) return 95;
    if(rec.nName===q) return 90;
    if(rec.nCode&&rec.nCode.indexOf(q)===0) return 75;
    if(rec.nName.indexOf(q)===0) return 65;
    if(rec.nSlug.indexOf(q)===0) return 60;
    if(rec.nName.indexOf(q)>0) return 40;
    if(rec.nCode&&rec.nCode.indexOf(q)>0) return 35;
    for(var i=0;i<rec.nAka.length;i++) if(rec.nAka[i].indexOf(q)>=0) return 30;
    return 0;
  }
  function famsHtml(rec){
    if(!rec.fams||!rec.fams.length) return '<p class="lk-note">'+esc(T.none_builds)+'</p>';
    var rows=rec.fams.map(function(f){
      var fam=FAM[f[0]]||{n:"?"};
      return '<li><span>'+esc(fam.n)+'</span><span class="d">'+esc(f[1]||"")+'</span></li>';
    }).join("");
    return '<ul class="lk-fam">'+rows+'</ul>';
  }
  function card(rec){
    var link = PAGE_SET[rec.slug] ? '<p class="lk-note"><a href="'+DEVICE_BASE+encodeURIComponent(rec.slug)+'.html">'+esc(T.page)+'</a></p>' : '<p class="lk-note">'+esc(T.no_page)+' <a href="'+FIRMWARE_BASE+'">'+esc(T.firmware)+'</a></p>';
    var stock = rec.st ? esc(T.stock_yes) : esc(T.stock_no);
    return '<div class="lk-card"><h2>'+esc(rec.name)+'</h2><div class="lk-code">'+esc(rec.code||rec.slug)+'</div>'+
      '<p class="lk-note">'+stock+'</p><p class="lk-note">'+esc(T.families)+':</p>'+famsHtml(rec)+link+'</div>';
  }
  function render(q){
    if(!DEV) return;
    var nq=norm(q);
    if(!nq){ out.innerHTML=""; return; }
    var hits=[];
    for(var i=0;i<DEV.length;i++){ var sc=score(DEV[i],nq); if(sc) hits.push([sc,DEV[i]]); }
    hits.sort(function(a,b){ return b[0]-a[0] || (String(b[1].newest)||"").localeCompare(String(a[1].newest)||""); });
    if(!hits.length){ out.innerHTML='<p class="lk-state">'+esc(T.none)+'</p>'; return; }
    // One card only when the match is decisive: a long enough query that hits
    // exactly, and no other device close behind. "a52" is the ZTE codename, but
    // someone typing it usually means a Galaxy A52, so short queries list.
    var strong=hits[0][0]>=90, rival=hits[1]?hits[1][0]:0;
    var decisive=strong && nq.length>=5 && rival<60;
    if(hits.length===1 || decisive){ out.innerHTML=card(hits[0][1]); return; }
    var top=hits.slice(0,24).map(function(h){
      var r=h[1];
      return '<li><a href="#'+encodeURIComponent(r.slug)+'" data-slug="'+esc(r.slug)+'"><span>'+esc(r.name)+'</span><span class="c">'+esc(r.code||r.slug)+(r.newest?" · "+esc(r.newest):"")+'</span></a></li>';
    }).join("");
    out.innerHTML='<p class="lk-state">'+esc(T.many)+'</p><ul class="lk-list">'+top+'</ul>';
  }
  function show(slug){
    for(var i=0;i<DEV.length;i++) if(DEV[i].slug===slug){ out.innerHTML=card(DEV[i]); return; }
  }
  out.addEventListener("click",function(e){
    var a=e.target.closest("a[data-slug]");
    if(a){ e.preventDefault(); show(a.getAttribute("data-slug")); }
  });
  input.addEventListener("input",function(){ render(input.value); });
  form.addEventListener("submit",function(e){ e.preventDefault(); render(input.value); });
  // a link can carry the question: /lookup/?q=sweet
  try{ var qp=new URLSearchParams(location.search).get("q"); if(qp){ input.value=qp; } }catch(e){}
  fetch(DATA_URL,{cache:"no-cache"}).then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
    .then(function(d){ DEV=index(d); FAM=(d.families||[]); out.innerHTML=""; render(input.value); })
    .catch(function(){ out.innerHTML='<p class="lk-state">'+esc(T.failed)+'</p>'; });
})();
</script>`;
  return renderSectionPage({
    lang,
    page: PAGE,
    up,
    present,
    title: s.title,
    desc: s.desc,
    h1: s.h1,
    lead: s.lead.replace("{devices}", Number(devices || 0).toLocaleString("en-US")),
    crumbs: [],
    body,
    generated,
  });
}

export async function writeLookupPages({ root, generated = "", devices = 0 }) {
  const present = await presentSections(root);
  present.add(PAGE);
  let slugs = [];
  try {
    slugs = (await readdir(join(root, "device"))).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5));
  } catch {
    slugs = [];
  }
  let written = 0;
  for (const lang of ["en", ...KEY_TWIN_LANGS.map((l) => l.code)]) {
    const up = lang === "en" ? "../" : "../../";
    const html = lookupPage({ lang, up, present, generated, slugs, devices });
    const { mkdir, writeFile } = await import("node:fs/promises");
    const file = lang === "en" ? join(root, PAGE) : join(root, lang, PAGE);
    await mkdir((await import("node:path")).dirname(file), { recursive: true });
    await writeFile(file, html);
    written += 1;
  }
  return { pages: 3, written, slugs: slugs.length };
}

export function lookupSitemapEntries(generated = "") {
  return sectionSitemapEntries(PAGE, generated, { changefreq: "monthly", priority: "0.8", langs: KEY_TWIN_LANGS });
}
