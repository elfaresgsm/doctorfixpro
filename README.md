# Doctor Fix Pro - build index

`index.html` is the site: one page in English, Arabic and Russian, served by
GitHub Pages from `main` / root at <https://elfaresgsm.github.io/doctorfixpro/>.

The build list is generated. A GitHub Action runs `build/build.mjs` once a day;
the script fetches the official sources and writes `data/build-data.b64` (the
rows, the panel history and the family list, as JSON that is gzipped and then
base64 encoded). The page downloads that payload, unzips it in the browser and
renders it, so `index.html` stays small however many rows there are, and the
data cannot be read or copied out of the repository as plain JSON.
The same run writes a static page per device, a daily "what's new" page with one
archived page per day, a plain-text post about the day's builds, plus
`sitemap.xml` and `robots.txt`, so a search engine can read the builds without
running the page's JavaScript. The workflow commits all of it when it changed, and Pages redeploys
on its own.

## Repositories

Two repositories, so the pipeline stays private while the site stays public.

| Repository | Visibility | What it holds |
| --- | --- | --- |
| `elfaresgsm/doctorfixpro-src` (this one) | private | Everything: the build code, the scrapers, the caches, this README and the workflow. |
| `elfaresgsm/doctorfixpro` | public | Only the generated site, served by GitHub Pages from `main` / root. No build code, no workflows, no history of them. |

The daily workflow here builds the site, commits the caches back to this
repository, then clones the public repository and replaces the generated files
in it (`index.html`, `device/`, `stock/`, `stock.html`, `new/`, `new.html`,
`new.css`, `data/build-data.b64`, `data/daily-post.txt`, `sitemap.xml`,
`robots.txt`). It pushes with a deploy key held as the `PUBLIC_DEPLOY_KEY`
secret, so no credential lives in either repository.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The site. Design, three languages, device panel, install guide, footer disclaimer and the analytics slot all live here. It carries no rows: it downloads `data/build-data.b64` and unzips it. The right-click menu is switched off on this page; nothing else is blocked. |
| `data/build-data.b64` | Generated: the rows, the build history for the panel, and the family list, as JSON gzipped and then base64 encoded. Written by the build, never edited by hand, and not readable as plain data. |
| `data/dumps-cache.json` | Generated: one entry per Android Dumps repo, so the daily run only reads the devices that changed. A partial index scan keeps the cached devices instead of dropping them. |
| `data/google-cache.json` | Generated: the newest builds per Pixel/Nexus codename, refreshed every three days. |
| `data/stock-cache.json` | Generated: the brand catalog and one parsed entry per model page for the stock firmware family, with the time it was last read, so the daily run re-reads a page only when it is due. Committed, so a failed fetch keeps the rows. |
| `data/telegram-cache.json` | Generated: the newest build per Xiaomi codename from the Telegram channel. |
| `data/device-names.json` | Generated, then committed: the codename to marketing name map the build resolved from Google's Play supported-devices list, for the codenames in this index. An offline run, or a run whose fetch fails, names the same devices from it. |
| `build/build.mjs` | The builder. Node 20, no dependencies. |
| `build/stock.mjs` | The stock firmware source: the romprovider catalog, the page parser and the row cache. `node build/stock.mjs --stats` reports coverage; `--fill` seeds the cache in place. |
| `build/device-pages.mjs` | Writes the per-device pages, `sitemap.xml` and `robots.txt`. `build.mjs` calls it after the rows pass validation. |
| `build/new-pages.mjs` | Writes the daily page, its archive and the plain-text post. `build.mjs` calls it after validation passes, before the device pages. |
| `device/<codename>.html` | Generated: one static page per device, with every build for it in a plain HTML table. |
| `device/device.css` | Generated: the device page styling. The colour tokens are copied out of `index.html` on every run, so the two cannot drift apart. |
| `new.html` | Generated: what the build picked up today, grouped by family, with a dated summary line and links to the last few day pages. Plain HTML, no JavaScript. |
| `new/<date>.html` | Generated: the same page kept for that day. A day page is written once and never rewritten, so the archive keeps the builds it published. |
| `new.css` | Generated: the few rules the daily pages add on top of `device/device.css`. |
| `data/daily-post.txt` | Generated: a plain-text post about today's builds, about 120 words, with a link to the site. Written for Moh to paste into Telegram or the blog; the build never posts it. |
| `sitemap.xml` | Generated: the home page, the daily page, every archived day and every device page, with `lastmod`. |
| `robots.txt` | Generated: allows every crawler and points at `sitemap.xml`. |
| `data/families.json` | The only file you edit by hand: family order, colours, and the rows for the families that have no API. |
| `.github/workflows/build.yml` | The daily job: builds here, then publishes the generated files to the public repository. |

## What the build collects

| Family | Source | How |
| --- | --- | --- |
| LineageOS | `download.lineageos.org/api` | Device list from `api/v1/devices`, then builds from `api/v2/devices/<codename>/builds`. Every device the API lists, newest build as the row, up to three builds per device kept for the panel. |
| Magisk | GitHub releases (`topjohnwu/Magisk`) | Newest stable release, the `Magisk-v*.apk` asset with its size and SHA-256. |
| GApps | GitHub releases (`MindTheGapps`), SourceForge RSS (NikGApps), GitHub releases (`litegapps/litegapps`) | One row per MindTheGapps repo, one row per Android version for the NikGApps core arm64 package, one row per version and architecture for LiteGApps. |
| crDroid | `crdroidandroid/android_vendor_crDroidOTA` | One JSON file per codename on branches 17.0 to 13.0. The newest build per device wins, with its SHA-256 and size. |
| Evolution X | `Evolution-X/OTA` (`cnb`) | `builds/<Device>.json`, newest build per device. |
| DerpFest | `DerpFest-AOSP/Updater-Stuff` (`master`) | One JSON file per device, newest build. |
| PixelOS | `PixelOS-AOSP/official_devices` (`sixteen`) | `API/updater/<codename>.json` for the build, `API/devices/<codename>.json` for the vendor and model name. |
| Matrixx | `Matrixx-Devices/android_vendor_MatrixxOTA` (`16.0`) | One JSON file per device, newest build. The feed publishes MD5 only, so the row carries no hash. |
| AxionOS | `AxionAOSP/official_devices` (`main`) | `OTA/VANILLA` and `OTA/GMS`, newest build per device. MD5 only, so no hash. |
| RisingOS Revived | `RisingOS-Revived/official_devices` (`fifteen`) | `OTA/device/{CORE,GAPPS,MICROG}`, newest build per device. |
| Android Dumps | `dumps.tadiphone.dev/dumps` | Community firmware dumps: one git repo per device, one branch per build fingerprint. The index page (50 repos a page) gives every repo and its latest fingerprint; that line is hashed into `data/dumps-cache.json`, so a device whose line is unchanged is never read again. A changed device has its page read for the newest commit date, and its tree read once for the main partition image. Rows are kept three years back, because for many phones the dump is the only build that exists. |
| Infinity X, Xiaomi firmware | `data/families.json` | Edited by hand. These have no usable API, so the rows live in the JSON instead of being scraped. The Xiaomi family also carries the Telegram source above, and keeps one row per device across both. |
| OrangeFox Recovery | `api.orangefox.download/v3` | One row per device, newest release from the bulk release feed (paged with `skip`); devices the bulk pages miss are asked for one by one. OrangeFox publishes MD5 only, so the row carries no hash. |
| Google factory images | `content-flashstation-pa.googleapis.com` | The endpoint Google's own flash tool uses. Its API key is read from `flash.android.com` on every run and never stored in the repo; the codename list lives in `data/families.json`. Results are cached for three days per device, and if Google stops answering the cached builds keep the family alive. The build date comes from the build id (`CP4A.261205.008.B2` -> 2026-12-05), so the Nexus-era builds without a dated id are skipped. |
| Nothing archive | GitHub releases (`spike0en/nothing_archive`) | One release per device build, tagged `<Device>_<version>-<yymmdd>-<hhmm>`. The newest release per device wins and the row links the firmware tarball (`.tar.zst` or the older `.7z`). |
| Motorola / Lenovo firmware | `mirrors.lolinet.com/firmware/lenomola` | lolinet is an h5ai mirror that also renders a plain HTML table with sizes and dates. One row per device folder (2023-2026), newest file across its carriers. No hashes. |
| Stock firmware | `romprovider.com` | One page per model across 57 brand listings, newest build only. The link must be a file: a manufacturer CDN file, or a Google Drive file turned into its download URL. A page whose only link is a MediaFire or Mega page is skipped, because that is a page, not a file, and a download behind an account or a login is never linked. A password the source prints for its own archive rides in the version cell. `data/stock-cache.json` keeps the parsed page per model, so a run reads only the pages that are due, and a page that fails keeps its last good row. Samsung has no free direct-file source and is not covered. |
| Xiaomi firmware (Telegram) | `t.me/s/miui_hyperos_download` | The channel page is server-rendered HTML: one post per device, region and build. Parsed posts are cached in `data/telegram-cache.json` by codename, so the daily run reads one page and older devices stay listed; the cache also refuses to re-read within an hour, and the first run pages back 50 pages to seed it. One row per device, the newest build across regions. |


Every GitHub feed family keeps one row per device: the newest build only, and
only builds from the last 540 days, so a codename that a ROM stopped building
three years ago does not sit in the index. The device file list comes from one
`api.github.com` tree call per repo branch and is reused; the JSON files
themselves come from `raw.githubusercontent.com`, which is not rate limited.
DerpFest and AxionOS publish no device name, so those rows borrow the name
another family lists for the same codename, and whatever is still codename-only
takes the marketing name Google's Play supported-devices list publishes for it
(see Device names below).

TWRP is **not** included. It has no API (`api.twrp.me` does not answer) and its
device index only exists as HTML, so there is no stable machine source to build
rows from.

## Device names

Android Dumps, the recovery mirror and the Motorola mirror publish a codename and
no marketing name, so those pages used to read `gts9 builds`. The build fills the
gap from Google's Play supported-devices list
(`https://storage.googleapis.com/play_public/supported_devices.csv`), the one
public list that maps Android codenames to the name a phone was sold under at
this scale: about 36,000 codenames, and it names most of the rows that had none.

- Only the codename and the marketing name are read. Google publishes the list
  without a stated licence, so nothing else is taken from it and the map kept in
  `data/device-names.json` is the small subset this index needs. A source that is
  licensed for reuse outright, such as the LineageOS wiki (CC BY-SA 3.0), covers a
  couple of hundred devices rather than thousands, so it cannot do this job.
- The brand goes in front when the marketing name does not carry it (`A79 5G` ->
  `Oppo A79 5G`), except where the name already starts with the brand's own
  sub-brand (`REDMI ...`, `moto ...`, `realme ...`).
- One codename is often sold under several names. The name the list gives most
  often wins. A codename with more than six different names, a name that lists
  several models, or a name that says nothing (`Android TV`, `Tablet`, `Bolt` for
  the codename `bolt`) is left alone, and that page stays codename-only.
- A name a family already publishes is never replaced: only rows whose `d` is
  empty or is the codename itself are filled.
- The map is committed, so `--offline` names the same devices and a fetch that
  fails keeps the last one.

## Running it locally

```bash
node build/build.mjs            # fetch, rebuild data/build-data.b64 and index.html
node build/build.mjs --check    # fetch and validate, do not write
node build/build.mjs --offline  # no network; reuse the rows already in data/build-data.b64
```

Every run also rewrites `device/`, `new.html`, `new.css`, `new/`, `data/daily-post.txt`,
`sitemap.xml` and `robots.txt`. `--check` writes none of them. An `--offline` run
rebuilds the daily page from the rows already in `data/build-data.b64`, which is
how the daily pages are tested without touching the network.

Set `GITHUB_TOKEN` to raise the GitHub API rate limit; the workflow does this
automatically.

The daily run takes about two minutes: the Android Dumps index scan is the slow
part, and the cache keeps it to that scan plus whatever changed. A run with no
cache reads one page per dump repo and takes around 25 minutes, writing
`data/dumps-cache.json` as it goes, so only the first run pays that.

A run that cannot reach a source, or whose result looks wrong (too few devices,
a row without a link, a bad checksum, a family that disappeared), exits non-zero
and writes nothing. A source that comes back empty does not blank its family:
the rows the last run published are kept. The workflow stops before the commit, so the last good
`index.html` stays live. A single device whose build call fails keeps its
previous row instead of disappearing.

## Editing the data by hand

`data/families.json` is plain JSON. Each family has an `id`, a `name` (the
section title), a `rom` (the ROM name shown in the table), a `color` for the
dot, a `source` and a `rows` array.

- `source: "lineageos"`, `"magisk"`, `"mindthegapps"`, `"nikgapps"`,
  `"litegapps"` or `"githubfeed"` - the rows come from the network; leave
  `rows` empty. A family that gathers several of them lists them in `sources`
  instead (the GApps family does this).
- `source: "githubfeed"` reads one JSON file per codename from a GitHub repo.
  Its `feed` block says where: `owner`, `repo`, `branch` (or `branches`, or
  `variants` for repos that keep a separate folder per package flavour), `dir`,
  which fields hold the date, link, size, hash and version, the name fields to
  join (`nameFields`), and `maxAgeDays` / `minRows` for the freshness window and
  the smallest result the build will accept. Adding another ROM that publishes
  per-device JSON files needs a config block, not new code.
- `source: "manual"` - the rows in `rows` are used as they are.

A row looks like this:

```json
{
  "d": "Xiaomi 13",
  "c": "fuxi",
  "f": "Xiaomi firmware",
  "r": "Xiaomi HyperOS",
  "v": "OS4.0.3.0.XMCCNXM",
  "b": "2026-12-27",
  "u": "https://xmfirmwareupdater.com/firmware/fuxi/stable/OS4.0.3.0.XMCCNXM/",
  "s": "https://t.me/XiaomiFirmwareUpdater/19597"
}
```

`d` device name, `c` codename, `f` family (must match the section name), `r` ROM
name, `v` version, `b` build date `YYYY-MM-DD`, `u` download link, `s` optional
source post. `z` (size in bytes), `h` (SHA-256) and `ri`/`rz` (recovery image and
its size) are optional and only shown when present.

Rows you add to a generated family are kept too; they are merged with the
fetched ones.

## How the page loads its rows

`index.html` carries only a stub between these two comments:

```
/* ==== BUILD DATA START: ... ==== */
var DATA = [], HISTORY = {}, SECTIONS = [];
var DATA_URL = "data/build-data.b64";
/* ==== BUILD DATA END ==== */
```

On load the page fetches `data/build-data.b64` and opens it with
`DecompressionStream("gzip")`: base64 to bytes, gunzip, then `JSON.parse`. The
payload holds `rows` (one per build, newest first), `history` (up to three
recent builds per LineageOS device, for the panel) and `sections` (family
order, names and colours). It renders each family 80 rows at a time behind a
"Show more" button, so the page stays quick with thousands of rows; search and
the date filter still run over every row and simply reset the paging. If the
payload cannot be fetched the page says so instead of showing an empty table,
and a browser without `DecompressionStream` (anything before Chrome 80, Safari
16.4 or Firefox 113) is told the browser is too old rather than left with a
blank page.

The rest of `index.html` - the design, the three languages, the device panel,
the guide, the meta tags - is hand maintained and never touched by
the build. The build leaves `index.html` alone while it still carries its rows
inline, so a run can never blank the live page before the page itself is
switched over.

## What is new today, and its archive

A device page only changes when that device gets a build, so on a quiet day
nothing on the site is new. The build writes a daily page for that reason:

- `new.html` - the builds dated today, grouped by family in the index's family
  order. Each family gets a heading with its colour and its count, then a table
  of device (linked to its device page), version, size and the download link,
  with the recovery image where the source publishes one. Above the tables sits
  one dated line: `28 December 2026: 54 new builds across 4 families - LineageOS
  31, Xiaomi firmware 19, crDroid 3 and Evolution X 1.` Families are listed
  biggest first in that line and in the page description; the tables keep the
  index's family order. The page is plain server-rendered HTML with no
  JavaScript, and it carries the same dark styling as the device pages, which it
  shares through `device/device.css` plus `new.css`.
- `new/<date>.html` - the same page kept for that day. The archive is the point:
  a day page is written once and never rewritten, because a later run no longer
  holds the rows of a day that has passed (the index keeps the newest build per
  device). `/new.html` links the last seven day pages; the sitemap lists every
  one of them, so the archive grows into a dated record of what each day shipped.
- A day with no builds is not invented. If today has nothing dated today, the
  page shows the newest day that does, with a note saying so, and writes the day
  page for that day if it is missing.
- `data/daily-post.txt` - a plain-text post of about 120 words with the day's
  count, the family breakdown, a few device names and a link to the site. The
  build writes it on every run and never sends it anywhere; pasting it into the
  Telegram channel or the blog stays a manual step.

`index.html` links the page from the header ("What's new today", shortened to
"New today" on narrow screens and hidden under 360px, where the header row has
no room left) and from the footer.

## Device pages, sitemap and robots.txt

`index.html` renders its rows in the browser, so a crawler that only reads the
HTML sees one page with no builds in it. The build closes that gap by writing a
static page per device into `device/`:

- `device/<codename>.html` - the device name and codename in the `<title>`, an
  `<h1>`, and a plain table of every build for that device: family, version,
  build date, size, SHA-256 where the source publishes one, and the download
  link, with the recovery image and the source post when they exist. There is no
  JavaScript on these pages; the table is in the HTML.
- `device/device.css` - the styling. The colour tokens are lifted out of
  `index.html` on every run, so the pages cannot drift from the main design.
- `sitemap.xml` - the home page, `new.html`, every archived day page and every
  device page. `lastmod` for a device is the date of its newest build, so a page
  that did not change is not re-crawled as if it had. `new.html` carries the
  build date and a `daily` change frequency, because it changes every day.
- `robots.txt` - allows every crawler and points at the sitemap.

Codenames that differ only in case (`FP3` and `fp3`, `Pong` and `pong`) are the
same device and share one page. A device that drops out of the index has its
page deleted on the next run, so the directory and the sitemap stay in step.

The pages are public, like the index: there is no password gate anywhere on the
site. The device pages carry no JavaScript at all, so a crawler reads the table
straight out of the HTML.

Cost with ~1,560 devices: 1,560 pages, about 10 MB in the repository, and under
a second of build time. Only a page whose content changed is rewritten, so the
daily commit stays small.

`robots.txt` lives at the root of this repository, which GitHub Pages serves at
`https://elfaresgsm.github.io/doctorfixpro/robots.txt`. Crawlers only read
`robots.txt` from the domain root, and that root belongs to the
`elfaresgsm.github.io` repository, not this one. The file is committed and is
correct the moment the site moves to a custom domain; on the project path today,
the sitemap itself (submitted in Search Console) is what does the discovery. The
sitemap URL is absolute, so it works either way.

## Analytics

The footer has a commented-out GoatCounter snippet. GoatCounter counts page
views without cookies and stores no personal data, so it needs no consent
banner. To switch it on, create a free account, uncomment those two lines and
replace `YOUR-CODE` with the account code. Keep the site cookie-free: do not add
Google Analytics or any other tracker that needs a banner.

## Health check

`build/health.mjs` answers one question: has an upstream source stopped
answering, or has the daily build stopped producing fresh data?

    node build/health.mjs               # full report, exit 1 when something needs attention
    node build/health.mjs --quiet       # only the problems, then one verdict line
    node build/health.mjs --json        # the same as JSON
    node build/health.mjs --state FILE  # remember this run, print what changed

It takes the source list from `data/families.json`, so a family added there is
checked without touching the script, and makes one cheap request per upstream:
the LineageOS API, each OTA feed's branch commit page, the Magisk, MindTheGapps,
LiteGApps and Nothing release feeds, the NikGApps RSS, the Android Dumps index,
the OrangeFox API, the Google flash tool page, the Motorola mirror, the Telegram
channel and the Play device-names CSV. It then reads the live site (the index
page, the payload and `new.html`) and the last `Build index` workflow runs.

It reports a problem when a source stops answering (after one retry; a
rate-limited answer is reported as "not judged", never as a source that is
down), when the published payload still carries yesterday's date after 06:00 UTC
(the daily run did not publish), when the payload has fewer than 1,500 rows or a
family has disappeared from it, when the newest build is more than ten days old,
and when the workflow's last success is more than 36 hours ago or it failed
twice in a row. Exit codes: 0 fine, 1 something needs attention, 2 the check
itself could not run.

It only reads. It never writes to the site, the payload or the build's caches,
so it is not part of the daily workflow: it is meant to run on its own schedule
from outside GitHub, and its report is what tells Moh a source is down before
the 03:17 UTC build runs into it.
