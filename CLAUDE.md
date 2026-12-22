# CLAUDE.md

Portfolio of creative director Nando Correa: a static Astro 7 site rebuilt pixel-for-pixel from a Readymag publication, plus a progressive-enhancement three.js layer. Treat any change to layout or CSS as a design change: it must look identical unless the change is meant to be visible.

## Commands

- `pnpm verify` runs everything CI runs: lint, format check, `astro check`, Vitest, build, bundle budget, Playwright e2e. Run it before calling work done.
- A push to `main` deploys (`.github/workflows/deploy.yml`). `pnpm deploy:aws s3://BUCKET DISTRIBUTION_ID` does the same from here, with the AWS CLI signed in.
- `pnpm editor` starts the local editor (`editor/`): Astro's dev server with an integration, on port 4400. `node editor/start.ts --no-open --port 4400` for a run without a browser.
- `pnpm test` (Vitest, ~1 s). One file: `pnpm exec vitest run src/lib/layout.test.ts`.
- `pnpm test:e2e` tests the production build in `dist/`, so run `pnpm build` first. One file: `pnpm exec playwright test tests/e2e/webgl.spec.ts --project=desktop`.
- `pnpm test:visual` compares full-page screenshots with the local baseline (see Verification).
- `pnpm check:bundle` (after a build) fails if a page has over 24 KB gzip of eager JS, or if three.js loads eagerly.
- `pnpm media:check` / `pnpm media:catalog` audit media / regenerate `MEDIA.md` and `FILMS-TO-REQUEST.md`. Both need `ffprobe` and real LFS files.
- `pnpm font:atlas` re-bakes the MSDF font atlases in `src/assets/fonts/msdf/` (needs `msdf-atlas-gen`). Only after changing `scripts/font-atlas.ts`; the output is committed.

## Gotchas

- **Astro 7 backgrounds `astro dev` and `astro preview` when it detects an AI agent.** You get JSON logs and a lock file. Manage them with `pnpm exec astro dev stop|status|logs` (same for `preview`). Add `--ignore-lock` for a one-off foreground server; Playwright's `webServer` does this.
- `trailingSlash: 'always'`: use `/home/`, not `/home`. `astro preview` returns 404 without the slash.
- **TypeScript is pinned to 6.0.x on purpose.** `@astrojs/check` and `typescript-eslint` do not support TypeScript 7 yet.
- **pnpm 12.** Settings live in `pnpm-workspace.yaml`. Dependency build scripts are blocked (`allowBuilds`), and releases younger than a day are skipped (`minimumReleaseAge`). If an install fails on a fresh release, wait; don't loosen the policy.
- **Node runs `scripts/*.ts` directly** (type stripping). There, use `import type` for types and write `.ts` extensions in relative imports.
- **Binary media is in Git LFS** (`.gitattributes`). CI checks out pointer files only, so tests must never depend on media content. Videos are blocked in browser tests, except where a test serves a stand-in (`serveStandInVideos`).

## Map

```
src/pages/            /, /intro/ (opening spread + gallery), /home/, /[slug]/ (case studies), /contact/
src/layouts/Site.astro  <head>, nav, global script; the only global CSS import
src/components/       Home, Intro, ShowcasePanel (one case-study panel), Artwork, Clip, PlayerControls, WebGLScene, ScrollCue…
src/content/projects/ one JSON file per case study; the file name is the slug
src/data/             site JSON + index.ts (validated exports: import data from here, never the JSON); effects.json: how strong the effects are
src/lib/schema.ts     Zod data model for every JSON file (also used by scripts/media.ts)
src/lib/layout.ts     canvas units → CSS (frameStyle, phoneFrameStyle, cropStyle, desktopCqw)
src/scripts/          browser behaviour; site.ts runs on every page; lib/ holds pure, tested helpers
src/webgl/            three.js layer: loader.ts, stage.ts, registry.ts, scenes/
src/styles/           index.css (layer order + imports) and one partial per part of the site
editor/               the local editor (`pnpm editor`): integration.ts, client/ (browser), server/ (Node), lib/ (pure, tested)
scripts/              media.ts (media audit/catalog), check-bundle.ts (performance budget)
tests/                e2e/ (Playwright), visual/ (screenshots), unit/ (content integrity)
```

## Layout model

- Desktop compositions use a 1024-unit canvas inside a 1034-unit page; phones use a 320-unit canvas.
- A JSON `frame` is `[left, top, width, height]` in canvas units. `src/lib/layout.ts` turns frames into custom properties: horizontal values become %, vertical values become `cqw` (`.composition` is a size container). Never position composition elements in px.
- The phone breakpoint is `max-width: 700px` everywhere: CSS, `src/scripts/lib/preferences.ts` and `sizes` attributes.
- Every case study has a phone canvas (`phoneLayout` in its JSON): the original's phone layout, panel for panel (`phoneFrame`, `phoneAngle`, `phoneLayer`), with its awards lines, ruled lines and colour blocks. A project without one falls back to a column.
  - The phone heading has the first window to itself: `.phone-heading` is a block as tall as the window (`--phone-window`, `100svh`) and a size container, and everything in it is in `--head-unit`, a canvas unit that gets shorter where the window is too low for the lettering (`heading.ink`: from where to where the lettering reaches; measure it in a browser when a title, client, credit or category changes, and a browser test checks it). Never set the heading in `cqw` or `%` again: it would no longer fit a low window.
  - What follows starts at the fold: `[slug].astro` works out where the original has its first thing (`--phone-lead`, counting a panel's size before its travel starts) and CSS moves every panel, awards line, ruled line and block by `--phone-shift`. Something new on the phone canvas has to take its `top` as `calc(var(--phone-y) + var(--phone-shift))` too.
  - The wash's copy of the heading (`.wash-title`) is set by the same rules on phones, in a block of the window's size of its own (`.wash > .composition`). Change the phone heading's styles for both, or the wash no longer brings its heading home.
  - What moves there is `phoneMotion` (with the scroll) and `phonePan` (a CSS animation).
- **A case study's panels travel with the scroll as the original's do**, on both canvases: `motion` on the desktop's (`data-desk-motion`), `phoneMotion` on a phone's, both by `src/scripts/phone-motion.ts`.
  - Its sums (`src/scripts/lib/phone-motion.ts`) were measured on the original at steps of 20 units and are within a unit of it for every travel its pages have: change them only with such measurements, and add the case to the tests beside them.
  - Panels that share one animation there travel together, from the highest one's start: here each of the others carries a negative `offset`. Move one of them and its `offset` has to follow.
  - The gallery's cards keep the older sums (`src/scripts/motion.ts`, `data-motion`, `src/scripts/lib/scroll-motion.ts`): the opening page loads those, and its eager budget is full, so keep a case study's motion out of them (it has a parser of its own). Two key names added there cost it 0.1 KB.
  - The editor shows a page at rest: every panel where it was set, not where its travel ends. A panel that rises 200 units as it comes in stands 200 units lower there than a visitor sees it beside its neighbours.
- **Copy is set as the original's**, or its lines break elsewhere: `white-space: pre-wrap` on each paragraph (the text's own spaces and line breaks, two spaces in places), letters a fifth of a canvas unit closer whatever the size (`-0.01953cqw`, `-0.0625cqw` on a phone canvas). The comparison is line by line against the original in a browser; a change to either has to be checked that way.
  - A picture's phone crop marks it `phone-cropped`, its desktop crop `cropped` (`Artwork.astro`, and `Page.show()` in the editor): `cropped` stretches the picture over its frame and is what the cards' scene reads, so a phone-only crop must never set it. The desktop's visual test catches that.
  - Phone ruled lines are `.phone-rule`, never `.ruled-line`: the editor takes every `.ruled-line` in `.case-panels` for one of the desktop's.
- **Rounded corners** are worked out per panel and canvas (`corners()` in `src/lib/corners.ts`; `radius` in the project file): a picture has the original's two units, nothing as wide as its canvas has any. The rounding is on what holds the picture (`.panel.rounded > .panel-content > *`), so a card's canvas is clipped with it: never round the picture itself.

## CSS

- Layers: `reset < base < layout < components < utilities`, declared in `src/styles/index.css`. A later layer wins regardless of specificity.
- Component partials share one layer, so their import order matters. `cursor.css` must stay after `gallery.css`: `cursor: none` and `.all-projects summary` tie on specificity.
- Each partial ends with its own `@media (max-width: 700px)`, reduced-motion and contrast blocks.
- `[hidden]`, `.phone-only` and `.desktop-only` use `!important` and must stay together in `utilities.css`. Across layers, `!important` precedence reverses.
- `.card-title` and the cursor use literal colours on purpose: `--paper` and `--acid` change on phones and in high-contrast mode.

## Data and content

- Change the data model in `src/lib/schema.ts`. Objects are strict, so unknown keys fail the build.
- A page's ruled lines go through its whole height: `rules` names a few, `carriedRules()` (`src/lib/layout.ts`) adds the rest at their distance, marked `.carried` (the editor moves only the named ones).
- Project `order` must run 1…n with no gaps. It drives prev/next links, the project index and the numbered Readymag redirects in `astro.config.ts`.
- `MEDIA.md` and `FILMS-TO-REQUEST.md` are generated. Change `scripts/media.ts`, then run `pnpm media:catalog`.
- The README explains the media folders, how to file a newly arrived original film, and deployment.
- Use the `case-study` skill to add or edit projects.

## WebGL

- **Scenes are progressive enhancement.** The HTML they enhance stays in the DOM.
  - A scene sets `data-webgl-active` on its host only while it draws something the HTML can't show (a moving string, a card flexing with the scroll or answering the pointer).
  - The rest of the time its canvas is clear and hidden, so the page is exactly its HTML. `tests/e2e/webgl.spec.ts` checks this pixel for pixel.
- **`loader.ts` decides whether a scene runs.** It checks reduced motion, forced colours, save-data, `mouseOnly`, `?webgl=on|off` and GPU availability, then lazy-loads three.js near the viewport. `?webgl=2` forces the WebGL 2 backend, to check the fallback in a browser that has WebGPU.
- **Renderer and shaders:** `WebGPURenderer` from `three/webgpu`; WebGL 2 fallback is automatic. Shaders are TSL node materials from `three/tsl`. GLSL `ShaderMaterial` does not run on this renderer, and `Clock` is deprecated (the stage uses `Timer`).
- **Imports:** import three.js only in `src/webgl/stage.ts` and `src/webgl/scenes/`, and reach scenes only through `registry.ts` dynamic imports. `pnpm check:bundle` fails otherwise. The three.js chunk is named `three.webgpu` in `astro.config.ts` (`codeSplitting`): tests block it by that name and the bundle check finds it by it.
- **Render on demand:** `frame()` returns false once nothing moves; call `stage.wake()` on input.
- **Read colours and positions from the DOM and CSS**, so contrast modes and layout changes carry over. Geometry that must line up with HTML goes through `snapToPixels` (`src/webgl/pixels.ts`), which matches how Chromium paints boxes.
- **Textures of page images:** use `pageImageTexture` (`src/webgl/scenes/page-image.ts`). Given an `<img>` element, three.js sizes the texture by its layout width and copies only that corner of the picture.
- **A canvas per target:** a scene module that exports `surfaces = true` draws into a canvas over each of its targets with one renderer (`Stage.surfaces`). A canvas fills its target unless CSS gives it another box, as the text's canvases have, to leave room around the letters. WebGPU draws straight into them; WebGL 2 draws in its own off-page canvas and copies each picture across. A surface shows from `render()` until `hide()`.
- **The cards** (`media-cards` scene): the home gallery's featured cards, and a case study's pictures and loops. The scene redraws each card's poster or video exactly as the page places it, then adds what a shader can: a flex with the scroll speed, light on a tilted card, and the pointer effects chosen with `?hover=` (`src/scripts/lib/card-effects.ts`; tilt and drag by default).
  - The placement lives in the page: inner parallax (`src/scripts/lib/inner-parallax.ts`, applied by `motion.ts`; home only), tilt (`src/scripts/lib/tilt.ts`, applied by `card-tilt.ts`) and a case study's crops (`cropStyle()`) are custom properties on the card or its artwork, and the scene reads them back. Change the page and the scene together.
  - The inner parallax moves a card's media further than it overhangs its frame: the part of the frame it leaves bare is always outside the window (`innerShift`, and `lateBy` for a page that scrolls fast). So a card is covered only as far as the window shows it: measure a gap against the window, and never take a full-page picture with the parallax on (the visual tests run with reduced motion). Change `INNER` or `LATE` only with a film of a fast scroll, a loud colour behind the pictures.
  - In a case study, `panelCard()` (`src/lib/cards.ts`) says which panels are cards and `ShowcasePanel.astro` marks them `data-card`: `framed` ones lean under the pointer, `bleed` ones (off the sides of the page) do not. Films, slideshows, the sequence, SVGs, GIFs and cut-outs are left to the page. A cut-out is a picture with `"cutout": true` in `src/data/images.json`; `pnpm media:check` checks the marks against the files.
  - A still's frame there is `.card-frame`, a loop's its `.clip`: the frame leans and holds the canvas, and the media inside it grows and shifts. Anything laid over a card's picture (the clip's Pause button) needs a `z-index` to stay above the canvas.
  - The canvas must look like the picture it replaces. `posterFit` (`index.ts`) works out the part of the picture that shows from the whole device pixels the page paints the frame and the picture's box in (`paintedFit`, `coverBox`, `layoutUnits` in `cover.ts`), from the picture's own pixel shape, not `naturalWidth`, which is rounded. Stills have mipmaps and are sampled half a level sharper, as Chromium draws a picture it scales down. Change any of this only with a canvas-against-page comparison in hand.
  - The scroll's parallax moves panels and cards in whole device pixels (`motionStyle`): Chromium paints HTML that way whatever the number, but a canvas a fraction of a pixel off is drawn soft.
  - Posters and videos use separate materials built from the same code (`material.ts`): three.js decodes video colours differently, and differently per backend, and fixes how when a material is built.
  - The scene turns off the renderer's colour conversion and encodes in the shader, so no canvas needs an intermediate buffer.
- **The titles** (`titles` scene) redraw HTML lettering from an MSDF atlas of its font, so a shader can thin it, outline it and pull it about (`?title=` picks the effects, `src/webgl/scenes/titles/effects.ts`).
  - The browser does the layout. The scene reads each character's box with a `Range` (`lettering/read.ts`) and places the atlas glyph on it, so kerning, letter spacing and line breaks carry over. Canvas and HTML differ in under 0.3% of pixels; keep it that way, because the two swap while the title is on screen.
  - The home hover title's canvas does the arriving and leaving, so `webgl.css` turns off the HTML title's own fade while the scene runs. A case-study heading is HTML until the pointer comes within reach.
  - The page can tell the scene about a title through custom properties on it, as `.intro-type` does in `webgl.css`: `--webgl-lens` and `--webgl-drag` (how far the pointer reaches, in ems; very large lettering needs less) and `--webgl-wear` (0…1: how far to wear the letters back to hairlines).
- **The opening spread** (`Intro.astro`) is opened by three scenes together: the lettering (`titles`, its layer inside `.intro-type`), the statement (`text`) and the strings (`intro-strings`).
  - The lettering's font is set on `.intro-type`, not on its two spans: the scene reads one font from the element it is given. Its canvas is inside `.intro-type`, so whatever holds, lifts or fades the letters carries the canvas with them.
  - The spread's texts leave as the original's do (`src/scripts/lib/intro-motion.ts`, measured there; change it only with new measurements). The signature is in the lettering's holder and leaves with it, worn back to its lines by `--intro-leave` (not on phones). Each text sits in an `.intro-pin` that is `position: sticky` while it fades, so it stays where it stands; `src/scripts/intro.ts` gives each holder its `--fade` and `--hold`, and sets `data-pinned` only on mouse-sized windows with motion allowed. Phones keep the slow leaving over the whole spread. Never hold the texts with a transform that follows the scroll: it lags a frame behind.
  - The holders are stacking contexts that fill the spread: they take no pointer events, and what they hold asks for them back.
  - `src/scripts/intro.ts` also writes how far the lettering's fade has got (`--intro-leave`); `webgl.css` hands that to the scene as `--webgl-wear`.
  - The spread's CSS entrances (`intro-type-in`, `intro-copy-in`) are for when the scenes do not run: `webgl.css` turns them off otherwise. Keep the two in step, or the letters move while the scene reads them.
  - The strings wait for the lettering's scene before they are struck (`LETTERING` in `intro-strings/index.ts`), announce each pluck on the document (`src/scripts/lib/pluck.ts`) for the sound to play, and are pushed by changes in the scroll's speed.
  - The signature lies over the lettering. Where both have run a CSS entrance (the page without WebGL), Chromium blends the letters' edges under it a shade differently, so pixel comparisons of the spread stay clear of it.
- **The running text** (`text` scene): the opening statement, the home statement, archive rows and case-study copy, each with a canvas of its own (`surfaces`). On the home pages its layer is in `main`, so that one scene serves the spread and the gallery. Text below the window waits unpainted and arrives line by line as it scrolls in; the pointer changes the letters around it (`?text=` picks the effects, `src/webgl/scenes/text/effects.ts`).
  - While a block waits or its canvas draws it, the scene sets `data-webgl-text` on it, and `webgl.css` withholds only its paint (`-webkit-text-fill-color`). Never hide such text with `visibility` or `display`: it must stay readable, selectable and searchable.
  - Words in another font (the Georgia emphasis) are not redrawn. The scene marks them `data-webgl-kept` and moves and fades the HTML itself.
  - Text that is on screen when the scene starts never arrives: it is left as it is. The exception is text marked `data-webgl-arrives` (the contact page, the opening spread): `webgl.css` withholds its paint from the first paint, by the host's `data-webgl-state`, and the scene lets it arrive only if the page still withholds it (`isPainted`, `lettering/read.ts`; the titles scene does the same for the spread's lettering). Keep the media query on that rule in step with what `loader.ts` requires, and its 3-second fallback: without them the text can stay unpainted.
  - A block is read again, which ends an arrival, only when its box really changes size (`resized`). Case-study copy rides the scroll's parallax, and a box under a transform is reported a rounding error larger or smaller from frame to frame.
- **The wash between pages** (`wash` scene, in `Site.astro`): scrolling on past the footer of the gallery or a case study brings ink up the window, and the next page opens under it (`?wash=` picks the look, `src/webgl/scenes/wash/looks.ts`; `ink` by default, and three flat ones).
  - The page change is an ordinary navigation between two identical pictures. The page that is left ends on a full cover drawn by the canvas. The page that opens paints the same cover with CSS before its first paint (`data-wash="in"`, set by the inline script in `Site.astro`'s head from `sessionStorage`), and its scene takes that over. Change the canvas cover and `wash.css` together.
  - The ink (`ink.ts`) is noise added to each point's depth behind a plain edge, so a front creeps through a pattern that stays put. Deep inside it must be exactly the flat `--splash` colour: that is the cover the next page paints. `INK_AHEAD` and `INK_BEHIND` say how far from the plain edge that holds, and move the edge's start and end outside the window by as much. Change the ink's reach or tones only through the constants they are computed from, and compare the two covers afterwards.
  - The wash carries the next page's heading, in ink, set exactly as that page sets it and stretched to fill the window: `.wash-title` (a copy in `Site.astro`, in a `.composition` of its own) shares its CSS rule with `.case-header h1`, and both take their lines from `headingLines()`. On the page that opens, the canvas draws the heading only where the sheet still lies, from the page's own `h1`; elsewhere that `h1` shows. Change the heading's styles or markup in both places, or the two no longer coincide.
  - Under the wash the heading fills the window: the copy is moved and stretched about its box's corner by `--wash-title-shift`, `-drop`, `-wide` and `-tall` (`titleFill` and `FILL` in `journey.ts`; on a page that opens covered, the inline script beside the copy in `Site.astro` works out the same numbers before the first paint, so keep the two in step). `FILL` holds how far the capitals lie inside a line's box: change the heading's font or line height and measure those again.
  - A stretched heading cannot be read where it stands (`readPlacements` refuses scaled text). The wash reads it in its own place (`plainly` in `index.ts`) and stretches what it read, in the mesh and in the shader alike; the heading's own scene leaves it to the page until the wash lets go (`carried` in `titles/index.ts`), or it would arrive a second time.
  - As the wash leaves, its edge takes the heading home, to its own place and size: where the heading is depends on where the edge is, never on the clock (`carryWay`, `carriedBy`, `filled`). The edge passes through the heading on the way, so the page's own `h1` has to move with the canvas's letters: the scene writes the `--wash-title-…` properties on the copy and on `.case-header` (marked `data-wash-carried`), and `wash.css` moves and stretches both by them. Never write it on the `h1` itself: the titles scene watches that element's `style` and takes the heading over at every change.
  - The wash must not look as if it waits. On the page that opens it leaves as soon as the page has loaded (`HOLD_MOST` at the latest), at a pace that gets the part of its way below the window over with at once (`sweep`). Film a page change (`recordVideo`) before and after changing any of its timings: the time the window is one plain colour is what to watch.
  - Following the scroll, ink goes only as far as it takes to hide the window (`INK_FOLLOWS`), so that all of the runway moves something. From nine tenths of the runway (`GO_FROM`) the wash goes on by itself (`flood`) until the ink has settled, then the page changes.
  - A link with `data-wash` (the heading of the page it leads to, a line per line; `washOf()` in `Home.astro`, `<PageFooter wash>`; empty for a page without one, as the navigation's "More Work" and "Contact") is followed under the wash: the scene takes the click, spreads the wash from it (`flood` in `index.ts`) and navigates once the window is covered. Such a page stays scrolled where it is. Give a new link to a case study the attribute, or it changes pages plainly.
  - A `data-wash` link to a place on the page it is on (`#work` in the gallery's navigation) is not a navigation: under the cover the page is brought to that place and the wash leaves (`arriveHere`). A link to a place on another page (`/#work`) opens that page there, covered; the address's query goes before the `#`.
  - The wash is the one scene that runs on touch screens (no `mouseOnly`), there on the WebGL 2 backend (`forceWebGL` in `capabilities.ts`). On phones the heading it carries is the phone heading, turned a quarter about the middle of its box: links name it in `data-wash-phone`, the sums see the window turned the other way (`turnedWindow`, `carriedSpan`, `drawnAt` in `journey.ts`), `wash.css` turns after it has moved and stretched, and the script beside the copy in `Site.astro` does the same sums before the first paint. The scene takes the turn off (`--wash-turn`) while it reads the letters: the reader refuses turned text. Film a tapped link in a phone-sized window (`hasTouch`, `isMobile`, `recordVideo`) after changing any of it.
  - The script beside the copy is rendered only on a page with a heading: with it, the opening page is over its eager budget.
  - The runway (`.wash-runway`) exists only while the scene runs on a page whose footer has `<PageFooter wash>`, or that names where its end leads with `a[data-wash-onward]` (the contact page, which has no footer and leads round to the opening page). Everywhere else `src/scripts/navigation.ts` changes pages with a scroll gesture, and `src/scripts/wash.ts` slides a cover away that no scene took over.
  - The page does not scroll while the wash hides any of it (`PageHold`, `hold.ts`; the inline script in `Site.astro`'s head until the scene starts): wheel, finger and keys. A page that opens stays at its top until the wash has left altogether: its heading is the last thing uncovered, and must lie under the one the wash carries. Scroll a held page only through `PageHold.hold(top)`, or it is put back.
  - Before it navigates, the scene scrolls the covered page back to the start of its runway: that is the position the browser restores on Back. `Departure` (`journey.ts`) also refuses to send on a page that opens at its end.
  - It starts without waiting for an idle moment on a page that opens covered (`urgentWhen` on `<WebGLScene>`), and does not load at all where there is nothing for it to do (`when`).
- **Selected text** is a soft grey ghost of the letters, as on the original site: `::selection` in `base.css` for HTML, and `lettering/ghost.ts` for lettering a scene can draw.
  - While some of a title's or a block's letters are selected, its canvas draws it: the HTML's letters are not painted, and its `::selection` paints no shadow (`webgl.css`). Keep the two together, or a selection shows twice.
  - `picks.ts` holds each letter's turn (from, to, since) in the `picked` attribute; the shader works the state out from those, so nothing is uploaded while letters turn. Both scenes' geometries must carry `picked` and `anchor`.
  - A letter that is not selected and not turning must come out of the shader exactly as before: the canvas and the HTML still swap while a title or a block is on screen.
  - The ghosts move only for a few seconds after a change (`CALM`), then the scene sleeps with the canvas showing.
  - The case-study heading is hidden with `-webkit-text-fill-color`, not `visibility`, while its canvas draws it: hidden text cannot be selected with the pointer.
  - `--ghost-opacity: 0` (set under `prefers-contrast: more`) means a selection is marked the plain way; the scenes then leave selected lettering to the page.
- **Links, buttons, the scroll cue and the sound** are not scenes, but must move as the scenes' lettering and cards do (the README has the full account). A new effect on a control starts from an effect the site already has, with its numbers; it does not bring a motion of its own.
  - Lettering marked `data-jelly` answers the pointer letter by letter (`src/scripts/jelly.ts`): the text scene's loupe and weight and the titles' drag, from the scenes' own modules (`text/loupe.ts`, `media-cards/drag.ts`) and with their constants. `src/scripts/lib/jelly.ts` holds the sums for one letter; keep its `REACH`, `BOLD` and `DRAG_SIDE` in step with the scenes'.
  - A link's text is set letter by letter at the first hover, each letter with the room it had (`setInLetters`). Before and after must be the same picture: give a resting `.jelly-letter` no style beyond its box (`will-change` or a zero-width stroke already repaint it differently), and change the measuring only with a picture of both in hand.
  - The text is kept beside the letters, unseen, for screen readers: a browser names a link "M o r e" once each letter is a box of its own.
  - The letters are read where they lie when the pointer arrives. Never scale or move an element that holds them by CSS while they can be reached: their measures come out wrong.
  - A link has to look like one under the pointer: the script draws a rule under its lettering (a path in `.jelly-rules`, bent by the same sums as the letters). A CSS rule that underlines a link on hover must leave such lettering alone (`:not([data-jelly-ready])`): an underline does not reach into the letters, and would show under the spaces only.
  - The pills fill from their border box, and turn their own colour to the fill's once it is up: otherwise the pill's colour shows as a line along the edge of the fill. The sound's dots keep the original's grey and measures (`--u` in `sound.css`). The sound has one button, at the top of every page: none on the opening spread.
  - Text that changes (the sound's "On" and "Off") is not set in letters: it is one `.jelly-letter` in the markup, and `sound.ts` rewrites it.
  - The scroll cue (`ScrollCue.astro`, `src/scripts/scroll-cue.ts`) shows by the clock, so browser tests run without it (`cue` in `tests/e2e/fixtures.ts`; `?cue=off`) and the visual tests hide it. It is `mix-blend-mode: difference` in a colour worked out from `--paper` and `--ink`: change those and it changes.
  - The cursor's ring and trail (`src/scripts/lib/cursor.ts`) and what the sound plays (`src/scripts/lib/sound.ts`, `src/scripts/instrument.ts`) are the original site's code, number for number: the script in its page's head, and the custom code on its opening page. Change a number only to follow a change there, and compare afterwards: the two cursors' pictures for the same strokes, and what the two sounds ask of a stand-in for Web Audio for the same mouse (they ask the same, instruction for instruction).
  - `instrument.ts` is fetched by `sound.ts` at an idle moment, never imported by an entry script: with it the opening page is over its eager budget. It is made within the press that turns the sound on, where it has arrived by then.
  - The sound's state is on the document (`data-audio`: absent, `on`, `playing`), not on its buttons, so both of them and the head script agree. Never name that attribute `data-sound`: that marks the buttons.
  - The choice of sound is kept for the visit (`sessionStorage`). The audio context is made as the page opens when the sound is on, which logs a warning in Chrome where no activation was carried over (a reload); that is expected.
- **The site's own videos** are not scenes either (`src/scripts/media.ts`, `src/scripts/player.ts`, `player.css`; the README has the full account). All of them start by themselves, silently, and go round; Vimeo's films keep Vimeo's player.
  - A video with sound is a film from a file, or a clip with `"muted": false`. Its holder is marked `data-player` and gets `PlayerControls.astro`; a silent loop gets the small pill, and its picture pauses and plays it. `<video>` always carries `muted` in the markup: sound is only ever given by the visitor.
  - `media.ts` (on every page) loads, starts and pauses every video and says what it is doing on its holder: `data-playing`, `data-started`, `data-held` (left for the visitor to start). The styles and the player go by those; a new state belongs there.
  - `player.ts` is fetched by `media.ts` only on a page with a player. Never import it from an entry script: the eager budget has about 0.2 KB to spare.
  - What a press does is `pressed()` in `src/scripts/lib/player.ts`: the picture turns the sound on first, then pauses and plays; the buttons do what they say.
  - The controls are unseen by `opacity` and `pointer-events`, never by `visibility` or `display`: the keyboard has to reach them while they are away.
  - The container for the controls' queries is `.player-ui`, not the holder: a panel's own lengths are in `cqw` of `.composition`.
  - A clip with sound is not a card (`panelCard()`): no canvas redraws it. Change the mark and the page changes with it.
  - Browser tests answer video requests with `serveStandInVideos` (`tests/e2e/fixtures.ts`): the test browser cannot play MP4, and CI has no media. To see the real files, use installed Chrome (`channel: 'chrome'`).
- **The heart** is the site's secret: a heart drawn with the cursor's trail is answered (the README has the full account). Nothing on a page may give it away.
  - `src/scripts/lib/heart-gesture.ts` finds a loop in the pen's path and judges it; its limits are in `HEART`. Change one only with drawings in hand: `?heart=debug` shows what each loop measured and collects them. Drawings by hand, hearts and what was not meant as one, are in `src/scripts/lib/heart-drawings.json` (in the format the debug mode saves; not formatted by Prettier), and the unit tests replay them beside the shapes that must not pass. A saved drawing holds the pen's last six seconds: cut away a heart drawn just before something marked as none.
  - A looser limit lets in what is no heart sooner than it lets in more hearts: a half-drawn heart joined to the stroke that led to it, a notched square, one loop of an ∞. Check a change against shapes like those, drawn with a stroke leading up to them, not only against hearts.
  - The pen is read at every mouse movement on every page. Keep `readHeart` cheap: measure a change with the recorded drawings (time per point, and the worst point), and never fit a loop that a cheaper test has already ruled out.
  - What watches the pen and answers (`src/scripts/heart.ts`, its clock in `lib/heart-beat.ts`) is loaded once the mouse has moved, never with the page: `cursor.ts` may import nothing from it or from `heart-gesture.ts` but types.
  - It is one motion, each part set off by the one before (caught, two beats, the words and the flood of ink on the second, the heart to the pointer, the flood back into it). A new part goes on that clock, not after it.
  - The words stand on the flood, never on the page: it is what makes them readable over text. It is drawn on the heart's canvas (`flood()` in `lib/heart-beat.ts`) and has to be over before the last letter has gone (`ends` in `heart.ts`); change `BEAT` or `FLOOD` and check that with a film.
  - The words are created by the script, hidden again when they have left (`hidden`), and never in the page's HTML: a search of the page must not find them.
  - Each letter's ink is in a `.heart-glyph` inside its `.jelly-letter`: the jelly owns the letter's `transform` and stroke, the arriving and leaving belong to the glyph.
  - The words fill the window, in two lines (`WORDS` in `heart.ts`; `font-size` in `cursor.css` is worked out from the lines' measures in ems: change the words and change it).
  - The cursor wears the heart that was drawn for twenty seconds (`WORN` in `lib/heart-beat.ts`; the animation that takes it back into the dot is in `cursor.css`: keep the two in step), on whatever page: `sessionStorage` holds its SVG path and when its time is up. `stillWorn` checks that string before any of it goes into the page.
- **The gate** holds the opening page back until its first windows are loaded (the README has the full account): a bar filling along the top, the signature drawn in line as far as the bar has got, then one motion that opens the page.
  - The root's `data-gate` runs `loading` → `falling` → `open` → absent. The script in `Site.astro`'s head sets it before the first paint (only for an arrival at the top of the page); `src/scripts/gate.ts` moves it on. All of `gate.css` hangs on the attribute: without it the page must be pixel for pixel what it was.
  - `gate.css` is imported after `webgl.css`: both withhold the lettering's paint, and the gate's rule has to win.
  - What the gate waits for is counted in `pageLoading` (`src/scripts/lib/loading.ts`). A script that loads something the first window needs says so there before `DOMContentLoaded`, as `loader.ts` does for the scenes a page is waiting for (`urgentWhen`). Something waited for that never reports keeps every visitor at the gate for its full 12 seconds.
  - The spread's scenes are ready before the gate opens and hold their entrance until it does: `gateHolds()` in the titles, text and strings scenes, and the `gate:opens` event to wake a scene that sleeps. An entrance added to the spread has to do the same, or it plays behind the gate.
  - The signature (`Signature.astro`: the picture's paths in the page, one to a letter) is drawn by two numbers, `--drawn` and `--inked` (registered in `intro.css`, so that they animate). Behind the gate the bar's `--gate-shown` is `--drawn`; without one a CSS animation draws it. `gate.ts` turns that animation off on the element as the gate goes, or the signature would be drawn a second time. Drawn and inked it must be the picture and nothing more: the pen's width is nothing then.
  - It is one motion (bar full and signature drawn, bar falls and signature inked, bar lands, strings and lettering): film a cold load (`recordVideo`, or frames under CDP throttling) before and after changing `GATE`.
  - Browser tests run without the gate (`gate` in `tests/e2e/fixtures.ts`, `?gate=off`), and so do the visual tests.
- **The contact page's cards** (`contact.css`, `src/scripts/contact-cards.ts`) are not scenes: the WeChat code beside its word, and Instagram's embed in a `<dialog>`.
  - While one shows, the rest of the page is blurred by `filter` on a list of elements, not by a backdrop: the word "wechat" has to stay sharp. An element added to the page or to `Site.astro`'s body has to join that list.
  - The hover rules sit in `@media (hover: hover)`: on touch screens a tap would leave them on.
  - The Instagram frame is created on the first opening. No test may reach instagram.com (`standInForInstagram` in `tests/e2e/contact.spec.ts`).
- **Lettering shared by these** is in `src/webgl/scenes/lettering/` (not a scene): the atlases, the reader and the geometry.
  - `read.ts` places letters as Chromium paints them: baselines on whole device-pixel rows, counted before any `transform` that moves the text; across, text keeps its fraction of a pixel, the move's included. `weight.ts` adds the weight Apple's text rendering adds, except to letters over 256 device pixels, which Chromium draws from their outlines. Change either only with a canvas-against-HTML comparison in hand.
  - A canvas's camera spans its whole device pixels (`Surface.columns` / `rows`), not its CSS size, which is a fraction off.
  - Atlases: weights 312 and 700 hold capitals, digits and punctuation (titles); 400 and 450 add lower case and accents (text). Lettering with another character, or a weight without an atlas, stays HTML.
  - The atlas pictures are not in Git LFS (see `.gitattributes`): tests in CI need them.
  - The atlas pictures are what the opening lettering waits for longest. `loader.ts` asks for a scene's atlases as the scene starts to load, beside three.js, and `lettering/files.ts` (no three.js in it) fetches them one at a time: the headline's of a page that waits for it, then its copy's, then the rest. `lettering()` in `loader.ts` names the elements each scene reads its font weight from: keep it in step with the scenes' `create`. Film a cold load on a slow line (CDP `Network.emulateNetworkConditions`, cache off) before and after changing the order.
- A scene that smooths its own edges exports `flat = true` and gets a canvas without multisample or depth buffers.
- Use the `webgl-scene` skill to add or change a scene.

## The editor

`pnpm editor` lets case studies be changed in the browser: the site's own page in a frame, the JSON written as it is edited, publishing from the sidebar (the README has the full account).

- **The built site contains none of it.** Nothing under `src/` may import from `editor/`. `editor/` may import pure modules from `src/lib/` (`schema.ts`, `layout.ts`, `rich-text.ts`).
- **A page opened with `?edit` is at rest** (`data-still`, `still()` in `src/scripts/lib/preferences.ts`): none of the site's scripts start, and every scene's holder says `off`. A new entry script, or a new effect that starts by itself, has to check `still()`, or it moves what the editor is measuring. What only a script would hide at rest is hidden by `AT_REST` in `editor/client/page.ts`.
- **The editor never renders a panel.** After a save it fetches the page and swaps the HTML that changed (`refresh`, `morph`). It finds the canvas and its panels by the selectors in a `PageLayout` (`CASE_STUDY`, `GALLERY` in `editor/client/page.ts`) and compares `depth` levels under `main`: change the nesting in `[slug].astro` or `Home.astro` and change the layout there. Panels are matched to the document's by their order.
- **While dragging, `Page.show()` writes the custom properties `ShowcasePanel.astro` writes** (frame, layers, type size). A property added to one has to be added to the other, or a panel jumps when the save comes back.
- **Every write goes through `Store`** (`editor/server/store.ts`): the site's schema decides, Prettier formats. A new field in `schema.ts` needs a control in `editor/client/side.ts` to be editable; nothing else.
- **A running editor holds the schema it started with.** After a change to `schema.ts`, restart it: until then it refuses every file that uses the new field (`Failed to reload … does not match collection schema` in its log), shows those pages as they were, and saves nothing on them.
- **A film is a Vimeo film, a file, or both** (`vimeo` and `src` in `schema.ts`; one is required). The page plays the file when it exists (`ShowcasePanel.astro` looks on disk), so never require `vimeo`, and never treat a missing file as an error while the film has a Vimeo number.
- **A crop must have its frame's proportions** (`editor/lib/crop.ts`): the page stretches the cropped part over the frame. Anything that changes a picture's frame has to refit its crop (`fitCrop`).
- **The gallery is edited as a sheet of panels** (`sheet()` in `editor/lib/gallery.ts`); the opening and the contact page as forms. Their writes go through `Store.writeData`, which holds each file to its schema.
- **`editor/server/` and `editor/lib/` run in Node as they are** (type stripping): `.ts` in relative imports, `import type`, no parameter properties, no enums.
- **The effects' strengths** (`src/lib/effects.ts`, `src/data/effects.json`; the **Effects** sliders of the preview, `editor/client/effects.ts`) are shares of what each effect was designed with: 1 is as designed.
  - A page says the ones that are not 1 on its root (`data-tune`, `--tune-marquee`), and scripts and scenes ask `tuned('<name>')` (`src/scripts/tuning.ts`) each time they work an effect out, never once at the start: the sliders change the root of a page that runs.
  - A strength multiplies a constant where it is used; the constants stay what the design is. Add one in `EFFECTS`, in `schema.effects`, and at the place of use; the sliders follow from `EFFECTS`.
  - No script of the site may import `src/lib/effects.ts` except for its types: its words are the editor's. The eager budget has about 0.2 KB to spare.
  - At 0 an effect must be off cleanly, and at its `max` still sound (a picture that covers its frame, a spring that does not creep: see `innerAt`, `swing`). Try both ends before raising a limit.
  - Browser tests run with every strength as designed (`tests/e2e/fixtures.ts` takes them off the root), so a test never depends on what the site is set to.
- **Publishing commits only `CONTENT`** (`editor/server/publish.ts`). Never add a code path to that list: a push of those paths alone goes without the full checks (`paths-ignore` in `ci.yml`, held to the list by a test).
- **The repository puts the site online** (`.github/workflows/deploy.yml`, on every push to `main`): on this computer the editor commits, pushes and follows that run with `gh` (`follow()`, by the workflow's file name and its steps' names). So a push to `main` is a release: push code there only when it may go live. Rename the workflow file and change `WORKFLOW`; give a new step there a name a visitor to the editor can read.
- **The editor answers this computer only**, unless it is started with `--public-host` for a tunnel (the README's "The editor from elsewhere"). Then the door (`editor/server/door.ts`) is the first middleware of the server, in front of Vite's own files, and asks everyone for the password: never trust a request's `Host` or forwarded headers to tell this computer's browser from a stranger, a tunnel passes them on as they were sent. A new way into the server (a middleware, a WebSocket) has to stand behind the door.
- **Never try the editor on real content.** Its tests use throwaway folders. In a browser, make a scratch page from the pages list, delete it there afterwards, and run `Store.sweep(true)` so its media and its `images.json` entries go to `.editor/trash/`; `git status` must then be clean. The gallery, the opening and the contact page have no scratch copy: copy `src/data/*.json` aside first, undo what was tried, and put the copies back.
- Headless Chromium crashes when the frame leaves a previewed page with scenes running; drive the editor with `channel: 'chrome'`.

## Verification

- **Markup and CSS refactors must be pixel-identical.** Before changing anything, run `pnpm build && pnpm test:visual:update` to record a baseline. Afterwards, run `pnpm build && pnpm test:visual`. Baselines live in `.visual/` (local, gitignored). Update a page's baseline only when it is meant to change, using `-g "/<route>/"`.
- **Accessibility:** axe checks WCAG 2.2 A/AA on key pages.
  - Acid-on-paper fails contrast by design. It is excluded there and checked under `prefers-contrast: more` instead.
  - Accessible names must contain the visible label (WCAG 2.5.3).
- **CI draws WebGL in software, a frame or so a second for a scene that fills the window**, and a scene moves at most a tenth of a second a frame (`MAX_DELTA`): there everything takes its time, and a test that passes here can run out of it.
  - Keep the window of such a test small (`WASH_WINDOW` in `tests/e2e/webgl.spec.ts`), and the pointer inside it: a wheel turned outside the window passes the page's listeners by.
  - To try a test on a slow machine: `taskpolicy -c background pnpm exec playwright test …` (macOS, its low-power cores; slower still than CI).
  - To try a change on CI without a release: push a branch, then `gh workflow run ci.yml --ref <branch>`.
- **The editor changes the content at any time**, and a publish skips these tests: read orders, sizes and words from the project files (`projectFile`, `slugsInOrder` in `tests/routes.ts`), never write them into a test.
- **Playwright traps:**
  - Wrappers whose children are all absolutely positioned (`.intro-rules`) have zero size and count as hidden. Assert on a child instead.
  - A browser that only pretends to a pixel ratio (Playwright's `deviceScaleFactor`, a device mode) reports the screen's own pixels as a canvas's device-pixel box. The stage takes the observer's count only if it is the layout's to within a pixel (`devicePixelCount` in `stage.ts`); without that a scene is drawn at the wrong scale there.
  - Animated GIFs and SVGs are masked in screenshots.
  - Playwright's `deviceScaleFactor` emulation snaps layout to CSS pixels, but real HiDPI screens snap to device pixels. To check pixel alignment at 2×, launch Chrome with `--force-device-scale-factor=2` and use `viewport: null`.
- **Look at visual work.** Take Playwright screenshots of the page and inspect them; passing tests are not enough. Headless Chromium has no WebGPU adapter and runs the WebGL 2 backend; installed Chrome (`channel: 'chrome'`) runs WebGPU. Check scenes on both.
- **Tests of scenes that draw page images** call `serveStandInImages(page)` (`tests/e2e/fixtures.ts`), so they pass without the real media.
- **Tests that count canvases** (`.webgl-surface.showing`) must name the scene's own targets: the text scene keeps a canvas showing while a block is part-way in or the pointer is near it.
- **Tests on `/` or `/intro/` with a mouse** start while the spread opens: its strings ring for some seconds and its lettering is the canvas's. Wait for `spreadAtRest(page)` (`tests/e2e/webgl.spec.ts`) before comparing pictures or counting active scenes.
- **Tests that scroll to the very end of the gallery, a case study or the contact page with a mouse** enter the wash's runway and open the next page. Scroll to the footer instead, or use `?wash=none`.
- **Playwright's `mouse.wheel` may never return if the page navigates while it is handled.** Race it against a timeout (see `wheelOn` in `tests/e2e/webgl.spec.ts`).
- **Screenshot comparisons near the pointer:** the page's own cursor leaves a trail that takes two seconds to fade, with a grain up to five pixels beside it, and its ring is up to 35 pixels in radius while it moves. The trail is a straight line from where the pointer was to where it is, however far: a jump across the window (`mouse.move(2, 2)`) draws one across everything between. Keep the pointer's path out of any area a test compares pixel for pixel.

## Conventions

- **TypeScript (strictest):** no `any`, no non-null `!`, no unchecked JSON. Pure logic lives in side-effect-free modules with a `*.test.ts` alongside.
- **Script structure:** client modules export `setupX()`. Entry modules (`site.ts`, `home.ts`, `intro.ts`, `case-study.ts`, `contact.ts`) call them.
- **No UI framework.** Astro components and plain TypeScript keep pages at about 10 KB of JS; add a framework only for a real need.
- **Accessibility preferences:** every new effect must respect `prefers-reduced-motion`, `forced-colors`, `prefers-contrast` and save-data.
- **Formatting is automatic:** a Claude Code hook (`.claude/hooks/format.mjs`) runs Prettier on each file Claude edits, and lefthook formats and lints staged files on commit.
- **Commits:** use conventional commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`). Record formatting-only commits in `.git-blame-ignore-revs`.
