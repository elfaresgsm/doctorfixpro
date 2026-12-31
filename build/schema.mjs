/**
 * Doctor Fix Pro - structured data the site can stand behind
 * ---------------------------------------------------------------------------
 * Two site-wide nodes, added to every page the build writes:
 *
 *   Organization  who publishes the site (the only identity claim it makes)
 *   WebSite       the site itself, with the search action pointed at /lookup/
 *
 * The rule for everything in this file: mark up only what the page shows. No
 * ratings, no prices, no availability, no "offers" - the site sells nothing and
 * a made-up aggregateRating is the kind of markup Google penalises.
 *
 * Device pages carry their own build list (device-pages.mjs): one
 * SoftwareApplication per downloadable row with name, softwareVersion,
 * datePublished, fileSize in bytes and downloadUrl. This module only adds the
 * publisher and the site, so a page never ends up with two competing claims.
 *
 * Idempotent: a page that already carries the WebSite @id is left alone, so the
 * pass can run on every build without stacking nodes.
 *
 * Node 20+, no dependencies.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { SITE_URL } from "./device-pages.mjs";

const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;

/** Who publishes the site. Nothing here that the footer does not say. */
export const ORGANIZATION = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": ORG_ID,
  name: "Doctor Fix Pro",
  url: `${SITE_URL}/`,
  description:
    "An index of Android custom ROM builds, recoveries and stock firmware files, one page per device, linking to the file its source publishes.",
  sameAs: ["https://t.me/doctorfixpro_group"],
};

/** The site, and its search box: /lookup/ is the search the site actually has. */
export const WEBSITE = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": SITE_ID,
  name: "Doctor Fix Pro",
  url: `${SITE_URL}/`,
  inLanguage: ["en", "ar", "ru"],
  publisher: { "@id": ORG_ID },
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${SITE_URL}/lookup/?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

const script = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

/** The two site nodes as markup. */
export const siteLdHtml = () => `${script(ORGANIZATION)}\n${script(WEBSITE)}`;

/**
 * A page that lists things: the ROM family pages, the brand pages, the flash
 * hub, the device list. It says what the page is and which site it belongs to.
 * The name comes from the page's own heading, so the markup cannot drift from
 * the page; no counts and no items are claimed here, because the page's own
 * ItemList (device pages) or its table is the thing that lists them.
 */
export function collectionNode(html, path) {
  const rel = path.replace(/\\/g, "/");
  const isCollection =
    /(^|\/)(roms|firmware|stock|tools|errors|lookup)\/?(index\.html)?$/.test(rel) ||
    /(^|\/)(roms|firmware|stock)\/.+\.html$/.test(rel) ||
    /(^|\/)(flash|devices|errors|tools|compare|check)\.html$/.test(rel);
  if (!isCollection) return "";
  const h1 = (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1];
  const name = h1 ? h1.replace(/<[^>]+>/g, "").trim() : "";
  const url = (/<link rel="canonical" href="([^"]+)"/.exec(html) || [])[1] || "";
  if (!name || !url) return "";
  const node = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    url,
    isPartOf: { "@id": SITE_ID },
    publisher: { "@id": ORG_ID },
  };
  const desc = (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1];
  if (desc) node.description = desc.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return script(node);
}

/**
 * Add the site nodes to one page. A page that already has them is returned
 * unchanged, so the pass is safe to run over the whole tree on every build.
 */
export function stampSiteLd(html, path = "") {
  if (!html.includes("</head>")) return html;
  const site = html.includes(SITE_ID) ? "" : siteLdHtml();
  const extra = path && !html.includes('"CollectionPage"') ? collectionNode(html, path) : "";
  if (!site && !extra) return html;
  return html.replace("</head>", `${site}${site && extra ? "\n" : ""}${extra}\n</head>`);
}

/** Every .html file under root, the twins included. */
async function htmlFiles(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      await htmlFiles(path, out);
    } else if (extname(entry.name) === ".html") {
      out.push(path);
    }
  }
  return out;
}

/** Stamp every page. Returns how many were changed and how many were read. */
export async function stampTree(root) {
  const files = await htmlFiles(root);
  let changed = 0;
  for (const file of files) {
    const html = await readFile(file, "utf8");
    const next = stampSiteLd(html, file.slice(String(root).length + 1));
    if (next !== html) {
      await writeFile(file, next);
      changed += 1;
    }
  }
  return { pages: files.length, changed };
}
