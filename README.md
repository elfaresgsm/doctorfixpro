# Doctor Fix Pro

**Every fresh Android build, in one clean index.**

Live site: **https://elfaresgsm.github.io/doctorfixpro/**

![Doctor Fix Pro index](readme-index.png)

## What it is

Doctor Fix Pro collects nightly ROM, recovery and stock firmware builds for Android devices and puts them in one searchable index, grouped by family. Search a device or codename, narrow by build date, then download straight from the mirror that hosts the file.

Today the index holds **8,017 builds across 18 families and 6,774 devices**, with build dates from March 2013 to today. Stock firmware adds **5,650 models across 48 brands**, one row per model.

Families in the index: LineageOS, crDroid, Evolution X, DerpFest, PixelOS, Matrixx, AxionOS, RisingOS Revived, Infinity X, Xiaomi firmware, GApps, Magisk, Android Dumps, Recovery, Google factory images, Nothing archive, Motorola firmware and Stock firmware.

## What makes it different

- **Direct download links.** Every row links to the file on the mirror or vendor source that hosts it. No landing pages and no link shorteners.
- **Rebuilt through the day.** The site is regenerated several times a day, so a build that lands in the morning is listed the same day instead of the next.
- **The build date is on every row.** You can see which day a build comes from and filter the whole index down to that date.
- **Stock firmware next to the custom ROMs.** Vendor firmware for 48 brands sits in the same index, with version, build date and size for each model.
- **One page per device and per brand.** Each codename gets a page listing its builds, and each brand gets a page listing its models.

## Pages

- [Index](https://elfaresgsm.github.io/doctorfixpro/) - search everything by device, codename or build date
- [What's new today](https://elfaresgsm.github.io/doctorfixpro/new.html) - the builds picked up on the current day, by family
- [Stock firmware](https://elfaresgsm.github.io/doctorfixpro/stock.html) - vendor firmware by brand

## How it works

A scheduled job asks each upstream source what it has published, normalizes the answers into one record set, and regenerates the static pages from it: the index, the what's new page, a page per device and a page per stock brand. The pages are plain HTML served by GitHub Pages.

## About this repository

This repository holds the generated site only. The build code is not public, and issues and pull requests are not used. Everything here is written by the build and is replaced on the next run.

## Disclaimer

Doctor Fix Pro is not affiliated with Google, LineageOS, crDroid or any device vendor. Builds and firmware are hosted by their original sources; the site only indexes them.
