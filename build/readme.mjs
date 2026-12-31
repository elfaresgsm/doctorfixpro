#!/usr/bin/env node
/**
 * Doctor Fix Pro - the public repository's README.
 * ---------------------------------------------------------------------------
 * The public repository holds only the generated site, so its README is
 * generated too: this writes README.public.md here, and the publish step copies
 * it over README.md in the public repository. Every count in it comes from the
 * rows this run built, so the numbers cannot go stale and nobody has to edit
 * the README by hand.
 *
 * The image (readme-index.png) is hand-made and lives only in the public
 * repository. It is not part of the generated set and is never replaced or
 * deleted by the publish step.
 */

import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const STOCK_FAMILY = "Stock firmware";
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_AR = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

const count = (v) => Number(v).toLocaleString("en-US");

function monthYear(iso, months = MONTHS) {
  const [y, m] = String(iso).split("-").map(Number);
  if (!y || !m) return "";
  return `${months[m - 1]} ${y}`;
}

export async function writeReadme({ root, rows, sections, generated }) {
  const stock = rows.filter((r) => r.f === STOCK_FAMILY);
  const dates = rows.map((r) => String(r.b || "")).filter(Boolean).sort();
  const families = sections.map((s) => s.name);
  const familyList = families.length
    ? `${families.slice(0, -1).join(", ")} and ${families[families.length - 1]}`
    : "";
  const first = dates.length ? monthYear(dates[0]) : "";
  const firstAr = dates.length ? monthYear(dates[0], MONTHS_AR) : "";
  // Same definition as the site's Devices stat: unique device names, folded to
  // lower case, stock rows included, so the two numbers always agree.
  const devices = count(new Set(rows.map((r) => String(r.d).toLowerCase())).size);
  const brands = count(new Set(stock.map((r) => r.r)).size);
  const builds = count(rows.length);
  const famCount = count(families.length);
  const stockCount = count(stock.length);

  const body = `# Doctor Fix Pro - Android ROM, recovery and stock firmware index

[![Live site](https://img.shields.io/website?url=https%3A%2F%2Fdoctorfixpro.vercel.app%2F&label=live%20site&up_message=online&down_message=offline)](https://doctorfixpro.vercel.app/)
[![Last build](https://img.shields.io/github/last-commit/elfaresgsm/doctorfixpro?label=last%20build)](https://github.com/elfaresgsm/doctorfixpro/commits/main)
[![Builds in the index](https://img.shields.io/badge/builds-${builds.replace(/,/g, "%2C")}-blue)](https://doctorfixpro.vercel.app/)
[![License](https://img.shields.io/github/license/elfaresgsm/doctorfixpro?label=license)](LICENSE)

**Every fresh Android build, in one clean index.** Nightly ROMs, recoveries and vendor firmware for Android phones and tablets, grouped by family, with the build date and the file size on every row and a download link that goes straight to the server that hosts the file.

[![Open the index](https://img.shields.io/badge/OPEN_THE_INDEX-live-0e7490?style=for-the-badge)](https://doctorfixpro.vercel.app/)
[![What is new today](https://img.shields.io/badge/WHAT%27S_NEW-today-1f6feb?style=for-the-badge)](https://doctorfixpro.vercel.app/new.html)
[![Stock firmware](https://img.shields.io/badge/STOCK_FIRMWARE-${brands.replace(/,/g, "%2C")}_brands-6e40c9?style=for-the-badge)](https://doctorfixpro.vercel.app/stock.html)

![The Doctor Fix Pro index with a codename typed in the search box](readme-index.png)

## What it is

Doctor Fix Pro collects what the ROM projects and the manufacturers publish for Android devices and puts it in one searchable index. Search a device name or a codename, narrow the list by build date, then download the file from the source that hosts it. No account, no ad page, no shortener.

Today the index holds **${builds} builds across ${famCount} families and ${devices} devices**, with build dates from ${first} to today. Stock firmware adds **${stockCount} models across ${brands} brands**, one row per model.

Families in the index: ${familyList}.

## Quick start

1. **Open the index** - [doctorfixpro.vercel.app](https://doctorfixpro.vercel.app/).
2. **Search your device or its codename** - for example "Pixel 7", "alioth" or "sake". The list narrows as you type, and the date menu limits it to one day when you want the newest build or one you know already works.
3. **Download from the source** - every row links to the file on the project's own mirror or the vendor's server. Nothing passes through this repository.

Looking for vendor firmware? The [stock firmware page](https://doctorfixpro.vercel.app/stock.html) lists models by brand instead of codename.

## What makes it different

- **Direct download links.** Every row links to the file on the mirror or vendor source that hosts it. No landing pages and no link shorteners.
- **Rebuilt through the day.** The site is regenerated several times a day, so a build that lands in the morning is listed the same day instead of the next.
- **The build date is on every row.** You can see which day a build comes from and filter the whole index down to that date.
- **Stock firmware next to the custom ROMs.** Vendor firmware for ${brands} brands sits in the same index, with version, build date and size for each model.
- **One page per device and per brand.** Each codename gets a page listing its builds, and each brand gets a page listing its models.

## Pages

| Page | What it shows |
| --- | --- |
| [Index](https://doctorfixpro.vercel.app/) | Everything, searchable by device, codename or build date |
| [What's new today](https://doctorfixpro.vercel.app/new.html) | The builds picked up on the current day, by family |
| [Stock firmware](https://doctorfixpro.vercel.app/stock.html) | Vendor firmware, listed by brand |

## How it works

Every project and every vendor publishes its builds in its own way. A scheduled job asks those sources what they have published, normalizes the answers into one record set, and rebuilds the static pages from it: the index, the what's new page, one page per device and one page per stock brand. The result is plain HTML served by GitHub Pages, so it loads fast and works without an account.

The files themselves are never copied or re-hosted here. Every download link points at the original server, and the site only indexes what those servers publish.

## About this repository

This repository holds the generated site only. The build code is not public, and issues and pull requests are not used here: everything in it is written by the build and replaced on the next run. If a row, a link or a device is wrong, the quickest way to reach me is the [Telegram group](https://t.me/doctorfixpro_group).

## License and disclaimer

The site and the data in this repository are released under [CC0 1.0](LICENSE): copy them, mirror them, reuse them, no attribution needed. The builds and the firmware are not ours and keep the license of the project or the vendor that published them.

Doctor Fix Pro is not affiliated with Google, LineageOS, crDroid or any device vendor.

---

## بالعربية

**دوكتر فيكس برو (Doctor Fix Pro)** فهرس واحد يجمع بناءات أندرويد الليلية والريكفري وفيرموير الشركات، مرتبة حسب العائلة، مع تاريخ البناء وحجم الملف في كل سطر، ورابط تحميل مباشر إلى السيرفر الذي يستضيف الملف.

الموقع: https://doctorfixpro.vercel.app/

### ما هو

يجمع المشروع ما تنشره فرق الرومات والمصنّعون من بناءات لأجهزة أندرويد، ويضعها في فهرس واحد قابل للبحث. تبحث باسم الجهاز أو بالكودنيم، وتضيّق القائمة بتاريخ البناء، ثم تحمّل الملف من المصدر الذي يستضيفه. بلا حساب، وبلا صفحة إعلانات، وبلا مختصرات روابط.

يضم الفهرس اليوم **${builds} بناءً ضمن ${famCount} عائلة و${devices} جهازًا**، وتواريخ البناء تمتد من ${firstAr} حتى اليوم. ويضيف قسم فيرموير الشركات **${stockCount} طرازًا ضمن ${brands} علامة تجارية**، سطر واحد لكل طراز.

العائلات في الفهرس: ${familyList}.

### البداية السريعة

1. **افتح الفهرس** - [doctorfixpro.vercel.app](https://doctorfixpro.vercel.app/).
2. **ابحث باسم الجهاز أو بالكودنيم** - مثل "Pixel 7" أو "alioth" أو "sake". القائمة تضيق أثناء الكتابة، وقائمة التاريخ تحصر النتائج في يوم واحد عندما تريد أحدث بناء أو بناءً تعرف أنه يعمل.
3. **حمّل من المصدر** - كل سطر يقود إلى الملف على مرآة المشروع أو سيرفر الشركة. لا يمر أي ملف عبر هذا المستودع.

تبحث عن فيرموير الشركة؟ [صفحة فيرموير الشركات](https://doctorfixpro.vercel.app/stock.html) ترتب الطرازات حسب العلامة التجارية بدل الكودنيم.

### لماذا يختلف

- **روابط تحميل مباشرة.** كل سطر يقود إلى الملف على المرآة أو مصدر الشركة الذي يستضيفه، بلا صفحات وسيطة وبلا مختصرات روابط.
- **يُعاد بناؤه أكثر من مرة في اليوم.** الموقع يُولَّد من جديد عدة مرات يوميًا، فالبناء الذي يصدر صباحًا يظهر في اليوم نفسه لا في اليوم التالي.
- **تاريخ البناء في كل سطر.** ترى من أي يوم جاء البناء، وتستطيع حصر الفهرس كله على ذلك التاريخ.
- **فيرموير الشركات بجانب الرومات.** فيرموير ${brands} علامة تجارية في الفهرس نفسه، مع الإصدار وتاريخ البناء والحجم لكل طراز.
- **صفحة لكل جهاز ولكل علامة تجارية.** كل كودنيم له صفحة تجمع بناءاته، وكل علامة تجارية لها صفحة تجمع طرازاتها.

### الصفحات

| الصفحة | ما تعرضه |
| --- | --- |
| [الفهرس](https://doctorfixpro.vercel.app/) | كل شيء، مع البحث بالجهاز أو الكودنيم أو تاريخ البناء |
| [الجديد اليوم](https://doctorfixpro.vercel.app/new.html) | البناءات التي صدرت في اليوم الحالي، حسب العائلة |
| [فيرموير الشركات](https://doctorfixpro.vercel.app/stock.html) | فيرموير المصنّعين، مرتبًا حسب العلامة التجارية |

### كيف يعمل

لكل مشروع ولكل شركة طريقة خاصة في نشر بناءاته. مهمة مجدولة تسأل تلك المصادر عما نشرته، وتوحّد الإجابات في مجموعة سجلات واحدة، ثم تعيد توليد الصفحات الثابتة منها: الفهرس، وصفحة الجديد اليوم، وصفحة لكل جهاز، وصفحة لكل علامة تجارية. النتيجة صفحات HTML ثابتة يستضيفها GitHub Pages، فتفتح بسرعة وتعمل بلا حساب.

الملفات نفسها لا تُنسخ ولا تُستضاف هنا. كل رابط تحميل يقود إلى السيرفر الأصلي، والموقع يفهرس ما تنشره تلك السيرفرات فقط.

### عن هذا المستودع

هذا المستودع يحمل الموقع المولَّد فقط. كود البناء غير منشور، ولا تُستخدم هنا المشكلات (Issues) ولا طلبات الدمج (Pull requests): كل ما فيه يكتبه البناء ويُستبدل في التشغيل التالي. وإذا كان هناك سطر أو رابط أو جهاز خطأ، فأسرع طريقة للوصول إليّ هي [مجموعة تيليجرام](https://t.me/doctorfixpro_group).

### الترخيص وإخلاء المسؤولية

الموقع والبيانات في هذا المستودع منشورة تحت [CC0 1.0](LICENSE): انسخها أو خذ نسخة منها أو أعد استخدامها دون الحاجة إلى ذكر المصدر. أما البناءات والفيرموير فليست ملكنا، وتحتفظ بترخيص المشروع أو الشركة التي نشرتها.

دوكتر فيكس برو غير تابع لـ Google أو LineageOS أو crDroid أو أي مصنّع أجهزة.
`;

  const path = join(root, "README.public.md");
  await writeFile(path, body);
  return { path, bytes: Buffer.byteLength(body), generated };
}

