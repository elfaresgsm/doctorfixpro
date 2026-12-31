/**
 * Doctor Fix Pro - guides published as posts
 * ---------------------------------------------------------------------------
 * A post can target a device codename. When it does, that device's page links
 * to the post, so a visitor who lands on the builds page can read the guide
 * for that device, and the post gets a link from a page that is already
 * indexed. The map lives in data/articles.json and is written when a post is
 * published, so the two can never disagree about which post belongs to which
 * device.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const ARTICLES_PATH = "data/articles.json";

/**
 * Read the codename -> post map. A missing or broken file is not a build
 * failure: the pages simply carry no guide link that run.
 */
export async function readArticles(root) {
  let raw;
  try {
    raw = await readFile(join(root, ARTICLES_PATH), "utf8");
  } catch {
    return {};
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  const map = (data && data.codenames) || {};
  const out = {};
  for (const [code, entry] of Object.entries(map)) {
    if (!entry || !entry.slug) continue;
    out[String(code).toLowerCase()] = {
      slug: String(entry.slug),
      title: entry.title ? String(entry.title) : "",
      lang: entry.lang ? String(entry.lang) : "en",
    };
  }
  return out;
}

