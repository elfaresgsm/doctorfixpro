/**
 * Doctor Fix Pro - chrome shared by the reference sections
 * ---------------------------------------------------------------------------
 * /roms/, /firmware/, /tools/, /check/, /compare and /errors are written by
 * their own modules, one per section. They all have to look and read like the
 * rest of the site, so the head, the header, the breadcrumb, the footer and the
 * small style block live here once instead of six times.
 *
 * Three rules this file keeps:
 *   1. The header and the footer are the site's own. The footer is imported
 *      from device-pages.mjs, so it cannot drift from the device pages; the
 *      header repeats the markup hub-page.mjs and stock-pages.mjs already use,
 *      with the links made relative to the page's depth.
 *   2. A link to a section is only rendered when that section exists in the
 *      tree this run just wrote, so shipping one section at a time never
 *      publishes a nav link to a page that is not there yet.
 *   3. Every page is written in three languages from the same data, through
 *      the same hreflang block and language switch the locales pass uses. Only
 *      chrome is translated: device names, versions, file names and URLs stay
 *      exactly as the sources publish them.
 *
 * Node 20+, no dependencies.
 */

import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { FOOTER_LINKS_HTML, SITE_URL } from "./device-pages.mjs";
import { LOCALES, TWIN_LANGS, dirFor, pageUrl, hreflangBlock, languageSwitch } from "./locales.mjs";
import * as EXTRA from "./i18n-extra.mjs";
import { THEME_CSS, THEME_HEAD, THEME_SCRIPT, renderHeader } from "./chrome.mjs";

export const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Fill {placeholders} in a translated string. */
export const fmt = (template, vars = {}) =>
  String(template).replace(/\{(\w+)\}/g, (whole, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole
  );

/** A date the index can compare: YYYY-MM-DD or "". */
export const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : "");

/** Days between two YYYY-MM-DD stamps, or null when either is missing. */
export function daysBetween(from, to) {
  const a = Date.parse(`${day(from)}T00:00:00Z`);
  const b = Date.parse(`${day(to)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

/* --------------------------------------------------------------- strings */

/**
 * Chrome only. A key that is missing in a language falls back to English, so a
 * new label can never leave an empty cell on a translated page.
 */
/**
 * Strings per language. A language listed in LANGS but not ready has no block
 * yet, or an empty one: t() falls back to English, so a page can never render
 * a missing label as "undefined".
 */
const STR = {
  en: {
    site: "Doctor Fix Pro",
    tagline: "Android flash &amp; ROMs",
    nav_index: "Index",
    nav_flash: "Flash &amp; ROMs",
    nav_stock: "Stock firmware",
    nav_roms: "ROM families",
    nav_firmware: "Firmware",
    nav_tools: "Tools",
    nav_check: "Update check",
    nav_compare: "Compare",
    nav_errors: "Error codes",
    nav_guides: "Guides",
    crumb_index: "Index",
    sections: "Sections",
    th_family: "Family",
    th_devices: "Devices",
    th_still: "Still building",
    th_newest: "Newest build",
    th_device: "Device",
    th_code: "Codename",
    th_last: "Last build",
    th_version: "Version",
    th_size: "Size",
    th_link: "File",
    dl: "Download",
    official_page: "Official page",
    source_post: "Source post",
    device_page: "Device page",
    back_index: "Back to the full index",
    generated: "Generated {date} from the index's own rows.",
    risk: "Flashing is at your own risk. Back up your data first.",
    broken: "Broken link? Tell us in the group",
    roms_title: "ROM families: every device each family still builds for | Doctor Fix Pro",
    roms_desc:
      "{families} ROM and firmware families in the index. Each family page lists every device it builds for, with the date of that device's last build.",
    roms_h1: "ROM families",
    roms_lead:
      "<b>{families}</b> families and <b>{devices}</b> device builds. Each family page lists every device that family builds for, with the date of its last build, so you can see at a glance whether your phone is still supported.",
    roms_note_packages:
      "GApps and Magisk are packages, not per-device builds, so they have no page here. They stay in the main index.",
    roms_note_stock:
      "Stock firmware is the vendor's own software, not a custom ROM. It has its own archive at {link}.",
    family_title: "{family}: every device it builds for | Doctor Fix Pro",
    family_desc:
      "Every device {family} builds for, with the date of the last build, the version and the download link. {still} of {total} have a build in the last {days} days.",
    family_h1: "{family} builds by device",
    family_lead:
      "<b>{total}</b> devices in this index, <b>{still}</b> with a build in the last {days} days. Newest build: <b>{newest}</b>.",
    family_upstream: "Where these builds come from: {source}.",
    family_nostale: "No device in this family has a build dated in the last {days} days.",
    still_head: "Still building",
    still_note: "A build dated in the last {days} days. Sorted by the newest build first.",
    dormant_head: "No build in the last {days} days",
    dormant_note:
      "These devices are still listed, but the family has not published a build for them in {days} days. The date shown is the last build the index holds.",
    checksum_note: "This family publishes no SHA-256, so no checksum column is shown. Where the source publishes an MD5 or nothing at all, the device page says which.",
    empty_family: "Nothing in the index for this family yet.",
    th_model: "Model",
    th_brand: "Brand",
    th_models: "Models",
    th_files: "File links",
    th_official_pages: "Official pages",
    th_provenance: "Where the file sits",
    prov_vendor: "Vendor server",
    prov_drive: "Google Drive",
    prov_page: "Official page",
    prov_mirror: "Third-party mirror",
    prov_archive: "Internet Archive",
    prov_cloud: "Cloud drive",
    prov_other: "Other host",
    prov_none: "No link",
    legend_head: "What the labels mean",
    legend_vendor: "Vendor server: the file is on the phone maker's own download server.",
    legend_drive:
      "Google Drive, community upload: the file is an upload on Google Drive by the source this index reads, not by the vendor. It is not a vendor download, and if the upload is removed later the link stops working. Every row in the stock archive dated before 2016 is of this kind, so those dates are when a community upload was made, not when a vendor published firmware.",
    legend_page:
      "Official page: the vendor publishes the version, not a file. The link opens the vendor's own page, and the file comes through the vendor's own tool or updater.",
    legend_mirror: "Third-party mirror: a mirror that keeps the vendor's files. Not the vendor's own server.",
    legend_cloud: "Cloud drive: an upload on a file-sharing service by the source this index reads.",
    legend_other: "Other host: the link points at a host this index cannot attribute to the vendor or to a known service.",
    fw_title: "Stock firmware archive: {total} models across {brands} brands | Doctor Fix Pro",
    fw_desc:
      "Stock firmware for {total} Android models across {brands} brands: version, build date, size, where the file actually sits and a link straight to it. Every model listed, nothing re-hosted.",
    fw_h1: "Stock firmware archive",
    fw_lead:
      "<b>{total}</b> models across <b>{brands}</b> brands, one row each: the newest build the source publishes, with the version, the date, the size and a link to the file. <b>{files}</b> of those rows link straight to a file; the rest open the vendor's own page.",
    fw_note_drive:
      "Where a row says Google Drive, the file was uploaded by the source this index reads, not by the phone maker. <b>{drive}</b> of {total} rows are like that. The labels below explain each one.",
    fw_note_one_file:
      "The source publishes one file per model, the newest build, so most models have a single row. A model gets a page of its own only when the index also holds custom builds for its codename: <b>{models}</b> of {total}. The rest are listed on their brand page and have no separate page.",
    fw_note_pages:
      "<b>{pages}</b> rows link to the vendor's own record page instead of a file, because that vendor publishes the version and not a download.",
    brand_title: "{brand} stock firmware: {total} models | Doctor Fix Pro",
    brand_desc:
      "Stock firmware for {total} {brand} models: version, build date, size, where the file sits and a direct link. Nothing re-hosted.",
    brand_h1: "{brand} stock firmware",
    brand_lead: "<b>{total}</b> models, newest build per model. Newest in this list: <b>{newest}</b>.",
    brand_note:
      "Every row is the newest build the source publishes for that model. {pages} of these rows link to the vendor's own page instead of a file.",
    model_title: "{brand} {name} firmware ({code}) | Doctor Fix Pro",
    model_desc:
      "Stock firmware for the {brand} {name} ({code}): version {version}, build date {date}, where the file sits and the link, plus the custom builds in this index for the same codename.",
    model_lead: "The stock firmware the index holds for the <b>{code}</b> codename, and what else is available for it.",
    model_roms_head: "Custom builds for this codename",
    model_roms_lead:
      "Families with builds for this device: <b>{n}</b>. Newest custom build in the index: <b>{newest}</b>.",
    model_noroms: "No custom ROM in this index for this codename yet.",
    model_note_samsung:
      "Samsung publishes the build record, not a file: get this firmware through Smart Switch or the phone's own updater.",
    model_note_expire:
      "The vendor publishes the version, not a direct file: their own download links expire, so this row opens the vendor's page.",
    model_note_drive:
      "The file is an upload on Google Drive by the source this index reads, not by the phone maker. It is not a vendor download, and it is not re-hosted here.",
    model_note_mirror: "The file sits on a third-party mirror, not on the phone maker's own server.",
    roms_note_window: "Still building means a build dated in the last {days} days, counted from the day this page was written.",
  },
  ar: {
    site: "Doctor Fix Pro",
    tagline: "فلاشات ورومات أندرويد",
    nav_index: "الفهرس",
    nav_flash: "فلاشات ورومات",
    nav_stock: "فيرموير رسمي",
    nav_roms: "عائلات الرومات",
    nav_firmware: "الفيرموير",
    nav_tools: "الأدوات",
    nav_check: "فحص التحديث",
    nav_compare: "مقارنة",
    nav_errors: "أكواد الأخطاء",
    nav_guides: "الدلائل",
    crumb_index: "الفهرس",
    sections: "الأقسام",
    th_family: "العائلة",
    th_devices: "الأجهزة",
    th_still: "لسه بتدعم",
    th_newest: "أحدث إصدار",
    th_device: "الجهاز",
    th_code: "الكودنايم",
    th_last: "آخر إصدار",
    th_version: "الإصدار",
    th_size: "الحجم",
    th_link: "الملف",
    dl: "تحميل",
    official_page: "الصفحة الرسمية",
    source_post: "بوست المصدر",
    device_page: "صفحة الجهاز",
    back_index: "رجوع للفهرس الكامل",
    generated: "اتولّدت في {date} من صفوف الفهرس نفسها.",
    risk: "الفلاش على مسؤوليتك. اعمل باك أب لبياناتك الأول.",
    broken: "رابط مش شغال؟ قولنا في الجروب",
    roms_title: "عائلات الرومات: كل جهاز لسه بتدعمه كل عائلة | Doctor Fix Pro",
    roms_desc:
      "{families} عائلة رومات وفيرموير في الفهرس. صفحة كل عائلة بتعرض كل جهاز بتدعمه ومعاها تاريخ آخر إصدار.",
    roms_h1: "عائلات الرومات",
    roms_lead:
      "<b>{families}</b> عائلة و<b>{devices}</b> إصدار جهاز. صفحة كل عائلة بتعرض كل جهاز بتدعمه ومعاه تاريخ آخر إصدار، فتقدر تشوف على طول إذا كان موبايلك لسه مدعوم.",
    roms_note_packages:
      "GApps وMagisk باكدجات، مش إصدارات لكل جهاز، فمفيش لهم صفحة هنا. هما موجودين في الفهرس الأساسي.",
    roms_note_stock:
      "الفيرموير الرسمي هو سوفتوير الشركة المصنّعة، مش روم مخصص. ليه أرشيف خاص على {link}.",
    family_title: "{family}: كل جهاز بتدعمه | Doctor Fix Pro",
    family_desc:
      "كل جهاز بتدعمه {family}، مع تاريخ آخر إصدار والإصدار ولينك التحميل. {still} من {total} ليهم إصدار في آخر {days} يوم.",
    family_h1: "{family}: الإصدارات حسب الجهاز",
    family_lead:
      "<b>{total}</b> جهاز في الفهرس، <b>{still}</b> منهم ليهم إصدار في آخر {days} يوم. أحدث إصدار: <b>{newest}</b>.",
    family_upstream: "الإصدارات دي جاية من: {source}.",
    family_nostale: "مفيش جهاز في العائلة دي ليه إصدار بتاريخ في آخر {days} يوم.",
    still_head: "لسه بتدعم",
    still_note: "إصدار بتاريخ في آخر {days} يوم، مرتب من الأحدث.",
    dormant_head: "مفيش إصدار في آخر {days} يوم",
    dormant_note:
      "الأجهزة دي لسه متسجلة، بس العائلة ما نشرتش لها إصدار في آخر {days} يوم. التاريخ المعروض هو آخر إصدار عند الفهرس.",
    checksum_note: "العائلة دي ما بتنشرش SHA-256، فمفيش عمود تشيكسام. لو المصدر بينشر MD5 أو مفيش حاجة، صفحة الجهاز بتقول.",
    empty_family: "مفيش حاجة في الفهرس للعائلة دي لحد الآن.",
    th_model: "الموديل",
    th_brand: "الماركة",
    th_models: "الموديلات",
    th_files: "لينكات ملفات",
    th_official_pages: "صفحات رسمية",
    th_provenance: "الملف فين",
    prov_vendor: "سيرفر الشركة",
    prov_drive: "جوجل درايف",
    prov_page: "صفحة رسمية",
    prov_mirror: "ميرور طرف تالت",
    prov_archive: "أرشيف الإنترنت",
    prov_cloud: "كلاود درايف",
    prov_other: "سيرفر تاني",
    prov_none: "مفيش لينك",
    legend_head: "اللبلات معناها إيه",
    legend_vendor: "سيرفر الشركة: الملف على سيرفر التحميل بتاع الشركة المصنّعة نفسه.",
    legend_drive:
      "جوجل درايف، رفع مجتمعي: الملف مرفوع على جوجل درايف بواسطة المصدر اللي الفهرس بيقرأ منه، مش الشركة المصنّعة. ده مش تحميل رسمي من الشركة، ولو الرفع اتشال بعدين اللينك بيقف. كل صفوف أرشيف الفيرموير الرسمي اللي تاريخها قبل 2016 من النوع ده، فالتاريخ ده تاريخ رفع مجتمعي مش تاريخ نشر من الشركة.",
    legend_page:
      "صفحة رسمية: الشركة بتنشر الإصدار مش الملف. اللينك بيفتح صفحة الشركة نفسها، والملف بييجي من أداة الشركة أو التحديث بتاعها.",
    legend_mirror: "ميرور طرف تالت: ميرور بيحتفظ بملفات الشركة. مش سيرفر الشركة نفسه.",
    legend_cloud: "كلاود درايف: رفع على خدمة تخزين ملفات بواسطة المصدر اللي الفهرس بيقرأ منه.",
    legend_other: "سيرفر تاني: اللينك بيوصل لسيرفر الفهرس مش قادر ينسبه للشركة ولا لخدمة معروفة.",
    fw_title: "أرشيف الفيرموير الرسمي: {total} موديل في {brands} ماركة | Doctor Fix Pro",
    fw_desc:
      "فيرموير رسمي لـ {total} موديل أندرويد في {brands} ماركة: الإصدار وتاريخ البناء والحجم ومكان الملف بالظبط ولينك مباشر. كل الموديلات متسجلة، ومفيش حاجة مرفوعة هنا.",
    fw_h1: "أرشيف الفيرموير الرسمي",
    fw_lead:
      "<b>{total}</b> موديل في <b>{brands}</b> ماركة، صف لكل موديل: أحدث إصدار بينشره المصدر، مع الإصدار والتاريخ والحجم ولينك الملف. <b>{files}</b> من الصفوف دي بتوصل لملف على طول، والباقي بيفتح صفحة الشركة.",
    fw_note_drive:
      "لما الصف يقول جوجل درايف، الملف مرفوع بواسطة المصدر اللي الفهرس بيقرأ منه، مش الشركة المصنّعة. <b>{drive}</b> من {total} صف كده. اللبلات تحت بتشرح كل واحد.",
    fw_note_one_file:
      "المصدر بينشر ملف واحد لكل موديل، أحدث إصدار، فأغلب الموديلات ليها صف واحد. الموديل بياخد صفحة خاصة بيه بس لما الفهرس يكون فيه إصدارات مخصصة لنفس الكودنايم: <b>{models}</b> من {total}. الباقي متسجل في صفحة الماركة ومفيش له صفحة لوحده.",
    fw_note_pages:
      "<b>{pages}</b> صف بيوصل لصفحة الشركة الرسمية بدل ملف، لأن الشركة دي بتنشر الإصدار مش تحميل.",
    brand_title: "فيرموير {brand} الرسمي: {total} موديل | Doctor Fix Pro",
    brand_desc:
      "فيرموير رسمي لـ {total} موديل {brand}: الإصدار وتاريخ البناء والحجم ومكان الملف ولينك مباشر. مفيش حاجة مرفوعة هنا.",
    brand_h1: "فيرموير {brand} الرسمي",
    brand_lead: "<b>{total}</b> موديل، أحدث إصدار لكل موديل. الأحدث في اللستة: <b>{newest}</b>.",
    brand_note:
      "كل صف هو أحدث إصدار بينشره المصدر للموديل ده. {pages} من الصفوف دي بتوصل لصفحة الشركة بدل ملف.",
    model_title: "فيرموير {brand} {name} ({code}) | Doctor Fix Pro",
    model_desc:
      "فيرموير رسمي لـ {brand} {name} ({code}): الإصدار {version}، تاريخ البناء {date}، مكان الملف واللينك، وكمان الإصدارات المخصصة في الفهرس لنفس الكودنايم.",
    model_lead: "الفيرموير الرسمي اللي الفهرس حافظه للكودنايم <b>{code}</b>، وإيه كمان المتاح له.",
    model_roms_head: "إصدارات مخصصة للكودنايم ده",
    model_roms_lead: "عدد العائلات اللي بتعمل إصدارات للجهاز ده: <b>{n}</b>. أحدث إصدار مخصص في الفهرس: <b>{newest}</b>.",
    model_noroms: "مفيش روم مخصص في الفهرس للكودنايم ده لحد الآن.",
    model_note_samsung:
      "سامسونج بتنشر سجل الإصدار مش ملف: هات الفيرموير ده من Smart Switch أو من التحديث بتاع الموبايل نفسه.",
    model_note_expire:
      "الشركة بتنشر الإصدار مش ملف مباشر: لينكات التحميل بتاعتهم بتنتهي، فالصف ده بيفتح صفحة الشركة.",
    model_note_drive:
      "الملف مرفوع على جوجل درايف بواسطة المصدر اللي الفهرس بيقرأ منه، مش الشركة المصنّعة. ده مش تحميل رسمي، ومش مرفوع هنا.",
    model_note_mirror: "الملف على ميرور طرف تالت، مش على سيرفر الشركة المصنّعة نفسه.",
    roms_note_window: "لسه بتدعم معناها إصدار بتاريخ في آخر {days} يوم، محسوبة من يوم كتابة الصفحة دي.",
  },
  ru: {
    site: "Doctor Fix Pro",
    tagline: "Прошивки и ROM для Android",
    nav_index: "Каталог",
    nav_flash: "Прошивки и ROM",
    nav_stock: "Стоковые прошивки",
    nav_roms: "Семейства ROM",
    nav_firmware: "Прошивки",
    nav_tools: "Инструменты",
    nav_check: "Проверка обновлений",
    nav_compare: "Сравнение",
    nav_errors: "Коды ошибок",
    nav_guides: "Руководства",
    crumb_index: "Каталог",
    sections: "Разделы",
    th_family: "Семейство",
    th_devices: "Устройства",
    th_still: "Собираются сейчас",
    th_newest: "Новая сборка",
    th_device: "Устройство",
    th_code: "Кодовое имя",
    th_last: "Последняя сборка",
    th_version: "Версия",
    th_size: "Размер",
    th_link: "Файл",
    dl: "Скачать",
    official_page: "Официальная страница",
    source_post: "Пост источника",
    device_page: "Страница устройства",
    back_index: "Вернуться к полному каталогу",
    generated: "Собрано {date} из строк самого каталога.",
    risk: "Прошивка на ваш риск. Сначала сделайте резервную копию.",
    broken: "Ссылка не работает? Напишите в группу",
    roms_title: "Семейства ROM: все устройства, для которых они ещё собираются | Doctor Fix Pro",
    roms_desc:
      "{families} семейств ROM и прошивок в каталоге. На странице каждого семейства перечислены все устройства и дата последней сборки.",
    roms_h1: "Семейства ROM",
    roms_lead:
      "<b>{families}</b> семейств и <b>{devices}</b> сборок для устройств. На странице каждого семейства перечислены все устройства с датой последней сборки, так что сразу видно, поддерживается ли ваш телефон.",
    roms_note_packages:
      "GApps и Magisk — это пакеты, а не сборки для отдельных устройств, поэтому страниц у них нет. Они остаются в основном каталоге.",
    roms_note_stock:
      "Стоковая прошивка — это ПО производителя, а не кастомный ROM. У неё свой архив: {link}.",
    family_title: "{family}: все устройства, для которых есть сборки | Doctor Fix Pro",
    family_desc:
      "Все устройства, для которых собирается {family}: дата последней сборки, версия и ссылка на скачивание. {still} из {total} имеют сборку за последние {days} дней.",
    family_h1: "{family}: сборки по устройствам",
    family_lead:
      "<b>{total}</b> устройств в каталоге, у <b>{still}</b> есть сборка за последние {days} дней. Новая сборка: <b>{newest}</b>.",
    family_upstream: "Откуда эти сборки: {source}.",
    family_nostale: "Ни у одного устройства этого семейства нет сборки за последние {days} дней.",
    still_head: "Собираются сейчас",
    still_note: "Сборка за последние {days} дней, сначала самые новые.",
    dormant_head: "Нет сборок за последние {days} дней",
    dormant_note:
      "Эти устройства всё ещё в каталоге, но семейство не выпускало для них сборку {days} дней. Показана дата последней сборки, которая есть в каталоге.",
    checksum_note: "Это семейство не публикует SHA-256, поэтому столбца с контрольной суммой нет. Если источник публикует MD5 или ничего, это указано на странице устройства.",
    empty_family: "В каталоге пока ничего нет для этого семейства.",
    th_model: "Модель",
    th_brand: "Бренд",
    th_models: "Модели",
    th_files: "Ссылки на файлы",
    th_official_pages: "Официальные страницы",
    th_provenance: "Где лежит файл",
    prov_vendor: "Сервер производителя",
    prov_drive: "Google Drive",
    prov_page: "Официальная страница",
    prov_mirror: "Сторонний миррор",
    prov_archive: "Internet Archive",
    prov_cloud: "Облачный диск",
    prov_other: "Другой хост",
    prov_none: "Нет ссылки",
    legend_head: "Что означают метки",
    legend_vendor: "Сервер производителя: файл лежит на собственном сервере загрузок производителя.",
    legend_drive:
      "Google Drive, загрузка сообщества: файл загружен на Google Drive источником, который читает этот каталог, а не производителем. Это не загрузка производителя, и если её уберут, ссылка перестанет работать. Все строки архива стоковых прошивок с датой до 2016 года именно такие, поэтому эта дата — дата загрузки сообществом, а не публикации производителем.",
    legend_page:
      "Официальная страница: производитель публикует версию, а не файл. Ссылка открывает страницу производителя, а файл приходит через его программу или обновление.",
    legend_mirror: "Сторонний миррор: миррор, который хранит файлы производителя. Не собственный сервер производителя.",
    legend_cloud: "Облачный диск: загрузка на файлообменник, сделанная источником, который читает этот каталог.",
    legend_other: "Другой хост: каталог не может отнести этот хост ни к производителю, ни к известному сервису.",
    fw_title: "Архив стоковых прошивок: {total} моделей, {brands} брендов | Doctor Fix Pro",
    fw_desc:
      "Стоковые прошивки для {total} моделей Android от {brands} брендов: версия, дата сборки, размер, где именно лежит файл и ссылка на него. Все модели перечислены, ничего не перезалито.",
    fw_h1: "Архив стоковых прошивок",
    fw_lead:
      "<b>{total}</b> моделей от <b>{brands}</b> брендов, по строке на модель: самая новая сборка, которую публикует источник, с версией, датой, размером и ссылкой на файл. <b>{files}</b> из этих строк ведут прямо на файл, остальные открывают страницу производителя.",
    fw_note_drive:
      "Где в строке написано Google Drive, файл загружен источником, который читает каталог, а не производителем телефона. Таких строк <b>{drive}</b> из {total}. Метки ниже объясняют каждую.",
    fw_note_one_file:
      "Источник публикует один файл на модель, самую новую сборку, поэтому у большинства моделей одна строка. Своя страница есть только у модели, для кодового имени которой в каталоге есть кастомные сборки: <b>{models}</b> из {total}. Остальные перечислены на странице бренда.",
    fw_note_pages:
      "<b>{pages}</b> строк ведут на собственную страницу производителя вместо файла, потому что этот производитель публикует версию, а не загрузку.",
    brand_title: "Стоковые прошивки {brand}: {total} моделей | Doctor Fix Pro",
    brand_desc:
      "Стоковые прошивки для {total} моделей {brand}: версия, дата сборки, размер, где лежит файл и прямая ссылка. Ничего не перезалито.",
    brand_h1: "Стоковые прошивки {brand}",
    brand_lead: "<b>{total}</b> моделей, по самой новой сборке на модель. Самая новая в списке: <b>{newest}</b>.",
    brand_note:
      "Каждая строка — самая новая сборка, которую источник публикует для этой модели. {pages} из этих строк ведут на страницу производителя вместо файла.",
    model_title: "Прошивка {brand} {name} ({code}) | Doctor Fix Pro",
    model_desc:
      "Стоковая прошивка для {brand} {name} ({code}): версия {version}, дата сборки {date}, где лежит файл и ссылка, а также кастомные сборки каталога для того же кодового имени.",
    model_lead: "Стоковая прошивка, которая есть в каталоге для кодового имени <b>{code}</b>, и что ещё для него доступно.",
    model_roms_head: "Кастомные сборки для этого кодового имени",
    model_roms_lead: "Семейств со сборками для этого устройства: <b>{n}</b>. Новая кастомная сборка в каталоге: <b>{newest}</b>.",
    model_noroms: "Кастомных ROM для этого кодового имени в каталоге пока нет.",
    model_note_samsung:
      "Samsung публикует запись о сборке, а не файл: эту прошивку получают через Smart Switch или через обновление на самом телефоне.",
    model_note_expire:
      "Производитель публикует версию, а не прямой файл: его ссылки истекают, поэтому строка открывает страницу производителя.",
    model_note_drive:
      "Файл загружен на Google Drive источником, который читает каталог, а не производителем телефона. Это не загрузка производителя и здесь не перезалито.",
    model_note_mirror: "Файл лежит на стороннем мирроре, а не на сервере производителя.",
    roms_note_window: "«Собираются сейчас» значит сборку за последние {days} дней, считая от дня написания этой страницы.",
  },
  /* es, pt, id live in build/i18n-extra.mjs: one file per translation pass,
     keyed the same way, so a language can be finished without touching this. */
  es: EXTRA.ES,
  pt: EXTRA.PT,
  id: EXTRA.ID,
};

/** Look a label up, falling back to English. */
export function t(lang, key, vars) {
  const table = STR[lang] || STR.en;
  const value = table[key] != null ? table[key] : STR.en[key];
  return vars ? fmt(value, vars) : value;
}

/* ------------------------------------------------------------ navigation */

/**
 * The sections, in the order they were built. `file` is the page as it sits in
 * the repository; a link is only rendered when that file exists.
 */
export const SECTIONS = [
  { file: "flash.html", key: "nav_flash" },
  { file: "roms/index.html", key: "nav_roms" },
  { file: "firmware/index.html", key: "nav_stock" },
  { file: "tools/index.html", key: "nav_tools" },
  { file: "check/index.html", key: "nav_check" },
  { file: "compare.html", key: "nav_compare" },
  { file: "errors.html", key: "nav_errors" },
  { file: "posts.html", key: "nav_guides" },
];

const exists = async (path) => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

/** Which section pages exist in the tree right now. */
export async function presentSections(root) {
  const out = new Set();
  for (const section of SECTIONS) {
    if (await exists(join(root, section.file))) out.add(section.file);
  }
  return out;
}

/** The href of a section page as seen from a page `up` levels deep. */
export const sectionHref = (up, file, lang = "en") =>
  lang === "en" ? `${up}${file}` : `${up}${lang}/${file}`;

/**
 * The header. Same markup as the hub and the brand pages: mark, name, then the
 * buttons. The last button sits on the right (`.spacer`), as on those pages.
 */
function header({ up, lang, present, page }) {
  // One header definition for the whole site: chrome.mjs owns the markup, the
  // section list and the labels, so a new section is added in one place.
  const active = String(page || "").split("/")[0].replace(/\.html$/, "");
  const id = active === "firmware" ? "stock" : active === "index" ? "index" : active;
  return renderHeader({ base: up, active: id, locale: lang });
}

/* --------------------------------------------------------------- the page */

const PAGE_CSS = `<style>
  .lang-switch{display:inline-flex;flex-shrink:0;gap:4px;align-items:center;margin-inline-start:8px;font-size:12px}
  .theme-toggle{border:1px solid var(--line);background:var(--card);color:var(--muted);border-radius:8px;padding:6px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto}
  .theme-toggle:hover{color:var(--accent-fg)}
  .lang-switch .lang-link{border:1px solid var(--line);border-radius:999px;padding:3px 9px;color:inherit;text-decoration:none;line-height:1.6}
  .lang-switch .lang-link.is-current{background:var(--accent-tint);border-color:var(--accent-line);font-weight:700}
  .sections{display:flex;flex-wrap:wrap;gap:6px;margin:var(--s5) 0 0;padding:0;list-style:none}
  .sections a{display:block;border:1px solid var(--line);border-radius:999px;padding:4px 11px;font-size:var(--t-12);background:var(--card)}
  .tblwrap{overflow-x:auto;margin:0 0 var(--s4)}
  .tbl.facts tbody th{width:34%; text-align:start; font-size:var(--t-12); color:var(--muted); font-weight:600; text-transform:uppercase; letter-spacing:.04em}
  @media(max-width:620px){ .tbl.facts tbody th{width:auto; padding:0; border:0} }
  .jump{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 var(--s5);padding:0;list-style:none}
  .jump a{display:block;min-width:30px;text-align:center;border:1px solid var(--line);border-radius:7px;padding:4px 7px;font-size:var(--t-12);color:var(--muted)}
  h2 .n{color:var(--muted);font-weight:400;font-size:var(--t-13);margin-inline-start:6px}
  .legend{margin:0 0 var(--s5);padding:0;display:grid;gap:6px}
  .legend dt{font-weight:650;color:var(--ink);font-size:var(--t-13)}
  .legend dd{margin:0 0 var(--s2);color:var(--muted);font-size:var(--t-13);max-width:78ch}
  .lead b{color:var(--ink)}
  .note{color:var(--muted);font-size:var(--t-13);margin:0 0 var(--s4);max-width:78ch}
  .note a{color:var(--accent-fg)}
  .count{font-variant-numeric:tabular-nums}
  @media(max-width:620px){
    .header-in{flex-wrap:nowrap;height:auto;padding-block:8px}
    .header-in .brand span{display:none}
    .header-in a.btn{display:none}
    .lang-switch{margin-inline-start:auto}
  }
  [dir="rtl"] table th,[dir="rtl"] table td{text-align:right}
  [dir="rtl"] .sections,[dir="rtl"] .crumbs{direction:rtl}
</style>`;

/**
 * Render one page of a reference section.
 *
 * `page` is the page's path inside the repository ("roms/lineageos.html"), used
 * for the canonical URL, the hreflang block and the language switch; `up` is
 * the relative prefix back to the site root for this language.
 */
export function renderSectionPage({
  lang = "en",
  page,
  up = "../",
  present = new Set(),
  title,
  desc,
  h1,
  lead = "",
  crumbs = [],
  body = "",
  generated = "",
}) {
  const dir = dirFor(lang);
  const canonical = pageUrl(page, lang);
  const crumbHtml = crumbs.length
    ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="${esc(
        sectionHref(up, "index.html", lang)
      )}">${t(lang, "crumb_index")}</a>${crumbs
        .map((c) =>
          c.href ? `<span>/</span><a href="${esc(c.href)}">${esc(c.label)}</a>` : `<span>/</span>${esc(c.label)}`
        )
        .join("")}</nav>`
    : "";
  const sectionsHtml = `<ul class="sections">${SECTIONS.filter((s) => present.has(s.file))
    .map(
      (s) =>
        `<li><a href="${esc(sectionHref(up, s.file, lang))}">${t(lang, s.key)}</a></li>`
    )
    .join("")}</ul>`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
${hreflangBlock(page)}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Doctor Fix Pro">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0f1317">
<meta name="color-scheme" content="dark light">
${THEME_HEAD}
<link rel="stylesheet" href="${esc(up)}device/device.css">
<style>${THEME_CSS}</style>
${PAGE_CSS}
</head>
<body>
${header({ up, lang, present, page })}

<main class="wrap">
  ${crumbHtml}
  <div class="hero">
    <h1>${h1}</h1>
  </div>
  ${lead ? `<p class="sub lead">${lead}</p>` : ""}
${body}
</main>

<footer class="footer">
  <div class="wrap foot-top">
    <div class="foot-brand">
      <span class="mark" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 32 32" fill="none">
          <path d="M13.5 6h5v7.5H26v5h-7.5V26h-5v-7.5H6v-5h7.5z" fill="#2fb6cc"/>
        </svg>
      </span>
      <div>
        <strong>Doctor Fix Pro</strong>
        <span>${t(lang, "tagline")}</span>
      </div>
    </div>
    ${FOOTER_LINKS_HTML}
  </div>
  <div class="wrap foot-legal">
    <p>${sectionsHtml}</p>
    <p>${t(lang, "generated", { date: esc(generated) })} <a href="${esc(
      sectionHref(up, "index.html", lang)
    )}">${t(lang, "back_index")}</a>.</p>
    <p class="foot-risk">${t(lang, "risk")}</p>
    <p><a class="foot-broken" href="https://t.me/doctorfixpro_group" target="_blank" rel="noopener noreferrer">${t(
      lang,
      "broken"
    )}</a></p>
    <p class="copy">&copy; ${esc(String(generated || "").slice(0, 4) || "2026")} Doctor Fix Pro</p>
  </div>
</footer>
${THEME_SCRIPT}
</body>
</html>
`;
}

/** Write one page in English, Arabic and Russian. Returns the file count. */
export async function writeSectionPage({ root, page, render, present, generated, langs = TWIN_LANGS }) {
  const targets = [
    { lang: "en", file: join(root, page), up: upFor(page) },
    ...langs.map((l) => ({
      lang: l.code,
      file: join(root, l.code, page),
      up: upFor(`${l.code}/${page}`),
    })),
  ];
  let written = 0;
  for (const target of targets) {
    const html = render({ lang: target.lang, up: target.up, present, generated });
    await mkdir(dirname(target.file), { recursive: true });
    await writeFile(join(target.file), html);
    written += 1;
  }
  return written;
}

/** "../" per directory level of a repository path. */
export const upFor = (page) => "../".repeat(String(page).split("/").length - 1);

/** Sitemap entries for a page and its two twins, with the page's real date. */
export function sectionSitemapEntries(page, lastmod, { changefreq = "weekly", priority = "0.7", langs = LOCALES } = {}) {
  return langs.map((l) => ({
    loc: pageUrl(page, l.code),
    lastmod,
    changefreq,
    priority,
  }));
}
