---
name: case-study
description: Add, edit or reorder a portfolio case study (src/content/projects/*.json), its panels and media, or the home gallery cards and archive rows that link to it.
---

# Case studies

A case study is one JSON file, `src/content/projects/<slug>.json`, and the file name is its URL. Its model is `project` in `src/lib/schema.ts`. Objects are strict, so an unknown or misspelt key fails the build. Copy the structure of a similar existing project.

## Layout

- **Desktop:** `frame` is `[left, top, width, height]` on the 1024-unit canvas. The project's `height` is the canvas height, and `layer` stacks panels.
  - `motion` moves a panel with the scroll, by the original's sums (`src/scripts/lib/phone-motion.ts`): `x`, `y`, `scale`, `rotate` (where it ends), `fromScale`, `fromRotate` (where it starts), `speed`, `offset`, `at` (`center` or `top`), `ease: "out"`, `fade`.
  - `parallax`, `tilt` and `rise` switch a picture's or a video's travel, lean and rise (`src/lib/panel-effects.ts`). Leave them out for the defaults; a new panel gets `"parallax": true` unless it has a `motion`.
  - `blocks` are plain blocks of colour behind the panels; `categoryRight` sets the category against the right edge; a copy block marked `note` is grey.
  - A picture's corners are rounded by two units without a word; `radius` on a panel rounds anything else (or, with 0, leaves a picture square), and `phoneRadius` says it for phones alone. Nothing as wide as its canvas is rounded.
  - Copy keeps every space and line break it is written with: write a blank line between paragraphs as an empty line in one string.
- **Phones:** a 320-unit canvas of its own, as every existing case study has.
  - `phoneLayout`: `height`, the rotated `heading`, and optionally `marquee` (tops of the awards lines), `rules` (`[left, top, width]`) and `blocks` (colour behind panels).
  - The heading has the first window to itself and is fitted into it by `heading.ink`, `[from, to]`: where its lettering starts and ends down the canvas (title, client, credits and category together). After changing any of those, measure it in a phone-sized browser (the `Range` boxes of each text, in canvas units from the heading's own zero) and write it down; `tests/e2e/interactions.spec.ts` checks the title and credits against it. The panels need no change for this: the page moves them to start at the fold.
  - Each panel: `phoneFrame`, `phoneLayer`, `phoneAngle`; `phoneMotion` (moves with the scroll; its timing is the original's, see `src/scripts/lib/phone-motion.ts`) and `phonePan` (sideways and back by itself, for a picture wider than the window).
  - `desktopOnly` leaves a panel out on phones; `phoneOnly` shows it only there (it still needs a `frame`).
  - Copy is 30 units on 31 there; `phoneSize`, `phoneLeading` and `phoneSerif` change one panel's.
  - Without a `phoneLayout` a project is a vertical flow (`phoneOrder`, `phoneAspect`): only as a stopgap.
- **Alternates:** `phoneSrc`, `phoneCrop` and `phoneParagraphs` swap content on phones.
- **Panel types:** `copy`, `image`, `film`, `clip`, `slides`, `sequence`. Copy accepts `*highlights*`.
- **Crops** are `[left, top, width, height]` in percentages of the original artwork.

## Media

Media is stored in Git LFS. Check that `.gitattributes` covers any new file type.

- **Location:** files go in `public/media/projects/<slug>/`, in `images/`, `posters/` or `videos/{films,clips,previews,sequences}/`.
- **Images:**
  - publish images as WebP;
  - record their size, and the optional 720w `small` rendition, in `src/data/images.json`;
  - mark a picture with see-through parts (an object cut out of its background) `"cutout": true` there. Whole pictures and silent loops answer the scroll and the pointer as the home cards do (`src/lib/cards.ts`), and a canvas cannot redraw a cut-out; `pnpm media:check` fails on a wrong mark;
  - archive originals in `media-sources/` and list them in `media-sources/index.json`.
- **Films:**
  - `vimeo` (the ID) is always required;
  - `src` is the reserved local path `/media/projects/<slug>/videos/films/<name>.mp4`.

  The page plays the local file once it exists, and Vimeo until then.

- **After any media or content change,** run `pnpm media:catalog`, then `pnpm media:check`. Both need ffprobe.

## Order and links

- `order` runs 1…n with no gaps. It drives prev/next links, the project index and the numbered Readymag routes (`/3/`, …). Moving a project renumbers those routes.
- Gallery cards and archive rows in `src/data/home.json` link by slug. The build fails on an unknown slug.

## Verify

1. Before editing a layout, record a baseline with `pnpm build && pnpm test:visual:update`.
2. After editing, run `pnpm verify` and `pnpm build && pnpm test:visual`.
3. Accept new screenshots only for the pages you meant to change:
   `pnpm exec playwright test --project=visual-desktop --project=visual-phone --update-snapshots -g "/<slug>/"`.
