# dataforte-audio.github.io

The website for the Dataforte Audio plugin catalogue.

Each plugin's page is written and rendered **in that plugin's own repository**,
in a `site/` directory next to the code, the artwork and the presets it
describes. This repository collects those fragments, validates them against a
shared schema, and publishes them with one layout. Nothing about a plugin is
restricted to a choice made here: the fragment is plain data, and the visual
design lives only in this repository.

```
plugin repo                         this repo
───────────                         ─────────
site/plugin.json   ──┐
site/body.md         │   plugins.lock.json (pin)      vendor/<id>/site/…
site/images/*.png    ├──► scripts/fetch-plugins.mjs ──► src/lib/plugins.ts ──► Astro ──► dist/
site/presets.json    │   GitHub Releases API ─────────► vendor/<id>/release.json
site/audio/*.ogg   ──┘
```

## Local development

The content contract is a sibling checkout:

```
~/Work/Dataforte/
  dataforte-audio.github.io/   <- this repo
  site-spec/                   <- the schema, validator and taxonomy
```

```bash
npm install
npm run dev            # fetch every plugin, then serve on :4321
npm run test:ui        # drive the built site in headless Chrome (filter, search, order)
```

To preview one plugin's fragment while editing that plugin:

```bash
npm run dev:fragment -- ../unfazed/site
```

`npm run build` fetches first, then builds into `dist/` (17 pages, ~1.5 MB).

## What comes from where

| Content | Source | Why |
| --- | --- | --- |
| name, copy, features, categories, images, presets, demos | the plugin's `site/` | written next to the thing it describes, reviewed in that repo |
| download links, versions, sizes, release dates | GitHub Releases API | derived at build; a hand-written download list goes stale |
| licence, source links | GitHub API + the fragment | GPL compliance is automatic |
| ordering, layout, taxonomy labels, search | this repository | one place for style |

Nothing here builds plugin code. Fragments ship pre-rendered images produced by
the plugin's own `make site`, so a screenshot cannot show a control the plugin
does not have.

## Adding or updating a plugin page

1. In the plugin repository, add `site/plugin.json` (+ `body.md`, images) as
   described in [`site-spec`](https://github.com/dataforte-audio/site-spec).
   `id` **must** be the LV2 bundle id — it is the URL slug and never changes.
2. `make site` renders the hero and one image per preset from the plugin's
   artwork; commit the result.
3. Push. A scheduled workflow opens a pull request here that moves the plugin's
   pin in `plugins.lock.json`; merging it republishes the site.

A plugin with no fragment — or with one that fails validation — still gets a
page, generated from its README and its releases, and is marked as such on the
site and in the build log. A repository can never break the site build.

## The pin

`plugins.lock.json` records the commit each page was built from. The site never
reads a plugin's default branch at build time, so a push to a plugin repository
cannot silently change the published site: it changes only through a reviewed
lockfile diff (`npm run lock:update-all` locally, or the
`Update plugin pins` workflow).

Releases are the exception — they are read live each build, so a nightly
rebuild keeps versions and download tables current without a lockfile change.

The pin-update workflow needs write access for its token. The Dataforte Audio
organisation currently restricts workflow tokens to read-only, so that job
prints the diff to the run summary instead of opening a pull request; run
`npm run lock:update-all` and push, or relax *Settings → Actions → General →
Workflow permissions*.

## Publishing

GitHub Pages, deployed from an Actions artifact:

1. Push this repository to `dataforte-audio/dataforte-audio.github.io`.
2. Push `site-spec` to `dataforte-audio/site-spec` and tag `v1`.
3. Repository settings → Pages → Source: **GitHub Actions**.
4. Optional: CNAME `plugins.dataforte.net` (add `public/CNAME`), and redirect
   `dataforte.net/plugins/` to it from the existing host. The LV2 URIs
   (`http://dataforte.net/plugins/<id>`) then resolve to real pages.

`SITE_URL` overrides the canonical URL used for absolute links and the feed.

## Layout

```
src/lib/plugins.ts      read vendor/, validate, sort by category then name
src/lib/images.ts       resolve fragment images/audio through Vite
src/lib/format.ts       download grouping, sizes, platform labels
src/components/         PedalCard, DownloadTable, PresetGallery, DemoList
src/pages/              index, /plugins/, /plugins/[id]/, /about/, 404, feed.xml
scripts/fetch-plugins.mjs   sparse-clone each pin, validate, synthesise fallbacks
scripts/update-lock.mjs     move a pin, or all of them
scripts/dev-fragment.mjs    preview one fragment locally
```

## Known gaps

- No full-text search yet: the index filters by category and name in the
  browser, which `npm run test:ui` covers end to end. Pagefind over `dist/`
  is the next step.
- No audio demos: no plugin repository ships demo recordings yet. `site/demos`
  is wired through to `<audio>` players when they do.
- Pages are static; there is no comments or changelog view beyond the release
  list GitHub provides.
