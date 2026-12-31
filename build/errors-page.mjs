/**
 * Doctor Fix Pro - flashing errors and what they mean
 * ---------------------------------------------------------------------------
 * A page of the messages the flashing tools actually print, what each one
 * means in practice, and what to do next.
 *
 * The honesty rules this page lives by:
 *   1. It says at the top that these are field notes, not vendor
 *      documentation: neither Samsung nor MediaTek publishes a reference for
 *      their service tools' messages.
 *   2. An entry never asserts a cause it cannot support. Where the cause
 *      depends on the device, the entry says what to check instead, and the
 *      page marks those entries.
 *   3. The message text is quoted as the tool prints it, because that is what
 *      someone is searching for.
 *
 * The entries live in data/errors.json so the page is generated and cannot
 * drift from the file. English only for now: the entries are prose, and prose
 * translated by a machine is the one thing this page cannot afford.
 *
 * Node 20+, no dependencies.
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SITE_URL } from "./device-pages.mjs";
import { esc, presentSections, renderSectionPage } from "./section-chrome.mjs";

const STR = {
  title: "Flashing errors: what Odin, SP Flash Tool and fastboot are telling you | Doctor Fix Pro",
  desc: "The messages Odin, SP Flash Tool and fastboot print when a flash fails, what each one means in practice, and what to do next. Field notes, not vendor documentation.",
  h1: "Flashing errors and what they mean",
  lead: "The messages these tools actually print, what each one means, and the next step. <b>{entries}</b> entries across <b>{groups}</b> tools.",
  honesty_h: "How to read this page",
  honesty_p:
    "These are field notes from practice, not vendor documentation. Samsung does not document Odin and MediaTek does not document SP Flash Tool, so there is no reference to quote. A code can have more than one cause: the tool prints one line, and the reason behind it depends on the phone, the package and the cable. Where a cause is not certain, the entry says what to check rather than asserting one, and those entries are marked.",
  unsure: "Cause depends on the device: check the things listed before assuming the worst.",
  means: "What it means",
  fix: "What to do",
  jump: "Jump to",
  field_notes: "Field notes, checked {date}.",
  warn_h: "Before you flash anything",
  warn_p:
    "A bootloader unlock wipes the phone. A wrong package can leave a phone that will not boot, and a phone that will not boot is not always recoverable at home. Back up what you can first, and write down the exact model number before you download anything.",
};

const t = (key, vars) =>
  vars
    ? String(STR[key]).replace(/\{(\w+)\}/g, (w, k) => (vars[k] != null ? String(vars[k]) : w))
    : STR[key];

function entryHtml(entry) {
  return `  <article class="err" id="${esc(slug(entry.message))}">
    <h3><code>${esc(entry.message)}</code></h3>
    <p><strong>${esc(t("means"))}:</strong> ${esc(entry.means)}</p>
    <p><strong>${esc(t("fix"))}:</strong> ${esc(entry.fix)}</p>
    ${entry.certain === false ? `<p class="small unsure">${esc(t("unsure"))}</p>` : ""}
  </article>`;
}

const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

export async function writeErrorsPage({ root, generated = "" }) {
  let data;
  try {
    data = JSON.parse(await readFile(join(root, "data", "errors.json"), "utf8"));
  } catch (err) {
    console.log(`errors: data/errors.json could not be read (${err.message}); no page written`);
    return { pages: 0, written: 0, entries: 0, entries_meta: [] };
  }
  const groups = (data.groups || []).filter((g) => g.entries && g.entries.length);
  const count = groups.reduce((n, g) => n + g.entries.length, 0);

  const jump = `<p class="small">${esc(t("jump"))}: ${groups
    .map((g) => `<a href="#${esc(g.id)}">${esc(g.title)}</a>`)
    .join(" &middot; ")}</p>`;
  const body = `${jump}
  <h2>${esc(t("honesty_h"))}</h2>
  <p class="sub">${esc(t("honesty_p"))}</p>
${groups
  .map(
    (group) => `  <h2 id="${esc(group.id)}">${esc(group.title)}</h2>
  <p class="sub">${esc(group.intro)}</p>
${group.entries.map(entryHtml).join("\n")}`
  )
  .join("\n")}
  <h2>${esc(t("warn_h"))}</h2>
  <p class="sub">${esc(t("warn_p"))}</p>
  <p class="small">${esc(t("field_notes", { date: data.checked || generated }))}</p>`;

  const html = renderSectionPage({
    lang: "en",
    page: "errors.html",
    up: "",
    present: await (async () => {
      const present = await presentSections(root);
      present.add("errors.html");
      return present;
    })(),
    title: t("title"),
    desc: t("desc"),
    h1: t("h1"),
    lead: t("lead", { entries: count, groups: groups.length }),
    crumbs: [{ label: t("h1") }],
    body: `${body}
<style>
  .err{margin:0 0 var(--s5); padding:14px 16px; border:1px solid var(--line); border-radius:var(--r-sm); background:var(--card)}
  .err h3{margin:0 0 var(--s2); font-size:var(--t-14)}
  .err h3 code{font-family:var(--mono); font-size:var(--t-13); color:var(--accent-fg); word-break:break-word}
  .err p{margin:0 0 var(--s2); max-width:82ch}
  .err .unsure{color:var(--warn-ink)}
</style>`,
    generated,
  });

  // English only, on purpose: the entries are prose, and a machine-translated
  // field note that gets a cause wrong is worse than no page. The twins land
  // when the entries are translated by hand, one group at a time.
  await writeFile(join(root, "errors.html"), html);
  return { pages: 1, written: 1, entries: count, groups: groups.length };
}

export function errorsSitemapEntries(generated = "") {
  return [{ loc: `${SITE_URL}/errors.html`, lastmod: generated, changefreq: "monthly", priority: "0.7" }];
}
