/**
 * Doctor Fix Pro - the site chrome, in one place.
 * ---------------------------------------------------------------------------
 * Every template imports from here: the header, the breadcrumb, the theme and
 * the previous/next links. A new section is added to SECTIONS once and it shows
 * up in the header, in the breadcrumb root and in the sitemap, because
 * build/build.mjs reads the same list. Labels are written in English only: the
 * Arabic and Russian twins are made by translating the finished page, so a new
 * label needs an entry in the translation table in build/locales.mjs.
 */

/** The site's sections, in the order the header shows them. */
export const SECTIONS = [
  { id: "index", path: "index.html", label: "All builds", crumb: "Index" },
  // the five that fit the row at 1280
  { id: "new", path: "new.html", label: "What's new", crumb: "What's new", primary: true },
  { id: "flash", path: "flash.html", label: "Flash & ROMs", crumb: "Flash & ROMs", primary: true },
  { id: "roms", path: "roms/index.html", label: "ROM families", crumb: "ROM families", primary: true },
  { id: "stock", path: "stock.html", navPath: "firmware/index.html", label: "Stock firmware", crumb: "Stock firmware", primary: true },
  { id: "devices", path: "devices.html", label: "All devices", crumb: "All devices", primary: true },
  // the rest, behind More
  { id: "tools", path: "tools/index.html", label: "Tools", crumb: "Tools" },
  { id: "posts", path: "posts.html", label: "Guides", crumb: "Guides" },
  { id: "lookup", path: "lookup/index.html", label: "Which device?", crumb: "Which device?" },
  { id: "compare", path: "compare.html", label: "Compare", crumb: "Compare" },
  { id: "check", path: "check/index.html", label: "Check", crumb: "Check" },
  { id: "errors", path: "errors.html", label: "Errors", crumb: "Errors" },
];

/** A section by id, so a template never hardcodes a path. */
export const section = (id) => {
  const found = SECTIONS.find((s) => s.id === id);
  if (!found) throw new Error(`unknown section: ${id}`);
  return found;
};


/** Section labels per language, for the pages that are not translated after
 *  the fact (the hand-made posts index is written in Arabic, for example). */
const LABELS = {
  en: { index: "All builds", new: "What's new", flash: "Flash &amp; ROMs", roms: "ROM families", stock: "Stock firmware", devices: "All devices", tools: "Tools", posts: "Guides", compare: "Compare", check: "Check", errors: "Errors", lookup: "Which device?", more: "More", tagline: "Android flash &amp; ROMs", crumbIndex: "Index" },
  ar: { index: "كل البيلدات", new: "الجديد", flash: "الفلاش والرومات", roms: "عائلات الرومات", stock: "الفيرموير الرسمي", devices: "كل الأجهزة", tools: "الأدوات", posts: "الدلائل", compare: "مقارنة", check: "فحص التحديث", errors: "أكواد الأخطاء", lookup: "اعرف جهازك", more: "المزيد", tagline: "فلاشات ورومات أندرويد", crumbIndex: "الفهرس" },
  ru: { index: "Все сборки", new: "Новое", flash: "Прошивки и ROM", roms: "Семейства ROM", stock: "Стоковые прошивки", devices: "Все устройства", tools: "Инструменты", posts: "Руководства", compare: "Сравнение", check: "Проверка обновлений", errors: "Коды ошибок", lookup: "Определить устройство", more: "Ещё", tagline: "Прошивки и ROM для Android", crumbIndex: "Каталог" },
};
export const labelsFor = (locale) => LABELS[locale] || LABELS.en;

const MARK = `<svg width="20" height="20" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z" fill="#2fb6cc"/>
      </svg>`;

/**
 * The header. `base` is the prefix that reaches the site root from this page
 * ("", "../", "../../"). The site name links home; `active` marks the section
 * the page belongs to. The last item is pushed right by the spacer class.
 */
export function renderHeader({ base = "", active = "", locale = "en" } = {}) {
  const L = labelsFor(locale);
  const link = (s, cls) =>
    `<a class="${cls}" href="${base}${s.navPath || s.path}"${
      s.id === active ? ' aria-current="page"' : ""
    }>${L[s.id] || s.label}</a>`;
  const primary = SECTIONS.filter((s) => s.primary);
  const more = SECTIONS.filter((s) => !s.primary && s.id !== "index");
  const moreActive = more.some((s) => s.id === active);
  return `<header class="header">
  <div class="wrap header-in">
    <a class="mark" href="${base}index.html" aria-label="Doctor Fix Pro, home">${MARK}</a>
    <a class="brand" href="${base}index.html"><strong>Doctor Fix Pro</strong><span>${L.tagline}</span></a>
    ${primary.map((s) => link(s, "btn")).join("\n    ")}
    <details class="more">
      <summary class="btn${moreActive ? " is-active" : ""}">${L.more}</summary>
      <div class="more-menu">
      ${more.map((s) => link(s, "")).join("\n      ")}
      </div>
    </details>
    <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch between light and dark" aria-pressed="false" title="Light or dark">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    </button>
  </div>
</header>`;
}

/**
 * A breadcrumb built from the page's real position, not from a per-template
 * string. `trail` is the list of ancestors after the root, each {label, href}
 * or {label} for the current page. The root is always the section it belongs to.
 */
export function renderCrumbs({ base = "", sectionId = "index", trail = [] } = {}) {
  const parts = [`<a href="${base}${section("index").path}">${section("index").crumb}</a>`];
  if (sectionId !== "index") {
    const sec = section(sectionId);
    parts.push(`<a href="${base}${sec.path}">${sec.crumb}</a>`);
  }
  for (const item of trail) {
    parts.push(item.href ? `<a href="${item.href}">${item.label}</a>` : `<span aria-current="page">${item.label}</span>`);
  }
  return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join('<span aria-hidden="true">/</span>')}</nav>`;
}

/**
 * Previous / next, only where the sequence is real: the brand a device page
 * belongs to, the day pages in date order, the posts in publication order.
 */
export function renderPager({ prev = null, next = null, labelPrev = "Previous", labelNext = "Next" } = {}) {
  if (!prev && !next) return "";
  const left = prev
    ? `<a class="pg prev" href="${prev.href}" rel="prev"><span>${labelPrev}</span><strong>${prev.label}</strong></a>`
    : `<span class="pg empty"></span>`;
  const right = next
    ? `<a class="pg next" href="${next.href}" rel="next"><span>${labelNext}</span><strong>${next.label}</strong></a>`
    : `<span class="pg empty"></span>`;
  return `<nav class="pager" aria-label="Previous and next">${left}${right}</nav>`;
}

/**
 * The theme, in the page head: applied before the first paint so a visitor who
 * chose light never sees a dark flash, and dark when nothing is stored.
 */
export const THEME_HEAD = `<script>(function(){try{var t=localStorage.getItem("dfp-theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();</script>`;

/** The theme's colours and the toggle's styling. Dark is the default look. */
export const THEME_CSS = `/* light theme: the same token names, re-pointed. Dark stays the default. */
html[data-theme="light"]{
  color-scheme:light;
  --silver-0:#e9eef3; --silver-1:#f3f6f9; --silver-2:#ffffff; --silver-3:#e4eaf0;
  --line:#d3dbe3; --line-2:#b7c2cd; --hair:#e6ecf1; --card:#f7f9fb;
  --ink:#0e1419; --ink-2:#243039; --muted:#55616e; --muted-2:#68746f;
  --accent:#0d8ea3; --accent-d:#0a7183; --accent-fg:#0b7d90;
  --accent-tint:#e2f4f8; --accent-line:#9fd3de;
  --warn-bg:#fff5d6; --warn-line:#e8cf92; --warn-ink:#5a4609;
  --glow:rgba(0,0,0,.04);
  --sh-1:0 1px 2px rgba(16,24,32,.08);
  --sh-2:0 1px 3px rgba(16,24,32,.10), 0 8px 22px -12px rgba(16,24,32,.22);
  --sh-3:0 14px 36px -18px rgba(16,24,32,.24);
}
html[data-theme="light"]{--bg:#ffffff; --bg2:#f3f6f9; --fg:#0e1419; --dim:#55616e; --line:#d3dbe3; --acc:#0b7d90}
.theme-toggle{border:1px solid var(--line); background:var(--card); color:var(--muted); border-radius:var(--r-sm); padding:6px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer}
.theme-toggle:hover{color:var(--accent-fg); border-color:var(--accent-line)}
.brand{text-decoration:none}
a.brand:hover strong{color:var(--accent-fg)}
.crumbs{display:flex; gap:6px; flex-wrap:wrap; align-items:center; font-size:var(--t-13); color:var(--muted); margin:16px 0 0}
.crumbs a{color:var(--muted)}
.crumbs a:hover{color:var(--accent-fg)}
.pager{display:flex; gap:var(--s3); justify-content:space-between; margin:var(--s6) 0 0}
.pg{flex:1 1 0; display:flex; flex-direction:column; gap:2px; padding:var(--s3) var(--s4); border:1px solid var(--line); border-radius:var(--r); background:var(--card); min-width:0}
.pg span{font-size:var(--t-11); text-transform:uppercase; letter-spacing:.06em; color:var(--muted-2)}
.pg strong{font-size:var(--t-14); color:var(--ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.pg.next{text-align:end; align-items:flex-end}
.pg.empty{border-style:dashed; background:transparent}
a.pg:hover{border-color:var(--accent-line)}
`;

/** Wires the toggle once per page. */
export const THEME_SCRIPT = `<script>(function(){document.addEventListener("click",function(e){var b=e.target.closest("[data-theme-toggle]");if(!b)return;var root=document.documentElement;var next=root.getAttribute("data-theme")==="light"?"dark":"light";root.setAttribute("data-theme",next);try{localStorage.setItem("dfp-theme",next);}catch(err){}b.setAttribute("aria-pressed",next==="light"?"true":"false");});})();</script>`;
