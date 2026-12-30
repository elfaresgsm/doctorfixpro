# Index payload: schema

`build-data.b64` in this folder is the complete index the site is built from. It is the same file the daily build reads, so a mirror of this file is a mirror of the index.

**Format:** the file is gzip-compressed JSON, then base64-encoded, so it survives a plain text checkout.

```bash
# decode to JSON
base64 -d build-data.b64 | gunzip > index.json
```

## Top level

| Key | Type | Meaning |
| --- | --- | --- |
| `generated` | string | Date of the build that wrote the file, `YYYY-MM-DD`. |
| `count` | integer | Number of entries in `rows`. Always equals `rows.length`. |
| `sections` | array | The 18 families, in display order: `id`, `name`, `rom`, `color`. |
| `history` | object | Per-codename history: key is the codename, value is an array of past entries with the same `b`, `v`, `u`, `z`, `h` fields as a row. |
| `rows` | array | One object per build. This is the index itself. |

## A row

| Field | Type | Present | Meaning |
| --- | --- | --- | --- |
| `d` | string | always | Device name as the source publishes it, for example `Xiaomi Redmi Note 10 Pro`. |
| `c` | string | always | Codename, for example `sweet`. This is the key the site groups pages by. Case is meaningful: `Pong` and `pong` are different strings. |
| `f` | string | always | Family, one of the 18 `sections` names, for example `LineageOS` or `Stock firmware`. |
| `r` | string | always | Project or vendor that publishes the build, for example `crDroid` or `OPPO`. Usually equal to `f`, but not always. |
| `v` | string | always | Version string exactly as published, for example `24.0` or `V14.0.8.0.TKFMIXM (Global)`. Not comparable across families. |
| `b` | string | always | Build date, `YYYY-MM-DD`. The only field that can be compared across families. |
| `u` | string | always | Direct download URL on the server that hosts the file. Nothing is re-hosted. |
| `z` | integer | optional | File size in bytes. Absent when the source does not publish a size. |
| `h` | string | optional | SHA-256 of the file, lowercase hex. Absent when the source does not publish a checksum. |
| `ri` | string | optional | Recovery image URL published alongside the build. |
| `rz` | integer | optional | Recovery image size in bytes. |
| `s` | string | optional | Source post the build was announced in, for example a Telegram message URL. |

## What the site does with it

- One page per codename at `device/<codename>.html`, listing every row with that `c`.
- One page per stock brand at `stock/<brand>.html`.
- The searchable index at the site root, and the flat list at `flash.html`.
- `sitemap.xml` carries one entry per generated page, with the newest `b` of that page as its `lastmod`.

## Using it

The payload is CC0 1.0, the same as the rest of this repository: copy it, mirror it, publish it, cite it, no attribution required. If you build something on it, a link back is welcome but not asked for.

Two honest limits. The index is rebuilt several times a day, so a copy is a snapshot: the `generated` field says which day. And the files themselves belong to the projects and vendors that publish them; this repository indexes them and never hosts them.
