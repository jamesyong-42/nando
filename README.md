# Nando Correa — Creative Work

An Astro portfolio with an animated introduction, a project index, 24 case studies, a contact page and a parallax playground. It builds to static HTML. The site serves its own artwork, clips, image sequence and available full films. Case studies waiting on an original use their Vimeo player and local poster. Reduced-motion and data-saving preferences keep full films paused until the visitor presses play.

## Develop

Use Node.js 22.23.4 or newer and npm.

```sh
npm ci
npm run dev
```

```sh
npm run check
npm run build
npm run preview
```

`dist/` is the complete production site. A static host can serve its directories and `index.html` files directly. No API keys or Readymag account are required.

## Edit the portfolio

| To change                                                | Edit                                                        |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| Project names, credits, awards, paragraphs and artwork   | One JSON file per case study in `src/content/projects/`     |
| Opening statement, signature, sound icon and share image | `src/data/identity.json` and `src/components/Intro.astro`   |
| Featured films, order, hover titles and archive links    | `src/data/home.json`                                        |
| Biography, social links and contact artwork              | `src/data/contact.json`                                     |
| The two parallax studies                                 | `src/data/playground.json` and `src/pages/playground.astro` |
| Type, colors, desktop compositions and phone layouts     | `src/styles/site.css`                                       |
| Audio, cursor gestures, scroll motion and media controls | `src/scripts/`                                              |

Each case study has a URL derived from its filename. `order` sets previous/next navigation and the expanded project index. Paragraphs accept `*italic highlights*`. Each panel’s `frame` is `[left, top, width, height]` on the 1024-unit desktop canvas. `layer` controls overlaps. Edit the project `height` when extending a desktop composition.

Projects with a `phoneLayout` use a 320-unit canvas. Its `height` sets the scroll length. Each `phoneFrame` places a panel, `phoneLayer` controls stacking, and `phoneAngle` rotates media around its center. Other case studies use a vertical flow with optional `phoneOrder` and `phoneAspect`. Both layouts support alternate `phoneSrc` and `phoneCrop` values. Image crops use percentages of the original artwork.

## Media library

The [media catalog](MEDIA.md) links to every project folder, full film and image archive. It also lists the destination for each incoming original. The [originals request](FILMS-TO-REQUEST.md) collects the Vimeo links and runtimes in a short note for Nando.

| Asset                                                          | Location                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Case artwork, slides and responsive images                     | `public/media/projects/<slug>/images/`                                  |
| Film and clip poster images                                    | `public/media/projects/<slug>/posters/`                                 |
| Full films, motion clips, gallery previews and scrub sequences | `public/media/projects/<slug>/videos/{films,clips,previews,sequences}/` |
| Intro, shared identity, Contact and Playground artwork         | `public/media/site/<section>/`                                          |
| Published source images and the BMW’s 300 JPEG frames          | `media-sources/`                                                        |

The [source index](media-sources/index.json) maps the published images to their local source and web renditions. Byte-identical assets can serve several cards or panels. Image dimensions and smaller web renditions are listed in `src/data/images.json`. A new image can also be referenced directly by its `src`.

When an original arrives, save a browser-ready MP4 at its [reserved path](MEDIA.md#filing-the-originals), then run `npm run media:catalog` and `npm run build`. Astro automatically switches that case study to native playback. If the original arrives as an editing master, retain the master separately and export an H.264 MP4 with AAC audio for the website.

For new films, set the film panel’s `src` to its local or reserved path. Its `vimeo` field retains the original film ID, `duration` records the published runtime in seconds, and `sourceUrl` records the source of a downloaded copy. The media audit reports a missing file when a previous download has a recorded source.

`npm run media:check` checks file references, archived sources, video headers and catalog consistency. The two media commands use `ffprobe` from FFmpeg. The website builds with Node.js and npm.

The opening spread is available at `/` and `/intro/`. Scrolling continues into the gallery, which also opens directly at `/home/`. The original case-study slugs are preserved, including `/peguinandwhale/`. All 28 numbered routes follow the updated Readymag order. The final four open Extraordinary Fractions, Wonderful Mixes, Contact and Playground.
