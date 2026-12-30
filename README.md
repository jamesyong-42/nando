# Nando Correa — Creative Work

An Astro portfolio with an animated introduction, a project index, 24 case studies and a contact page. It builds to static HTML. The site serves its own artwork, clips, image sequence and available full films. Case studies waiting on an original use their Vimeo player and local poster. Reduced-motion and data-saving preferences keep full films paused until the visitor presses play.

A small three.js layer enhances the site. On the opening spread the giant lettering arrives from hairlines and the acid rules become strings you can pluck with the pointer, and the featured cards, like the pictures and loops of each case study, flex with the scroll speed and answer the pointer. All are progressive enhancements. The plain HTML version shows whenever WebGL is unavailable, or the visitor prefers forced colours or less data. The site does not ask whether the system wants less motion: it moves for every visitor (see "A page that holds still"). Phones have the same effects, but for what needs a pointer that hovers.

## Develop

You need Node.js 26 (see `.nvmrc`; 22.23.4 or newer works), pnpm 11 or newer (the pinned version is downloaded automatically) and Git LFS. The media commands also need FFmpeg.

```sh
git lfs install   # once per machine, before cloning: videos and images live in Git LFS
pnpm install      # also installs the Git hooks
pnpm dev
```

| Command                                    | What it does                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `pnpm dev` / `pnpm build` / `pnpm preview` | Develop, build `dist/`, serve the build                                                          |
| `pnpm verify`                              | Everything CI runs: lint, format, types, unit tests, build, bundle budget and browser tests      |
| `pnpm check`                               | Type-check `.astro` and `.ts` files                                                              |
| `pnpm lint` / `pnpm format`                | ESLint and Prettier (`lint:fix`, `format:check` also exist)                                      |
| `pnpm test`                                | Unit and component tests (Vitest)                                                                |
| `pnpm test:e2e`                            | Browser tests: every page, interactions, WebGL and accessibility (Playwright, desktop and phone) |
| `pnpm test:visual`                         | Compare full-page screenshots with a local baseline (see below)                                  |
| `pnpm check:bundle`                        | After a build: JavaScript budget per page, and three.js only where a scene needs it              |
| `pnpm media:check` / `pnpm media:catalog`  | Audit the media library / regenerate `MEDIA.md` and `FILMS-TO-REQUEST.md`                        |

Browser tests need Chromium once: `pnpm exec playwright install chromium`.

### Deploy

`dist/` is the complete production site. A static host can serve its directories and `index.html` files directly. No API keys or Readymag account are required.

- The host must fetch Git LFS files when it checks out the repository (on Vercel, enable **Git LFS** in the project settings). Otherwise it publishes LFS pointer files instead of media.
- Set `SITE_URL` (for example `https://nandocorrea.com`) in the build environment. Pages then get canonical URLs and absolute Open Graph image URLs, which LinkedIn and other networks require.
- The numbered Readymag routes are built as `/3/` and so on. Whether `/3` without a slash also works depends on the host.
- The addresses of the WordPress site that had the domain before (`/home/project/<name>`) are built the same way, each leading to its case study ([`src/lib/old-addresses.ts`](src/lib/old-addresses.ts)). The host has to answer a directory three levels deep with its `index.html`.

#### Amazon S3 and CloudFront

The `nando-portfolio` CloudFormation stack in `us-east-2` hosts the portfolio. Its template creates a private S3 bucket, a CloudFront distribution with signed origin requests, and the viewer-request function that resolves directory URLs and leads a second domain name to the site's own. The stack outputs give the bucket name, distribution ID and public HTTPS URL. [Live portfolio](https://d12xmq5wqpslxz.cloudfront.net/) · [Hosting template](infra/portfolio.yaml)

To provision the stack or apply a hosting change, run the first command. To look up an existing deployment, run the second.

```sh
aws cloudformation deploy --region us-east-2 --stack-name nando-portfolio --template-file infra/portfolio.yaml --tags Project=nando-portfolio
aws cloudformation describe-stacks --region us-east-2 --stack-name nando-portfolio --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
```

**A domain of the site's own.** The template takes the site's name, a second name that leads to it, and a certificate for both; without them the distribution answers to CloudFront's name alone.

1. Request the certificate in `us-east-1` (CloudFront reads no other region) and add the validation records it names to the domain's DNS: `aws acm request-certificate --region us-east-1 --domain-name nandocorrea.com --subject-alternative-names www.nandocorrea.com --validation-method DNS`.
2. Once it is issued, give the stack the names: add `--parameter-overrides SiteDomain=nandocorrea.com OtherDomain=www.nandocorrea.com CertificateArn=arn:aws:acm:us-east-1:…` to the `deploy` command above. Nothing changes for visitors yet.
3. Point the names at the stack's `DistributionDomain` output in the domain's DNS: a CNAME for `www`; for the bare name an alias record, which Route 53 has and many other DNS hosts do not (there, make `www` the site's name and forward the bare name to it).
4. Set the repository variable `SITE_URL` to the site's address and run the Deploy workflow again, so that canonical and Open Graph URLs name it.

The parameters are kept by the stack: a later `deploy` without them leaves the names as they are. Its tag is not: a `deploy` without `--tags` takes it off the stack and everything in it.

From a checkout with Git LFS media, use an authenticated AWS CLI v2 profile and `jq`. Substitute the `BucketName` and `DistributionId` outputs below. Set `SITE_URL` if using a custom domain. By default the build uses the distribution's HTTPS hostname.

```sh
git lfs pull
pnpm install --frozen-lockfile
pnpm deploy:aws s3://YOUR-BUCKET YOUR-DISTRIBUTION-ID --dry-run
pnpm deploy:aws s3://YOUR-BUCKET YOUR-DISTRIBUTION-ID
```

The dry run builds the portfolio and previews the S3 transfers. A release uploads assets before HTML, caches fingerprinted assets for a year, and waits for the CloudFront invalidation. Older assets stay available to visitors with an open page. To verify the release, open `/`, `/contact/`, and `/3` (which leads to the first case study), then play a local clip and seek forward.

For a shared bucket, supply the prefix in the S3 URI and set the same prefix as the default behavior's **Origin path**. Public URLs still start at the root of the hostname. Grant CloudFront read access to that prefix and associate the template's directory-index function with the **Viewer request** event. Deleting the project stack after a successful creation retains its bucket and objects. [AWS origin access guide](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html)

#### From the repository

Every push to `main` goes online by itself. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) fetches the site's media from Git LFS, runs the unit tests (they hold the content to its rules) and then `pnpm deploy:aws` as above: build, upload, clear CloudFront's cache.

- Releases go one at a time, in the order they were pushed.
- The media's LFS objects are cached between runs, so a release downloads only the files that are new.
- The full checks (`ci.yml`: lint, types, browser tests) run beside a release, not before it. A failure there does not hold the site back; look at it. The browser tests are shared out over six machines (`part` in the workflow: add a number to share them out further); each failed part keeps its report.
- A push of content alone, which is what the editor publishes, goes without the full checks: the release's unit tests and the media audit (`media.yml`) are what check it. **Actions → CI → Run workflow** runs them all the same.
- **Actions → Deploy → Run workflow** puts `main` online again without a push.

The repository has to be given these, under **Settings → Secrets and variables → Actions**:

| Kind     | Name                                         | What                                                               |
| -------- | -------------------------------------------- | ------------------------------------------------------------------ |
| Variable | `DEPLOY_BUCKET`                              | The stack's `BucketName`, as `s3://…`                              |
| Variable | `DEPLOY_DISTRIBUTION`                        | The stack's `DistributionId`                                       |
| Variable | `AWS_REGION`                                 | The bucket's region (`us-east-2`)                                  |
| Variable | `SITE_URL`                                   | Only for a custom domain; otherwise the distribution's own is used |
| Secret   | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | An access key of the deploying user                                |

The deploying user may do what the script does and nothing else: list and write the bucket, read the distribution and clear its cache ([template](infra/deployer.yaml)). To make it, and to hand its key to the repository without the key appearing anywhere:

```sh
aws cloudformation deploy --region us-east-2 --stack-name nando-portfolio-deployer --template-file infra/deployer.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides BucketName=YOUR-BUCKET DistributionId=YOUR-DISTRIBUTION-ID
user=$(aws cloudformation describe-stacks --region us-east-2 --stack-name nando-portfolio-deployer --query 'Stacks[0].Outputs[0].OutputValue' --output text)
read -r id secret < <(aws iam create-access-key --user-name "$user" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)
printf %s "$id" | gh secret set AWS_ACCESS_KEY_ID
printf %s "$secret" | gh secret set AWS_SECRET_ACCESS_KEY
```

To change the key, make a new one the same way, then remove the old one with `aws iam delete-access-key`. A user holds two keys at most.

## Edit the portfolio

| To change                                                                    | Edit                                                              |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Project names, credits, awards, paragraphs and artwork                       | One JSON file per case study in `src/content/projects/`           |
| Opening statement, logo, share image and the menu's link                     | `src/data/identity.json` and `src/components/Intro.astro`         |
| Featured films, order, hover titles, archive links and projects that are off | `src/data/home.json`                                              |
| The side works: pictures and videos with a few words each                    | `src/data/works.json`                                             |
| Biography, social links and contact artwork                                  | `src/data/contact.json`                                           |
| Type, colours, desktop compositions and phone layouts                        | `src/styles/`, one partial per part of the site (see `index.css`) |
| Audio, cursor gestures, scroll motion and media controls                     | `src/scripts/`                                                    |
| WebGL scenes                                                                 | `src/webgl/` (see [WebGL](#webgl))                                |

Case studies can also be changed without editing a file: see [The editor](#the-editor).

Every JSON file is validated against `src/lib/schema.ts` when the site builds, so a typo fails the build with a message naming the file and field.

**Ruled lines.** The acid lines behind the gallery and the case studies go through the whole height of the page. A page names where a few of them lie (`rules`, canvas units from the top); the rest follow above and below at the distance those keep (`carriedRules` in `src/lib/layout.ts`). A case study that names none is ruled at the usual distance. They are the desktop's; on a phone a case study has the lines its own layout names (`phoneLayout.rules`), and the gallery has none.

**The gallery's grid.** On the desktop the featured cards stand on three columns, five of the ruled lines' distances from one to the next (`COLUMNS`, `CARD` and `PITCH` in `src/lib/gallery.ts`), so none lies over another. All the cards of a column travel alike with the scroll, each column at a pace of its own and none of them fast (`TRAVELS`): cards only draw apart on the way, never into each other. On phones the cards stand one under the other, `PHONE_APART` from one to the next, and the list of other work follows the last of them, each title on as many lines as it needs. Browser tests scroll through the gallery on both and look for cards that lie over each other.

**All projects.** The index of every project (`AllProjects.astro`) is folded behind one line at the gallery's end, and on every case study above the links to the ones before and after it.

Each case study has a URL derived from its filename. `order` sets previous/next navigation, the expanded project index and the numbered Readymag routes, so orders must run from 1 without gaps. Paragraphs accept `*italic highlights*`. Each panel’s `frame` is `[left, top, width, height]` on the 1024-unit desktop canvas. `layer` controls overlaps. Edit the project `height` when extending a desktop composition.

- **Copy is set as the original sets it**, on both canvases: every space and line break of the text is kept (`white-space: pre-wrap`; the original has two spaces in places, and a blank line between paragraphs is an empty line of the text), and the letters stand a fifth of a canvas unit closer whatever their size. With anything else the lines break elsewhere. A block marked `note` is set in grey.
- **The heading's details** (client, credits, category) stand about one line, 268 units down the canvas, however many lines the client takes. The category begins where its column does; `categoryRight` sets it against the right edge, as four of the original's pages have it.
- **`blocks`** are plain blocks of colour behind the panels of the desktop canvas (`frame`, `color`, `layer`), as `phoneLayout.blocks` are on a phone's.
- **Rounded corners:** a picture has the original's, two canvas units on either canvas; a panel's `radius` says otherwise (a film's 10, or 0 to take a picture's off), and `phoneRadius` says it for phones alone. What is as wide as its canvas is not rounded, unless its panel gives a `radius` (on the desktop's canvas only: on a phone the canvas is the screen), nor is a drawing or a cut-out (`corners()` in `src/lib/corners.ts`).
- **`motion`** moves a panel as the page scrolls, as `phoneMotion` does on a phone canvas and by the same sums (below). On a page that holds still a panel stands where it was set.
- **Three switches** on every picture and video, in the editor under "How it moves" (`src/lib/panel-effects.ts` says what a panel does that has none of them in its file):
  - `parallax`: `false` stands a panel at its frame, on both canvases, and leaves its `motion` and `phoneMotion` in the file; `true` gives one without a travel a gentle one (`gentleShift`): in its set place in the middle of the window, up to 12 units below it as it comes in and above it as it leaves (5 on phones). Pictures and videos added in the editor have it.
  - `tilt`: `false` stops the lean under the pointer. Films, clips with sound, slideshows and the sequence never lean, for their controls have to hold still, nor does what runs off the sides of the page.
  - `rise`: a panel comes up by about 10 pixels as it enters the window (6 units; 8 on phones), once, in the time and with the ease of a letter that rises into its line (`src/scripts/rise.ts`). Panels that come in together follow one another as lines of text do. A panel whose travel is an arrival already (it grows, turns, fades, slides in or hangs back) does not, unless it says `true`. `?rise=off` turns it off for the tab.

**On phones** every case study has a layout of its own on a 320-unit canvas (`phoneLayout`), panel for panel the original's phone version: pictures from edge to edge or wider than the window, a film on its side. The heading above it, the menu and the gallery are the owner's own design for phones (December 2026).

- `phoneLayout.height` sets the scroll length. A page made in the editor has a phone canvas from the start.
- **The heading has the first window to itself**, whatever the window's size: the category, the title in large capitals, the client, the credits and, at the window's foot, one line of awards, one under the other. The texts are the project's own; there is nothing to set for phones. The title breaks wherever a line is full, inside a long word too, as the owner drew it (THE / PENGUI / N & THE / WHALE). The block is as tall as the window (`100svh`, the window with the browser's bars showing), and in a window too short for its lettering all of it is made smaller until it fits (`--head-unit` in `case-study.css`). How much room a heading needs is worked out from its texts and the widths of the font's letters (`headingRows()` in `src/lib/phone-heading.ts`; a browser test holds the count of lines to the page's). What follows on the canvas starts at the fold, wherever the original has its first thing: everything is moved by the difference (`--phone-shift`). In a window lower than nine eighths of its width (a phone on its side) the block is that tall instead, and is more than the window.
- Each panel's `phoneFrame` places it, `phoneLayer` stacks it, and `phoneAngle` rotates it around its centre (`angle` does on the desktop's canvas; a panel that is turned on either is left to the page: no canvas redraws it, and it does not lean). A panel marked `desktopOnly` is left out on phones, and so is one without a `phoneFrame`: it has no place there. One marked `phoneOnly` exists only there. `phoneFullHeight` makes one at least as tall as the window, whatever the phone (by up to 64 units more than its frame, half of it above and half below).
- `phoneMotion` moves a panel as the page scrolls, in the phone canvas's units (`src/scripts/phone-motion.ts`). On a page that holds still the panel stands where its travel ends.
- `phonePan` sends a panel sideways by `x` and back, for ever, `seconds` each way: it shows a picture wider than the window from end to end. It is a CSS animation, and stops on a page that holds still.
- `phoneLayout.rules` lists the ruled lines (`[left, top, width]` each), and `blocks` plain blocks of colour behind the panels.
- The copy keeps the line breaks it is written with, and is set as the original's phone copy is: 30 units on a line height of 31. A panel can name its own `phoneSize` (in units) and `phoneLeading` (a share of the size), and `phoneSerif` sets it in Georgia throughout, as two of the original's pages do.
- The timing of `motion` and `phoneMotion` was measured on the original, on both canvases (`src/scripts/lib/phone-motion.ts` has the sums, its tests the measurements; at steps of 20 units they are within a unit of the original for every travel its case studies have):
  - it starts as the panel's top meets the bottom of the window (its middle or its top with `at`), `offset` units later;
  - a move lasts its length divided by `speed`, a change of size, angle or opacity alone 300 units divided by `speed`;
  - it is eased slow-fast-slow by squares, or fast then slow with `ease: "out"`;
  - `fromScale` and `fromRotate` say where the size and angle start, and `fade` lets the panel fade in over its travel;
  - panels that share one animation in the original travel together, from where the highest of them starts: each of the others says so with a negative `offset`, the distance between their tops.

A project without a `phoneLayout` falls back to a vertical flow with optional `phoneOrder` and `phoneAspect`. Both layouts support alternate `phoneSrc` and `phoneCrop` values. A `phoneCrop` changes nothing on the desktop: a picture is cropped there only by its `crop` (the pictures that name the whole picture, `[0, 0, 100, 100]`, are stretched over their frame, as they were while a phone crop still had that effect). Image crops use percentages of the original artwork.

### The side works

`/side-works/` is a page for pictures and videos with a few words each (`src/data/works.json`, filled in the editor's **Side works**). There is no such page until it has a work; until then the menu's link that names it leads to the gallery. (The idea is Codrops' [infinite scroll gallery with page transitions](https://tympanus.net/codrops/2026/07/30/building-an-infinite-gsap-scroll-gallery-with-parallax-and-flip-transitions/); none of its code is here, nor GSAP.)

- **The column goes round.** The works follow one another down the page, on the gallery's columns, a wide one over two of them (`placeWorks()` in `src/lib/works.ts`). With enough of them the page has no end: it is as long as forty turns of the column, which stands in a box that stays in the window, and each work is moved to where the scroll has brought it (`src/scripts/works.ts`, the sums in `src/scripts/lib/works.ts`). Resting near its end the page is taken back whole turns, to the same picture. With few works it is a plain page with an end, which leads on to the contact page.
- Each work goes a little faster or slower than the page (`SPEEDS`), by so little that none comes to lie over the next while they can be seen. They answer the scroll and the pointer as the cards of a case study do.
- **A press opens a work.** It grows from its place to the window's left, on a phone to its top, while the others leave, and its title and description arrive beside it letter by letter. Back, Escape and the browser's own way back put it back. A video with sound (**It has sound** in the editor) has the site's player once it is open, and is silent again once it is put back.
- Holding still, and without scripts, it is a plain page of pictures with all their words under them.
- Its tests (`tests/e2e/side-works.spec.ts`) run once there is a work.

### The gallery's deal

Every visit deals the gallery's featured cards anew, so that whoever comes back finds other projects at the top (`src/scripts/lib/deal.ts`). The _places_ stay as designed: a card's frame, the travel of its column and its place on phones. The _projects_ are dealt into them, each once, and so are the rounded corners, on phones as on the desktop: the gallery keeps as many very round cards (`radius` 200) as `home.json` has.

- A deal is kept for the visit (the tab's session), on `/` and `/home/` alike, so Back finds the gallery as it was left. `?deal=7` asks for a certain one, `?deal=off` for the file's order; both last for the tab's session.
- A card marked "Desktop only" keeps its place: phones have none for it, and a project dealt there would be missing on them.
- **On a phone** the cards are of one size, one under the other, and carry no captions: a card's title comes up across the window while the card is in the middle of it (`CENTRED` in `src/scripts/home.ts`), as it does on a desktop under the pointer.
- A card without a clip (`src`) shows its picture alone, and is redrawn and answers the pointer like the others.
- The keyboard and screen readers follow the cards from the top of the page.
- Without scripts, without storage and in the editor's page at rest the gallery stands in the file's order. The browser tests run that way too, except the deal's own (`tests/e2e/deal.spec.ts`).
- "Deal the cards anew on every visit" in the editor's **Gallery** turns it off (`"deal": false` in `home.json`).

### The editor

`pnpm editor` opens the site in an editor in the browser, on this computer. It is for changing case studies without touching a file: the page stands in a frame exactly as the site draws it, and is changed where it stands.

| To                          | Do                                                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Move or size something      | Click it, drag it, or drag a handle. A picture's corner keeps its proportions; Shift frees them.                                                                                                                |
| Turn something              | Drag the round handle over its box (Shift: steps of 15°; near a quarter turn it settles on it, Alt turns that off). **Angle** in the sidebar says it in degrees; 0 stands it straight. Each screen has its own. |
| Line things up              | Dragging brings a box onto the lines of the page and of the other boxes; Alt turns that off.                                                                                                                    |
| Move by a unit              | The arrow keys (with Shift, ten).                                                                                                                                                                               |
| Change a text               | Double-click it and type. ⌘I highlights the selected words, and takes the highlight off them again; so do **Highlight** and **Plain** in the sidebar. Esc, or a click elsewhere, leaves it.                     |
| Set a text's style          | **Style** in the sidebar: copy (blue), a pull quote (large yellow capitals) or a note (grey). **Size** and **Line height** are the screen's on show: **Phone** has its own.                                     |
| Show something on phones    | **Screens** in the sidebar. What had no place on the phone's page gets one; switch to **Phone** to move it.                                                                                                     |
| Add a picture or a clip     | Drag the file in from the computer, or use **＋ Picture or clip**.                                                                                                                                              |
| Add a film                  | **＋ Film** takes a video file; **＋ Vimeo film** a link. A dropped video over 30 seconds is a film.                                                                                                            |
| Move a film off Vimeo       | Select it, **Upload its video file…**. It then plays from the site; its Vimeo number can stay or go.                                                                                                            |
| Crop a picture              | Double-click it and drag the picture inside its frame; **Zoom** is in the sidebar. Esc when done.                                                                                                               |
| Make a slideshow            | **＋ Slideshow** takes several pictures; the sidebar orders, removes and adds to them.                                                                                                                          |
| Add a text                  | **＋ Text**.                                                                                                                                                                                                    |
| Change what is selected     | The sidebar: its place, its layer, on which screens it shows, and what belongs to its kind.                                                                                                                     |
| Change the page             | Click the paper: title and its line breaks, client, category, credits, awards, the lines across it.                                                                                                             |
| Make the page longer        | Drag **Page end**. A page also grows by itself when something is put below its end.                                                                                                                             |
| Undo, redo                  | ⌘Z, ⇧⌘Z. Also: ⌘D duplicate, ⌘C ⌘V, ⌫ delete, `[` `]` backward and forward, ⌘-click for what is under.                                                                                                          |
| See the phone's layout      | **Phone**. A page with a phone canvas is arranged there by hand; in a column, drag a panel to its turn.                                                                                                         |
| See it as visitors do       | **Preview** (⌘E): the page itself, moving, in the whole window. **Edit** comes back.                                                                                                                            |
| Add, order, delete pages    | The page's name at the top of the sidebar opens the list.                                                                                                                                                       |
| Arrange the gallery         | Open **Gallery**: drag and size its cards, on desktop and on phones (a new one takes the next free place of the grid); the sidebar has each card's project, title and video, and the list under the cards.      |
| Switch a project on or off  | **Gallery**, under **Projects**: each is a card, in the list, only a page, or off (see below).                                                                                                                  |
| Name the menu's link        | **Opening**, under **The menu's link**: its name, the page it leads to, and whether it is there at all.                                                                                                         |
| Fill the side works         | Open **Side works**: add pictures and videos (or drop them on the page), and give each a title and a description. ↑ and ↓ order them.                                                                           |
| Change the opening, contact | Open **Opening** or **Contact**: their words and links are in the sidebar.                                                                                                                                      |
| Change the background       | Click an empty part of any page: **Background of the whole site** is in the sidebar (see below).                                                                                                                |
| Tune the effects            | **Effects**: sliders beside the running page for how strong the effects are, on the whole site (see below).                                                                                                     |
| Say what should change      | **Comment**: the running page, and C to hold a frame of it and mark it (see **Comments** below).                                                                                                                |
| Put it online               | **Publish…**                                                                                                                                                                                                    |

Every change is saved as it is made, to the same JSON files a developer edits, formatted the same way, and refused if the site's schema would refuse it. There is no other copy of the content: what the editor shows is what is in the working tree.

**Where a project stands** is one choice in the gallery's sidebar (`standing` in `editor/lib/gallery.ts`):

- **Card**, **In the list**, **Page only** (reached from the project index and from its neighbours) or **Off**.
- The gallery's _places_ are its design, so they stay where they are drawn: with a card gone, the lowest place is given up and what is under the cards moves up by as much. What is taken out is kept beside the gallery (`aside` in `home.json`), so a project that is put back finds its card, its row and its place as they were.
- A project that is off (`off` in `home.json`) has no page on the site: its address leads to the gallery, and the index, the previous/next links and the list pass over it. In the editor its page is still there to work on.

**Texts.** A text is set in one of three styles (**Style**): the site's copy, blue, 30 units on a line height of 1.5; a pull quote, large yellow capitals (80 units on a line height of 1; on phones 40 on 1, this site's own, as the original has no pull quote there); or a note, the copy in grey at whatever size it has. Becoming a pull quote a text takes its measures, and leaving it the copy's (`withStyle`, `MEASURES` in `editor/lib/document.ts`). **Size** and **Line height** then change it for the screen on show: the desktop's page and the phone's each keep their own (`size` and `leading`, `phoneSize` and `phoneLeading`), so a change made under **Phone** changes phones only. Highlights are per word: select words in the text and press ⌘I, or **Highlight**; the same again, or **Plain**, sets them as the rest (only those words, wherever the highlight began and ended). **Plain** with nothing selected takes every highlight off the text.

**Screens and places.** On a page with a phone canvas, a panel is on phones only if it has a place there (`phoneFrame`): the page leaves out one that has none. The original's pull quotes are like that, made for the desktop alone. **Screens** says so ("Desktop only"), and choosing "Desktop and phones" or "Phones only" gives the panel a place: in the middle of what the window shows when the phone's page is on show, else under whatever stands above it on the desktop's page (`phonePlace`). It may lie over what is there; it is moved from there by hand.

**Turning.** The round handle over a selected box turns it about its middle (`angle` on the desktop's canvas, `phoneAngle` on a phone's). The other handles then size it along its own sides, and the side opposite stays where it is (`resizeTurned` in `editor/lib/geometry.ts`). A turned picture is drawn by the page alone: it does not lean under the pointer and no canvas redraws it, and a turned text is not redrawn letter by letter (`turned()` in `src/lib/panel-effects.ts`); the scenes read a thing's upright box. Its parallax and its rise are as ever.

**Media.** The browser prepares a dropped file itself, so nothing needs installing: it measures it, brings a picture wider than 2560 px down to that, makes the 720 px rendition for phones, takes a clip's first frame as its poster, and marks a picture with see-through parts as a cut-out. Files go to `public/media/projects/<slug>/` under plain names, and `src/data/images.json` is kept up to date. A video becomes a clip (a loop, in `videos/clips/`; silent until "Silent" is unticked in the sidebar, which gives it a player), a film (with its player and sound, in `videos/films/`) or a gallery card's preview (`videos/previews/`); the sidebar turns a clip into a film and back. Films are written to disk as they arrive, up to 2 GB.

**Films.** A film panel has a Vimeo number (`vimeo`), a video file (`src`), or both, and plays from its file whenever that is there. So a film is moved off Vimeo by giving it its file: nothing else about the panel changes, and a file whose place was kept for it (see [MEDIA.md](MEDIA.md#filing-the-originals)) is filed under that name.

**Effects.** The **Effects** button shows the page as visitors have it, moving, with sliders beside it for how strong the site's effects are. Each is a share of what the effect was designed with: 100% is as designed, and a mark on the slider shows where that is.

| Slider               | What it changes                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Picture drift        | The inner parallax of the gallery's cards: how fast a picture moves in its frame, and how much larger than it it is |
| Flex with the scroll | How far pictures bend, and their colours part, with the speed of the scroll                                         |
| Elastic pull         | How far the pointer drags a picture, a heading or a link's letters along                                            |
| Bounce               | How far things swing back and past when let go: pulled pictures and letters, a tilted card, the flex after a scroll |
| Tilt                 | How far a card leans away under the pointer                                                                         |
| Sway on phones       | How far pictures and texts shift against each other as a phone is tilted                                            |
| Lettering swell      | How much larger text and links are drawn under the pointer                                                          |
| Awards speed         | How fast the line of awards under a case study's heading goes by                                                    |

- A slider changes the page in the frame at once, while it runs: move the pointer and scroll there to feel it. Other pages opened from it take the same strengths.
- The strengths are for the whole site, saved as they are moved to `src/data/effects.json`, and go live with the next publish. ↺ puts one back as designed, **Reset all** every one.
- How it reaches the page: a page says the strengths that are not 100% on its root (`data-tune`; `--tune-marquee` for what CSS alone makes), and the scripts and scenes read them there as they run (`tuned()` in `src/scripts/tuning.ts`). With every effect as designed a page says nothing, and is byte for byte what it was.
- To add a slider, give the effect a name in `src/lib/effects.ts` (its words and its limits) and in the schema, and multiply by `tuned('<name>')` where the effect is worked out.

**Background.** The sidebar of every page has **Background of the whole site** while nothing on the page is selected: a colour field, its code, and ↺ for the original.

- It is the colour of the layout in the frame. Phones have one of their own, as the original did; under **Phone**, "A colour of its own on phones" turned off gives them the desktop's.
- The page takes a colour as it is chosen. It is saved to `src/data/colours.json`, for the whole site, and goes live with the next publish. ⌘Z does not take it back: ↺ does.
- The sidebar says how well the blue text stands out on it. A colour it could not be read on (less than 4.5 to 1, WCAG 2.2 AA), or that the yellow headings would disappear on, is refused with the reason, and the nearest that works is a click away. In practice: light colours.
- How it reaches the page: a page says a background that is not the original on its root (`--paper-desktop`, `--paper-phone`), with the scroll cue's colour on it (`--cue-…`), and `--paper` in `base.css` takes it from there (`src/lib/colours.ts`). The browser's own bars and the site's icon follow. With the original's a page says nothing.

**Publishing** keeps the content as a commit and puts it online, in this order, and stops at the first step that fails:

1. Checks the content: every page valid, the pages numbered without gaps, every file a page shows present.
2. Moves media that no page shows any more to `.editor/trash/`, where a deleted page's file already is (the editor never deletes anything outright).
3. Regenerates the media catalogue, where `ffprobe` is installed.
4. Commits the content, and only the content (`src/content`, `src/data`, `public/media`, the catalogue), as `content: publish <pages>`.
5. Pushes the commit. The repository builds the site and puts it online ([From the repository](#from-the-repository)), and the dialog follows that to its end, step by step: a few minutes. Then the `published` tag moves to the commit.

So the site is always built from what is committed, and git holds every published state: `git diff published` shows what is not yet live, and `git revert` plus another publish takes a release back.

- **What else has changed on this computer stays on it.** Code that is not committed is not published; code that is committed goes out with the next push, the editor's or anyone's.
- **If the repository cannot put the version online**, the dialog says which step failed and where to read why. The version is kept, here and there, and the next **Publish** asks the repository again.
- **If the repository has commits this computer does not have**, the push is refused and the version stays here. Bring the two together by hand (`git pull --rebase`), then publish again.
- Following the repository takes GitHub's CLI, signed in (`gh auth login`). Without it the version is sent all the same, and the dialog says that it could not watch.

This is the setting `"push": true` in `.editor/publish.json` (on this computer only), the dialog's **Publish through the repository**, offered where the repository has a remote. Without it, this computer puts the site online itself, before it commits: with `scripts/deploy-aws.sh`, to the bucket and distribution entered in the dialog, or with the command given as `"deploy"`. The site is then built from the working tree, so publishing refuses to run while files outside the content have uncommitted changes, unless told to go ahead; and it needs the AWS CLI signed in on this computer. With no hosting at all, **Publish** builds the site and commits a version without updating anything online.

**The editor from elsewhere.** The editor answers this computer only. To use it from another place, a tunnel that ends at this computer can hand its requests on to it (Tailscale Funnel, for one), and the editor is started for the address it has there:

```sh
EDITOR_PASSWORD='…' pnpm editor --no-open --public-host NAME.ts.net:8443
tailscale funnel --bg --https=8443 http://127.0.0.1:4400
```

- **It asks for the password first**, of everyone, this computer's own browser included (`editor/server/door.ts`): no page, no script and no request of the editor's is answered without it. The editor writes into this folder and publishes with this computer's own access to the hosting, so the password is all that stands between the open internet and the site. It has to be at least 12 characters; a long random one is best (`openssl rand -base64 18`).
- Who gives it gets a cookie that lasts for this run of the editor. Starting the editor again closes the door on everyone.
- The editor's requests are answered only for that address over https, or this computer's own (`allowed()` in `editor/server/api.ts`).
- The work is still done on this computer: it has to be on, with the editor running. `tailscale funnel --https=8443 off` takes the address away again.

**Comments.** The **Comment** button shows the page as visitors have it, with the list of comments beside it. Browse it as a visitor would; when something should change, press **C** (it works anywhere in the preview). The page stops exactly as it is — its motion, its videos, its scroll, what the pointer was over — and its edges glow: this frame is the one being talked about.

| To                           | Do                                                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Comment on an element        | **Pick** (V): everything in the frame can be picked. Click it and write. **Wider** means what holds it instead.             |
| Put a note anywhere          | **Note** (N), and click.                                                                                                    |
| Draw                         | **Draw** (P) by hand, **Arrow** (A) from something to somewhere, **Box** (B) around a part of the frame.                    |
| Say something about a mark   | Click its number. Drag the number to move a note, an arrow, a box or a drawing.                                             |
| Take a mark away             | Its card's **Remove**, or ⌫. ⌘Z steps back.                                                                                 |
| Reach what the bars cover    | **⇅** moves the bars to the frame's other edge.                                                                             |
| Finish                       | **Save comment** (⌘↵). **Cancel** (Esc) leaves the frame without keeping it.                                                |
| See or change a comment      | Click it in the list: its page opens, scrolled to where it was, with its marks. Change them and **Save changes**.           |
| Add to it later              | Under a comment in the list is its thread: open it and write. A message on a comment that is done opens it again.           |
| Hand the comments to someone | **Copy the open ones**, or ⧉ on one: the comment as text. An agent on this computer reads them itself with `pnpm comments`. |

- A comment is one frame with its marks, and a thread of what was said of it since. It is kept on this computer in `.editor/comments/`: `<number>.json`, the record, and `<number>.md`, its account in words. They are not part of the site or of the repository, and publishing does not know of them. A removed comment goes to `.editor/trash/comments/`; its number is not given again.
- **The account in words** is written for whoever is to act on the comment, a person or an agent (`editor/lib/comment-text.ts`). It says the page, the layout, the window and the scroll; for every mark what it lies on; and for every element its selector, what holds it, its box in window pixels and in the page's canvas units, its words, its styles, the content it is drawn from (`panels[4]` of `src/content/projects/….json`, with what that says now) and where its class names are in the source. Then what else was in the window, where the pointer was, what the scenes were doing, and how to see the frame again.
- **An agent acts on them from the command line**, in this folder:

  ```sh
  pnpm comments                  # every open comment, as text
  pnpm comments 4                # comment 4
  pnpm comments all              # every comment, a line each
  pnpm comments done 4 "…"       # marks it done, with what was done
  pnpm comments say 4 "…"        # a question or an answer; it stays open
  pnpm comments open 4           # opens it again
  ```

  What it says goes into the comment's thread and shows in the editor's list, under the comment, within a few seconds. A message from the person on a comment that is done opens it again, and so do marks changed on it: `pnpm comments` then lists it once more, with the thread first.

- A comment made in one window is opened again in any other: the marks are laid out by the window's width, as the page is, and a picked element is found again by its selector. One that is no longer on the page is drawn with a broken line.

**How it works.** `editor/` is an Astro integration that exists only in `pnpm editor`'s dev server; the built site contains none of it.

- `editor/start.ts` starts Astro's dev server with the integration. `editor/integration.ts` adds the editor's page (`/__edit/…`), its requests (`/__edit/api/…`, answered only to this computer's own editor: a token, the `Host` and the `Origin` are checked), and one line in every page's head.
- That line puts a page opened with `?edit` at rest: `data-still` on the root, which the site's scripts check before they start (`still()` in `src/scripts/lib/preferences.ts`). At rest a page is its HTML and CSS alone, so what the editor measures and moves is the page, not a transform on top of it. Preview is the same address without `?edit`.
- The gallery's cards are placed as a case study's panels are, so the editor shows them to the same code as panels (`sheet()` in `editor/lib/gallery.ts`) and writes what is done to them back to `src/data/home.json`. The opening, the contact page and the side works are forms over `identity.json`, `contact.json` and `works.json`.
- The editor never draws the page. After a save it asks the dev server for the page again and replaces only the parts whose HTML changed (`refresh` in `editor/client/page.ts`). While something is dragged it writes the same custom properties `ShowcasePanel.astro` does, so the two cannot drift for longer than a save.
- Astro reloads every open page when content changes. For the editor's own writes the integration turns that reload into a message to the editor (`edit:changed`), which keeps the selection and the steps back.
- A frame is held for a comment by stopping the page's clock, not by taking a picture of it: in the editor's frame every page's `requestAnimationFrame` and timers go through a few lines the integration puts in its head (`HOLD` in `editor/integration.ts`), and `hold()` in `editor/client/comment-frame.ts` stops them, pauses animations and videos, keeps the scroll, and keeps the look of what the pointer was over (each `:hover` rule gets a twin for an attribute). The marks are on a sheet of the editor's over the frame, never in the page.
- `editor/lib/` holds the pure parts (geometry and snapping, crops, changes to a case study and to the gallery, the steps back, text markup, names, a comment's record, measures and text), each with tests; `editor/server/` the store, the filing of media and publishing, tested in throwaway folders and a throwaway repository.

**Not yet.** The opening's and the contact page's artwork (the logo, the WeChat code), a gallery card's scroll motion and caption position, a film's sequence of frames, and a panel's scroll motion are changed in the JSON (the sliders set how strong an effect is everywhere, not for one card or panel). On a page without a phone canvas a picture's phone crop follows its desktop crop unless it has one of its own. A new page appears in the project index and in the previous/next links at once, unless it is switched off, and in the gallery when it is given a card or a row there.

## WebGL

`<WebGLScene scene="…" />` places a three.js layer over the HTML it enhances. `src/webgl/loader.ts` decides whether to run it and loads three.js only when the scene nears the viewport. The renderer uses WebGPU where available and falls back to WebGL 2. A scene draws only while it shows something the HTML can't, such as a moving string or a card flexing with the scroll. At rest its canvas is hidden and the page is exactly its HTML.

Add `?webgl=off` to any URL to see the HTML version, `?webgl=on` to force scenes on whatever the page and the visitor's preferences say, or `?webgl=2` to run them on the WebGL 2 fallback. three.js is about 210 KB gzipped and loads only on pages with a scene; `pnpm check:bundle` keeps it that way.

### A page that holds still

The site moves for every visitor. It does not ask whether the system wants less motion (`prefers-reduced-motion`): the owner's decision of December 2026, after phones that had Reduce Motion on showed his site with nothing moving and every video waiting to be pressed. Forced colours, more contrast and save-data are followed as before.

A page holds still only where its address asks for it: `?motion=off`, kept for the visit in that tab (`?motion=on` takes it back). Then nothing moves by itself or with the scroll, no scene runs, no video starts by itself, and pages change without a transition.

- The script at the top of `Site.astro`'s head marks the root `data-calm` before the first paint.
- Scripts ask `calm()` (`src/scripts/lib/preferences.ts`). The answer does not change on a page that runs, so nothing listens for a change.
- Styles hang on `:where([data-calm])`, which adds nothing to a rule's weight.
- The tests that need a page at rest ask for the same (`calm` and `holdStill` in `tests/e2e/fixtures.ts`), as do the visual tests.

### The opening spread

With a mouse, three scenes share the spread (`src/components/Intro.astro`), and they open it together:

- **The lettering** (`titles` scene) arrives as hairlines that fatten into letters, one after another. Under the pointer the letters open into outlines and are pulled along with it. As the page scrolls on they wear back down to hairlines while they fade and the cards pass over them, and come back when it returns.
- **The statement** (`text` scene) arrives line by line a moment after the lettering, and then answers the pointer like the rest of the running text. It wears thin as it leaves, as the lettering does.
- **The strings** (`intro-strings` scene) are struck from the top one down as the lettering starts. The pointer plucks the ones it crosses, and they lag behind the page when it starts to scroll and swing on when it stops. With the sound on, a plucked string sounds a note of its own (`src/scripts/sound.ts`).

The signature is the owner's animated logo (`nando-signature.svg`, from his Readymag page), written where it stands (`Signature.astro`, `intro.css`): his strokes, in his order and at his pace, each capital springing up as it is drawn. The build reads them out of his picture (`drawingOf()` in `src/lib/drawing.ts`) and puts them into the page, each as a share of one motion, so that one number says how much is written (`--drawn`, 0 to 1). As his does, it goes round: written, held, taken back, written again. The menu keeps the logo as it was, still. The word "Scroll" that the original set under the statement is the site's own cue now, and the sound has one button, at the top of every page and, on phones, in the menu (see [Links, buttons, the scroll cue and the sound](#links-buttons-the-scroll-cue-and-the-sound)).

**Leaving.** As the page scrolls on into the gallery, the spread leaves in one chain (`src/scripts/lib/intro-motion.ts`, in units of the 1024-unit canvas). The statement goes first, over the first 40 units of scroll, and is gone before a card reaches it. The lettering stays where it stands and the gallery's cards come up over it; it starts to go when the first card is half-way up its last line, and has gone, 290 units later, when that card stands under the menu. Both go on the original's slow-fast-slow curve, and both wear down to hairlines as they fade, drawn by their scenes. The order and the paces are the owner's choice (24 December 2026); on the original the lettering went first, over 50 units, and the statement after it. The signature goes with the lettering it lies on, in the same holder: held, fading, and taken back stroke by stroke as the lettering is worn to hairlines. (The original grew it to forty times its size instead.) Unlike the original, which lifts the texts as they fade, each text stays exactly where it stands in the window until it is gone: its holder is `position: sticky` for that stretch (`intro.css`), so the browser does the holding and it cannot lag behind the scroll. On phones the spread is several screens long and is read while it scrolls, so nothing is held there and it leaves over its whole length. With reduced motion it simply scrolls away. The timings are at the top of each scene's `index.ts`; the size of the pointer's lens on letters this large is set in `webgl.css` (`--webgl-lens`, `--webgl-drag`).

**What comes in.** The menu stands in the top row from the start, unseen, and fades in there with the last of the lettering, which lies where it stands: it is the third in the same line (`MENU` in `intro-motion.ts`, `--shown` in `intro.css`). The keyboard reaches it before that, and then it shows. The gallery lies over the empty foot of the spread, so that its first card stands just below the window as the page opens and comes in with the first of the scroll; every other card is as much earlier, and they stand to one another as at `/home/`. The menu's link to the work leads to where the lettering has gone and the first card stands under the menu (`scroll-margin-top` in `intro.css`). Before any scroll the opening shows the spread alone. On phones, and where motion is reduced, the words scroll away instead of being held: there the gallery starts after them, and the menu waits until they have gone past it.

Where the scenes do not run (a page that holds still, forced colours, save-data, no WebGL), the spread opens as it always did, with its own fade. Where they are expected but late, the lettering waits for them for at most 3 seconds (see "Text can arrive as its page opens" below).

### The gate

The opening page (`/` and `/intro/`) waits behind a gate until its first windows have what they need. Meanwhile it shows only an acid bar that fills along the top edge and, in its own place, the signature, written as far as the bar has got. Then it opens in one motion: the full bar, the signature written with it, drops to the spread's first rule and thins to it, and as the bar lands the strings are struck, the lettering arrives and the rest of the spread comes up. From then on the page scrolls.

- **What it waits for:** the web font, the pictures of the first two windows (the first cards' posters), and, where the scenes run, three.js, the font atlases of the lettering and the statement, and the three scenes of the spread drawing. Films are not waited for: their posters stand in. `src/webgl/loader.ts` says what the scenes need, `src/scripts/gate.ts` the rest; both count it in `pageLoading` (`src/scripts/lib/loading.ts`).
- **The bar** follows what has arrived, by weight (`SHARE`). It crosses the window in no less than half a second however fast everything came, creeps on while it waits, and is full only when everything is there (`advance()` in `src/scripts/lib/gate.ts`, with the timings in `GATE`).
- **When there is a gate:** only for an arrival at the top of the page. A page that is come back to, reached at a `#place`, reloaded while scrolled down, or opened under the wash, is shown as it is. The script in `Site.astro`'s head decides this before the first paint and sets `data-gate` on the root; everything in `gate.css` hangs on that attribute, so a page without a gate is exactly the page it was.
- **On phones it waits for the scenes for four seconds** and no longer (`PATIENCE` in `src/webgl/loader.ts`): on a slow line three.js and the atlases can take ten. The page then opens with its HTML's own entrance, and the spread's scenes stay off for that visit to the page.
- **It cannot shut anyone out.** After 12 seconds the page opens with what it has. Should the script never arrive, the head script opens the page after 8. Without JavaScript there is no gate.
- **Less motion:** the signature waits as it is, written, and the bar fades where it is; nothing travels.
- `?gate=off` turns it off for the tab (`?gate=on` back on). The browser tests run without it, except its own (`tests/e2e/gate.spec.ts`).

On a fast line the gate takes about a second from the first paint to the lettering; on a 9 Mbit/s line about two.

### The cards

The home gallery's featured cards, and the pictures and loops of each case study.

Two effects need no WebGL and run in the page itself:

- **Inner parallax** (featured cards only): each card's poster and video drift inside the frame as it crosses the screen, at four tenths of the scroll's speed (`src/scripts/lib/inner-parallax.ts`; `INNER` holds the speed and how much larger than its frame the media is).
  - The media drifts further than it overhangs its frame. What that leaves bare is a part of the frame that is outside the window: the top of a card that is leaving, the foot of one coming in. (The idea and the measures are from rafaelcordeiro.cc: pictures 1.2 times their frames, moving at 0.36 of the scroll's speed.)
  - A card much shorter than the window is all in view for a while, so its media moves more slowly (`innerSpeed`).
  - The page scrolls without waiting for scripts, so a drift is painted a frame or two late. The faster the page moves, the more of each frame beyond the window stays covered (`lateBy`, `LATE`); at rest half of the overhang is spare (`INNER.spare`). Film a fast scroll with a loud colour behind the pictures before changing any of these: a bare strip shows for a single frame.
  - The cards themselves also travel with the scroll, a column at a time (`travelAt()` in `src/lib/gallery.ts`; see "The gallery's grid").
- **Tilt:** with a mouse, the card leans away in 3D under the pointer and its media shifts against the lean (`src/scripts/lib/tilt.ts`: `TILT_ANGLE`, `TILT_DEPTH`, `TILT_ZOOM`).

The `media-cards` scene (`src/webgl/scenes/media-cards/`) redraws the same pictures in a canvas over each card and adds what a shader can. Its constants are at the top of `material.ts`:

- **Scroll:** the pictures bend with the scroll speed and red and blue part on a fast flick (`BEND`, `SPLIT`).
- **Tilt:** light falls on the side of the card under the pointer (`SHEEN`, `SHADE`).

- **Drag:** the picture is pulled along with the pointer and springs back, with a colour fringe (`DRAG_FRINGE`; `HOLD`, `DRAG_LIMIT` and `DRAG_REACH` in `drag.ts`). The same `Drag` pulls the titles' letters and the links': make it stronger or subtler there, for all of them at once (`HOLD` and `DRAG_LIMIT` for how far, `DAMPING` for how much it swings back).

Tilt and drag together are the default. Two more pointer effects are built, and all four can be tried from the address bar. `?hover=` takes one or several names, separated by commas, and replaces the default:

| Address                    | Effect                                                                     |
| -------------------------- | -------------------------------------------------------------------------- |
| `/home/?hover=tilt`        | 3D tilt with light only                                                    |
| `/home/?hover=drag`        | Drag only                                                                  |
| `/home/?hover=ripple`      | Moving over the picture sends rings across it, like water                  |
| `/home/?hover=strum`       | The picture is cut into strings that the pointer plucks as it crosses them |
| `/home/?hover=tilt,ripple` | Any combination (`tilt,drag` is the default)                               |
| `/home/?hover=none`        | No pointer effect                                                          |

To change the default, edit `DEFAULT_CARD_EFFECTS` in `src/scripts/lib/card-effects.ts`. `?hover=` works on a case study as well.

**In a case study.** `panelCard()` in `src/lib/cards.ts` decides which panels are cards, and `ShowcasePanel.astro` marks them `data-card`:

| Panel                                                       | What it does                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A picture or silent loop that stands on the page (`framed`) | Flexes with the scroll, is dragged by the pointer, and leans under it with light      |
| One that runs off the sides of the page (`bleed`)           | Flexes and is dragged, but does not lean: its sides would come away from the window's |
| A cut-out, a drawing (SVG) or an animation (GIF)            | Leans, without light: it is not a rectangle of picture that a canvas could redraw     |
| A film, a loop with sound, a slideshow or the sequence      | Left to the page: it has controls of its own                                          |

- **No inner parallax here.** It enlarges the media by half to have room to drift, which would crop the work; the case studies keep Readymag's own parallax (`motion` in the project file).
- **Cut-outs are marked by hand:** `"cutout": true` on the picture in `src/data/images.json`. `pnpm media:check` fails if a picture with see-through parts is not marked, or an opaque one is.
- **The canvas has to look like the picture it stands in for**, because the two swap while the picture is on screen. Three things make it so, all in `media-cards/`: the part of the picture that shows is worked out from the whole device pixels the page paints the frame and the picture in (`paintedFit` in `cover.ts`); a still is drawn from its halved copies as Chromium draws a picture it scales down (`SHARPER` in `material.ts`); and the scroll's parallax moves panels in whole device pixels (`motionStyle` in `src/scripts/lib/scroll-motion.ts`), since a canvas a fraction of a pixel off comes out soft.

### The titles

The titles are HTML text and stay so. With a mouse, the `titles` scene (`src/webgl/scenes/titles/`) reads where the browser set each letter and redraws the same lettering from a distance-field atlas of the font (MSDF). It matches the HTML closely enough that swapping one for the other does not show. Drawn that way, a letter can be made lighter or opened into an outline, differently from place to place. The scene runs on three kinds of title:

- **The home hover title** (the giant title of the card under the pointer): the canvas draws it for as long as it is up.
- **Case-study headings:** plain HTML until the pointer comes near.
- **The opening spread's lettering:** drawn while it arrives, while the pointer is near and while the page is scrolled part-way past it (see "The opening spread").

Five effects are built, and `?title=` picks among them like `?hover=` does for the cards:

| Address              | Effect                                                                         |
| -------------------- | ------------------------------------------------------------------------------ |
| `/home/?title=swell` | The title arrives as hairlines that fatten into letters, one after another     |
| `/home/?title=flood` | The title arrives as outlines, and the colour floods in from the pointer       |
| `?title=hollow`      | Around the pointer the letters open into outlines, so the picture behind shows |
| `?title=thin`        | Around the pointer the letters wear down to a lighter weight                   |
| `?title=drag`        | The letters near the pointer are pulled along with it and spring back          |
| `?title=none`        | A plain fade                                                                   |

`swell,hollow,drag` is the default (`DEFAULT_TITLE_EFFECTS` in `effects.ts`). The arrivals apply to the hover title and to the opening spread's lettering. Timings and the lens size are at the top of `index.ts`, the shapes at the top of `material.ts`.

### The running text

The home statement, the archive rows, the case-study copy, and the contact page's words and biography are HTML text and stay so. With a mouse, the `text` scene (`src/webgl/scenes/text/`) keeps a canvas over each block and redraws its letters from the same kind of atlas as the titles, where the browser set them. It does two things with them:

- **Arriving:** text that lies below the window when the page opens waits unpainted. Each line starts when it has scrolled a tenth of the way up the window, and arrives from its left end to its right. Text that is on screen when the scene starts is left alone, unless the page asks otherwise (below).
- **The pointer:** the letters around it change, and go back when it leaves.

A block is HTML again as soon as its letters have arrived and the pointer is away. `?text=` picks the effects: one arrival, and any of the pointer effects.

| Address       | Effect                                                                |
| ------------- | --------------------------------------------------------------------- |
| `?text=focus` | Arrival: the text comes into focus, from a soft blur to sharp letters |
| `?text=rise`  | Arrival: each letter rises into its line from behind the line's edge  |
| `?text=swell` | Arrival: hairlines fatten into letters, as the titles do              |
| `?text=bold`  | Pointer: the letters around it put on weight                          |
| `?text=loupe` | Pointer: the letters under it grow, and their neighbours make room    |
| `?text=tint`  | Pointer: the letters around it take the other colour (acid, or ink)   |
| `?text=none`  | The text is left as HTML sets it                                      |

`focus,bold,loupe` is the default (`DEFAULT_TEXT_EFFECTS` in `effects.ts`); combine others with commas, for example `/home/?text=rise,tint`. The timings are at the top of `arrival.ts`, the loupe's strength in `loupe.ts`, the pointer's reach in `index.ts` and the shapes in `material.ts`.

Three things to know:

- **Words in another font stay HTML.** The emphasis in case-study copy is set in Georgia, a system font with no atlas. Those words fade in with their line and move aside for the loupe, but are not redrawn.
- **Waiting text is still on the page.** Only its paint is withheld (`-webkit-text-fill-color`), so it can be read by assistive technology, selected and found with the browser's search.
- **Text under 18 px stays HTML**, and so does text in a weight without an atlas or with a character its atlas lacks.
- **Text can arrive as its page opens.** The contact page marks its words and biography `data-webgl-arrives`, and the opening spread its lettering and statement. Where the scene can be expected to run (a mouse, a page that moves, no forced colours), `webgl.css` withholds their paint from the first paint, and the scene brings them in as soon as it starts. If the scene is off or fails, the text is painted at once; if nothing has happened after 3 seconds (a slow connection), it is painted anyway, and a scene that starts later leaves it alone. Without scripts it is never withheld (`<noscript>` in `Site.astro`). The attribute may give a number of seconds to wait after the scene starts (`data-webgl-arrives="0.55"`), for text that follows something else.

### The contact page's cards

Two things open on the contact page instead of leading away from it (`src/scripts/contact-cards.ts`, `contact.css`). While either shows, the rest of the page goes out of focus behind it: a CSS blur on the navigation, the biography, the other words and the footer.

- **The WeChat code.** With a mouse it shows in the middle of the window, by itself, while the pointer is on the word, which CSS does alone. Pressing the word (a tap, Enter or Space) keeps it there until the word is pressed again, Escape, or a press anywhere else. The rest of the page is out of focus meanwhile. It is an ordinary `<img>`, so WeChat's own browser can read it from a long press.
- **Instagram.** With a mouse and a window wider than a phone, a plain click on the link opens the profile in a small dialog: Instagram's own embed of it (`/<name>/embed/`), in a sandboxed frame. Nothing is asked of Instagram until the dialog is first opened. With a modifier key, on a phone or without script, the link leads to Instagram as before.

The code's picture is `public/media/site/contact/images/wechat-code.svg`: the archived original (`media-sources/site/contact/images/wechat-code.svg`, which the Readymag site no longer shows) with its coordinates rounded and its violet replaced by the site's ink. After changing it, check that it still scans.

### Selected text

Selected text goes out of focus, as on the original site: the letters lose their colour and become a soft grey ghost of themselves. In plain HTML that is one CSS rule (`::selection` in `src/styles/base.css`: transparent letters with a blurred `text-shadow`), and it is what every piece of text does that no scene draws.

Lettering that the `titles` and `text` scenes can draw is handed to its canvas for as long as some of it is selected, and the shader (`src/webgl/scenes/lettering/ghost.ts`) adds the going:

- **A wave:** a selection spreads through the letters from the pointer, each letter turning a little after the ones nearer to it. So does a double or triple click, and Select All.
- **A lens:** a letter swells as it loses focus and goes a little past its ghost before it settles. Coming back, it tightens and is heavier for a moment.
- **Smoke:** for a few seconds after a change the ghosts drift and breathe, and the pointer stirs them again when it passes through. Then they come to rest, and nothing is drawn until the next change.

The ghost's colour and opacity are `--ghost` and `--ghost-opacity` in `base.css`, for both the CSS rule and the shader. The amounts of blur and movement are at the top of `ghost.ts`, and the timings (the turn, the wave, how long the smoke takes to settle) at the top of `picks.ts`. The blur can be no wider than the atlas's distance field holds, about a tenth of an em: on small text that is less than the CSS rule's 8 px.

Where more contrast is asked for (`prefers-contrast: more`), a selection is marked the plain way, paper on ink, and the scenes leave selected lettering to the page.

### Links, buttons, the scroll cue and the sound

None of these is a scene, but they move as the scenes' lettering and cards do: the same loupe, the same weight and the same pull, with the same numbers.

**The menu on phones** (`SiteNav.astro`, `src/scripts/menu.ts`, `layout.css`) is the owner's design: his name on the left, two lines on the right that cross as they are pressed, and the links in a column over the whole window, opening out of the cross. The sound is a line of that menu there. Without scripts the links stand under the name.

**Links.** The navigation, the footer's Previous and Next, the project index and the words of the corner's sound button are marked `data-jelly`. Under the pointer their letters do what the running text does in its scene: the letters at the pointer grow and put on weight, and their neighbours move aside (`spread` and `magnification` from `src/webgl/scenes/text/loupe.ts`). They are also pulled along with the pointer and swing back and past, like jelly, as the titles and the cards are (`Drag` from `src/webgl/scenes/media-cards/drag.ts`). A press pushes them in. With the keyboard, the lens sits on the link's middle.

- **A rule says it is a link.** While the pointer or the keyboard is on a link, a rule is drawn under its lettering from its start, and runs off its end when they leave. It is in the same jelly: each of its points goes where a letter there would, so it bulges and sways with the letters above it. The script draws it as a path over the window (`.jelly-rules` in `controls.css`).
- `src/scripts/jelly.ts` sets a link's text letter by letter the first time it is needed, and gives every letter exactly the room it had, so the link looks the same before and after. The text itself is kept beside the letters for screen readers. The sums for one letter are in `src/scripts/lib/jelly.ts`.
- Where letters may not move (without a mouse, on a page that holds still, in forced colours) nothing is taken apart and the plain underline stays, as it does on the link to the page that is open.
- To give another link the effect, add `data-jelly`. Its strength is the scenes' own (`MAGNIFY`, `REACH`, `BOLD`, the drag's `FREQUENCY` and `DAMPING`): change it there and both change.

**Buttons.** The dark pills over films, loops and slideshows fill with white from below under the pointer, as the wash fills the window: a dome that swells until it has covered the pill. Pressed, they give, and swing back past their size when let go (`controls.css`). A film's play button swells and takes the acid colour.

**Videos** from the site's own files (`src/scripts/media.ts`, `player.css`) all play by themselves and go round, and all start silent: a browser lets nothing else start without being asked. They load as they scroll into view and pause as they leave it. Vimeo's films keep Vimeo's player.

- **A silent loop** is paused and played by a press on its picture. A small round pill in its corner says which (two bars that close into a triangle), comes with the pointer and stays while the loop is paused; it is the button for the keyboard. The press is answered in the middle of the picture by a disc that swells and goes.
- **A video with sound** (a film from a file, or a clip whose `muted` is `false`: "Silent" unticked in the editor) has a player of the site's own (`PlayerControls.astro`, `src/scripts/player.ts`, fetched only by a page that has one):
  - While it plays silently, the sound's three dots stay in its corner, as at the top of every page. The first time it plays they say what they are for a moment ("Sound: Off").
  - A press on the picture gives it its sound, which comes up over a quarter of a second; the dots stand up as bars and play the sound's figure. From then on the picture pauses and plays. Only one video is heard at a time, and one that leaves the window is silent when it comes back. The page's own sound gives way while a video is heard.
  - The controls come with the pointer and go when it has rested for a moment (`AWAKE`): the sound, pause and play, the time, the full screen. They stay while the video is paused, and for the keyboard.
  - Along the picture's lower edge a line in the acid colour says how far the video has played: a hair while it plays untouched, a rail with what is loaded once the controls are there, thicker under the pointer, with a knob. It is pressed or dragged to go elsewhere.
  - Keys, while the keyboard is in the player: K pauses and plays, M is the sound, F the full screen, the arrows go five seconds back and on, Home and End to the ends.
  - A phone's browser that has no full screen for a page's own elements shows the video in its own.
- **Where data are to be spared, and on a page that holds still,** nothing starts by itself: a loop shows its poster and its pill, a video with sound its poster and the disc of a film's poster, and starts with its sound when pressed.
- **The disc's triangle is drawn**, not a character: a phone draws the character for it as an emoji. On a film that a phone shows turned on its side the triangle still points to the right.
- **A phone that saves power** (an iPhone in Low Power Mode) starts no video until it is touched. The first touch then starts the ones in the window, and the others as they come into it (`allow()` in `src/scripts/media.ts`).
- `pnpm media:check` fails on a clip that is marked as having sound and has none. It cannot tell the other way round: a clip stays silent until it is marked.

**The scroll cue** (`ScrollCue.astro`, `src/scripts/scroll-cue.ts`, `scroll-cue.css`) is the word "Scroll" in the middle of the window's foot, on every page. It is a reminder, not a control: it takes no pointer and is hidden from screen readers.

- It shows 1.6 seconds after a page opens and 3 seconds after the last scroll, for as long as the page has somewhere to scroll to, and goes at the first scroll (`CUE` in `src/scripts/lib/scroll-cue.ts`). It waits while the wash covers the page or a dialog is open.
- Its letters move as a link's do, with nobody's pointer on them: every 2.4 seconds something passes through the word from its first letter to its last, a little downwards, and each letter in turn swells, is pulled along and swings back (`CUE_PASS`).
- It lies in the blurred edge at the foot of the window, where nothing is being read. Through `mix-blend-mode: difference` it is the site's ink on the paper and stands out from any picture under it.
- The footer counts as a page's end, though the wash's runway lies below it: the cue would lie on the footer's links. The contact page has no footer, so there the runway counts as somewhere to scroll to, and the cue says so.
- `?cue=off` turns it off for the visit (`?cue=on` brings it back). The browser tests run without it, since it comes and goes by the clock.

**The sound** (`SoundToggle.astro`, `src/scripts/sound.ts`, `sound.css`) has two buttons, which always agree.

- **It is the only one.** The original's pill at the foot of the opening spread is gone.
- **The three dots at the top right of every page** are the original's too, in its grey and its measures, drawn in CSS so that they can show what the sound is doing. As a page opens they play the original's figure once: twice up into bars and back. Under the pointer they stand up as bars. With the sound on they are darker, as the original's were; they breathe while there is nothing to hear (the pointer rests, the tab is hidden, a film plays with its own sound) and play the figure over and over while it sounds. Their words ("Sound: off") show only under the pointer or the keyboard, and for a moment after a change.
- **What it plays is the original's**, number for number (`src/scripts/lib/sound.ts` has the numbers and the sums, `src/scripts/instrument.ts` the instrument; the original's code is the custom code on its opening page).
  - Two voices a fifth apart, through a filter that is swept, a stage that drives them hard in chaos, a flanger, and a place between the ears.
  - The pointer's place picks a note of a pentatonic scale (across the window) and how open the filter is (down it). Faster than 0.6 pixels a millisecond it plays an arpeggio from that note, a note every 140 ms; faster than 2.8 it is chaos: distortion, a ringing filter, each note up to 20 Hz off its pitch.
  - It comes and goes over five seconds, and goes when the pointer has rested for two, when the tab is hidden or while a film is heard.
  - One thing is this site's own: the original never leaves its page, so its sound goes on through a page change. Here a page that is left says how loud the sound was (`sessionStorage`), and the next page's instrument takes it up from there instead of from silence.
  - The instrument is not part of what a page loads with: it is fetched at a quiet moment, and made within the press that turns the sound on, as some browsers ask.
  - Changing any of it: run the original's code and this one against the same stand-in for Web Audio with the same mouse, and compare what they ask of it. They ask the same, instruction for instruction.
- **The choice holds for the visit.** It is kept in `sessionStorage`, and a page opened with the sound on shows that from its first paint (the script in `Site.astro`'s head) and goes on sounding. A browser starts no sound on a page before the visitor has done something there. Chrome counts a click or a scroll-through from the page before; elsewhere, and after a reload, the sound comes back at the first press or key.

**The cursor** (`src/scripts/cursor.ts`, `cursor.css`) is the original's, number for number (`src/scripts/lib/cursor.ts`; the original's code is the script in its page's head). Not on a page that holds still, nor in forced colours. It is loaded once the page has started.

- **The ring** is a line 1.5 pixels wide about a radius of 20, with a dot of 5 in it, drawn as an SVG. The faster the pointer goes the larger it is (up to 34) and the more it is drawn out along its way (up to a third), and it comes back to its size when the pointer rests. Over a link it is a third larger: that is this site's own.
- **The trail** is 3 pixels wide, a little thinner in a fast stroke, and fades over two seconds. It is a line of dabs at most four pixels apart, and beside each stretch of it lies its grain: the same stretch again, a third as wide and fainter, up to five pixels off the line.
- Both are worked out once a frame, as the original does: on a screen that draws faster the ring answers a little less, there as here.
- Where the pointer leaves the window, or the heart takes the line over, the trail ends, and a new one starts where the pointer comes back. (The original joins the two with a straight line.)
- **A finger draws the same trail**, while the page scrolls under it as ever. It has no ring: the page shows one only for the heart it has been given to wear, a little above the finger, where it can be seen.

### The sway

What a phone has instead of a pointer that hovers is how it is held. Tilted, its pictures and texts shift against each other by a few pixels, as things do that lie at different depths, and a card's picture moves in its frame (`src/scripts/sway.ts`: `LAYERS` says what moves and how far; the sums are in `src/scripts/lib/sway.ts`).

- However the phone is held is level: only a change of that moves anything, and a phone held another way for a few seconds is level again.
- **iPhones ask first.** Safari gives a page these readings only when the visitor allows it, and asks them on a press. The first press that leads nowhere (not on a link, a button or a video) is that press; the answer holds for the visit. Without it everything else works as ever.
- The **Sway on phones** slider of the editor's **Effects** says how far. On a page that holds still there is none.

### The heart

The cursor's trail is a pen, and the site has a secret for whoever draws a heart with it. Nothing on the pages says so.

**Recognising it** (`src/scripts/lib/heart-gesture.ts`, no model and no library):

- The pen never lifts, so a heart is first a loop: the path coming back to a point it passed, after going far enough round. What was drawn on the way there, or is drawn afterwards, does not count, and neither does a pause.
- The loop is read at 128 points and laid over five hearts: the schoolbook one, and the one a hand draws (two round lobes and straight sides down to a point), deeper, shallower, and with either lobe the larger. It is tried from every starting point and both ways round.
- A hand does not draw the schoolbook's heart. It leans it, slants it (the point pulled to one side) and makes it wider or narrower, so each heart is fitted to the loop with those three left free, within limits (`HEART.leans`, `slants`, `stretches`: 40°, 0.55 of the height, 1.6 times). The fit is least squares: roughly for all five hearts, then mended three times, from the points that lie nearest each other, for the two that fit best.
- The loop then has to lie near the fitted heart all the way round (`HEART.off`: hearts drawn by hand lie 0.04 to 0.07 from one, a circle 0.1).
- It also has to have what makes a heart one, and be 90 pixels across at least:
  - a cleft: the outline's deepest dent, measured from its hull, has to be deep enough and near the top (`HEART.cleft`, `deepest`). A drop, a triangle and one loop of an ∞ fail here. The further the loop lies from a heart, the deeper the cleft has to be (`HEART.sure`, `deeper`): a triangle with a dip in its top lies as near a heart as a sloppy heart does, but a sloppy heart has a deep cleft.
  - a point underneath: the lowest sixth has to be narrow (`HEART.point`), measured with the slant and stretch taken out.
- The pen is read at every movement of the mouse, on every page, so reading it has to cost next to nothing. The path is read only where the pen has moved on. A loop without a cleft, which is most loops a pen makes, is not fitted at all. The fitting runs on plain rows of numbers. A point of a heart being drawn costs about half a millisecond.
- A heart counts when its loop closes no further: the pen moves away from where it began, or rests.

**The answer** (`src/scripts/heart.ts`; the clock is `BEAT` in `src/scripts/lib/heart-beat.ts`) is one motion of about two and a half seconds:

1. **Caught.** The line stops fading, is drawn full, and is taken part of the way to the heart it is most like (`TIGHT`): still the visitor's handwriting.
2. **Two beats.** It swells and gives twice, on a quick spring with a little swing, and flushes with each beat. Each beat sends an echo of the line out across the window.
3. **The words.** On the second beat the page says "I LUV U 2!", as the original site did, in the opening lettering's face, in two lines that fill the window: as large as its width lets the longer line be, or its height the two of them (`font-size` in `cursor.css`). Each letter arrives as a hairline and fills. While the words stand they are in the jelly, as a link's letters are (`src/scripts/jelly.ts`).
   - Over the page the words would be lost among its own text, so the same beat floods the window with the page's ink, from the heart and in its shape (`FLOOD`, `flood()`): acid on ink is the strongest pair the site has. The heart is filled outright while the ink is up.
   - The flood grows by the same share each moment, so it is seen as a heart before it is too large to be seen whole. As the words leave it goes back the same way, into the heart on the cursor.
   - It is drawn on the heart's own canvas, under the words and over everything else, the navigation and the sound included: nothing of the page is restyled.
   - While the window is all ink and nothing moves on it, the canvas is not drawn again. Each standing letter is a layer of its own, and the weight the jelly gives it is set in whole pixels (`Jelly.grain`): at this size a letter painted anew at every frame is what costs.
4. **Kept, for a while.** The heart goes to the pointer and takes the place of the cursor's dot, where it beats now and then. It is the heart that was drawn, not a stock one. After twenty seconds (`WORN` in `src/scripts/lib/heart-beat.ts`) it beats once more and goes back into the dot. The time runs on from page to page: what is kept in `sessionStorage` is the outline and when its time is up.

A finger draws it as a mouse does. Like the cursor itself, none of this happens on a page that holds still or in forced colours. What watches the pen and answers is loaded once the mouse, or a finger, has moved, so no page is heavier for it as it opens.

**Tuning it.** `?heart=debug` shows, at the foot of the window, how the last loop was judged: what it measured against each limit, and its outline over the heart it was laid on. It also collects drawings to tune the limits by: draw, then press H if that was meant as a heart or N if it was not (Z takes the last one back), and S saves them all as `heart-drawings.json`. The file is a list of `{ heart, path }`, the path as x, y and milliseconds.

The limits were set on drawings by hand, kept in `src/scripts/lib/heart-drawings.json`: 35 hearts, and 20 that were not meant as one (circles, petals, triangles with a dip in their top, scribbles). The unit tests replay them all, and the hearts mirrored for the other hand, beside shapes that must not pass. All but one of the hearts are recognised, and none of the others is taken for one. Before changing a limit or a heart, add drawings to that file, then see which pass.

### The wash between pages

The gallery and the case studies read as one run: scrolling on past a page's footer leads into the next page. The original site covered each page change with a yellow panel that slid up over the window and on off the top. The `wash` scene (`src/webgl/scenes/wash/`) keeps that idea, makes it something to scroll, and paints it as ink soaking into paper, as in a film's title sequence:

1. **A runway.** With a mouse, each of those pages gets one more window of height below its footer.
2. **Coming up.** As the visitor scrolls into the runway, ink in the acid of the headings (`--splash`; the original's panel was a warmer yellow) soaks up the window with the scroll, a little faster than the page moves, and hides the window as the runway ends. It can be scrolled back down. Its front billows and curls as it creeps through the paper, runs ahead in places, leaves islands and gaps that close, and is drawn towards the pointer. Water runs ahead of it as a pale margin, then thin ink, then the pigment, which dries darkest in a line along its edge and in veins behind it. It seeps a little even when the scroll is still.
3. **The heading.** The sheet brings the next page's heading with it, in ink: the same font, size and line breaks, half-way down the window. It is built up on the way: it comes up the window just behind the ink's edge, and its letters come one after another, from hairlines, liquid at first and then at rest as type, until all of it stands in its place as the ink closes over the window. It goes by how far the ink has got, so scrolling back takes it apart again (see "The heading as a liquid" below). A wash that spreads from a click builds it up where it stands. Before it the wash writes two words of its own, in the owner's handwriting, so that the whole reads as a sentence: "this is", and then the title. He wrote them for Wonderful Mixes and then gave them to every page. They stand on the top of the title's first letter and are written stroke by stroke, as he writes them: begun as the ink comes to them, done as the window is covered. Where they cross the letter, each is cut out of the other and the wash shows through, so both stay readable though they are the same blue.
4. **The page change.** Nine tenths of the way down the runway the wash takes over: it goes on by itself until the ink has settled into one even sheet, and the next page opens underneath, an ordinary navigation. That page paints the same cover and heading with plain CSS before anything else, and its own `wash` scene takes them over.
5. **Moving on.** The ink carries straight on, up and off the window, water trailing, and takes the heading with it: the heading starts for its own place as the edge reaches its foot, and comes to rest there behind the edge. The edge passes through it on the way. Above the edge the heading is still the sheet's, in ink; below it, it is the page's own, in acid, and the two move as one. So there is one heading from start to end, in plain type, which the wash carries home; and as the wash goes, it washes the blue off and uncovers the yellow. Nothing else happens to the title's letters there: the liquid is for the blue coming in. The words before it, which no page has, are taken back on the way, the way they were written, and are gone as the blue title comes to lie on the yellow one.

The whole change takes about two seconds from a click, of which the window is one plain colour, with the heading on it, for about half a second. Most of that is the browser opening the page and the scene starting on it.

**Links go under it too.** A link that carries the heading of the page it leads to (`data-wash`: the gallery's cards, archive rows and project index, and every footer's Next link) is followed under the same wash. Clicked, the ink lands as a drop where the click was and spreads from there until it covers the window; followed from the keyboard, it spreads from the link's middle. The page stays scrolled where it is, so Back returns there. A click with a modifier key, or on a link that opens elsewhere, is left to the browser. If the wash is already part-way up when a link is clicked, it carries on up by itself.

`?wash=` picks the look, and is passed on to the next page:

| Address         | Look                                                                     |
| --------------- | ------------------------------------------------------------------------ |
| `?wash=ink`     | Ink soaking up through paper from below the window                       |
| `?wash=blot`    | The same ink, spreading from a point below the window, under the pointer |
| `?wash=tide`    | A flat sheet of colour with a rolling, lit edge and drops thrown ahead   |
| `?wash=ribbons` | Flat, round-ended bands that each climb at their own pace                |
| `?wash=bloom`   | A flat dome that swells from below the window, under the pointer         |
| `?wash=none`    | No wash: a scroll gesture at the end of a page opens the next one        |

`ink` is the default (`DEFAULT_WASH_LOOK` in `looks.ts`).

**The heading as a liquid.** `?letters=` picks what the blue letters do, and is passed on too:

| Address           | The letters                                                                             |
| ----------------- | --------------------------------------------------------------------------------------- |
| `?letters=stir`   | Ink stirred into ink, as in marbled paper: swirls and threads that come unstirred       |
| `?letters=well`   | They well up: beads that swell, run together fat and round, and draw tight into letters |
| `?letters=ripple` | They lie under the surface, which rolls as the ink's front goes by                      |
| `?letters=plain`  | A hairline at the front that thickens into the letter                                   |

`ripple` is the default (`DEFAULT_LETTER_LOOK` in `looks.ts`). Drawn letter by letter, a letter could not leave its own box or run into the next, so the heading is first drawn into pictures off the page, once each time it is read (`pool.ts`): the distance to the letters' outline, and the letters blurred, a little and a lot. A blurred shape cut off at a level behaves as a liquid does: its corners round off and its gaps fill. `liquid.ts` makes the letters from those. For `stir` it follows each point back along a handful of currents to where its ink came from, so the letters are drawn out without any of them being lost.

How far a letter has come depends on how much of the heading the edge has written (`writtenBy` in `journey.ts`) and on its turn, from the first line to the last and from left to right (`builtAt` in `liquid.ts`: `READS` is how the turns are shared between down and across, `BUILDS` how long one takes), never on the clock. The whole rides up with the edge (`ridesBelow` in `journey.ts`). From the page change on they are plain type, to the pixel: the next page paints its heading with CSS, and as the wash leaves, the page's own heading shows where its edge has passed. The work is done only where letters are and have not set, for the sake of slow graphics cards.

Where to change things:

- **The ink:** the constants at the top of `ink.ts`. `SCALE` makes its shapes larger or smaller, `REACH` is how far the front strays from a level line, and the rest are its tones: the water's and thin ink's opacity, the dark line and the veins, how deep in the colour has settled (`SETTLED`).
- **The flat looks' shading:** the top of `material.ts`.
- **Distances, timings and the edge's springs:** the top of `journey.ts` and `index.ts`.

The ink's shapes come from noise that stays put in the window (`noise.ts`): added to each point's depth behind a level edge, it lets the ink arrive early in some places and late in others, so the front creeps through a fixed pattern as the edge moves on. Deep inside, the ink is one even colour, which is what the next page opens with; that is why the edge starts and ends further outside the window than the flat looks' does (`INK_AHEAD`, `INK_BEHIND`).

Three things to know:

- **A covered page does not scroll.** While the wash hides any of a page, the wheel, a finger and the keys that scroll are stopped, and anything else that moves the page (a touch scroll that was already running, for one) is put back (`hold.ts`). A hand that keeps scrolling through the page change therefore finds the next page at its top, with its heading under the one the wash carries; the page scrolls again once the wash has left it altogether.
- **Back works as usual.** Before it opens the next page, the scene scrolls the covered page back to the start of its runway, so that is where the browser returns to.
- **On phones it is the same wash.** It runs on touch screens too, there always on the WebGL 2 backend as every scene is, which every phone in use draws alike (`readEnvironment` in `src/webgl/capabilities.ts`). A tapped link is followed under it, and scrolling on past a footer brings it up with the finger. The heading it carries is the page's, set as phones set it: a link says how much room that needs in `data-wash-rows` (`headingRows()` in `src/lib/phone-heading.ts`), beside the heading itself. This has been tried in a phone-sized browser with touch, not on a phone.
- **Without the scene, pages change as before.** On a page that holds still, with save-data or without WebGL there is no runway, and with a mouse a scroll gesture at the end of a page opens the next one (`src/scripts/navigation.ts`). A page that opens covered where its scene cannot run slides the cover away with CSS (`src/scripts/wash.ts`); the two headings go up together there too (`wash-title-home` in `wash.css`).
- **The heading is set once.** `.case-header h1` and the copy the wash carries (`.wash-title`, in `Site.astro`) share one CSS rule in `case-study.css`, and both get their lines from `headingLines()` (`src/lib/portfolio.ts`).
- **"This is"** is a drawing of the owner's: his animated `this-is.svg` (`HAND` in `src/lib/wash-lead.ts` names the file and the frame it has beside a heading). `pnpm hand:atlas` bakes it into what the wash draws from (for the shader the distances to its edge and when his pen gets to each place, and a mask for the stylesheet); run it after changing the drawing, and commit what it writes. Where the words lie is in `wash.css` (`--hand-*`), in the title's ems: they go where the title goes and never move it. On phones they are half as large again beside the larger title (`--hand-grown`). The wash that carries no heading carries no words either. How far they are written goes by the edge, as the heading's way does (`writtenBy` and `takenBack` in `journey.ts`): a wash that stood still would show them half written. Where the scene does not run, they fade as the cover is wiped away (`wash-lead-gone`).
- **The edge moves the heading.** While the wash comes up and the page changes, the heading it carries stands in the middle of the window (`--wash-title-drop`, worked out by `titleDrop` in `journey.ts`). As the wash leaves, where the heading is depends only on where the edge is (`carryWay` and `carriedBy`, same file), not on the time: if the edge slows, so does the heading. The scene writes the number on the wash's copy and on the page's `.case-header`, in whole device pixels, and `wash.css` moves both headings by it, so the canvas's letters and the page's coincide while they move. A test checks that the copy starts in the middle, only goes up, has the page's own heading with it in every frame, and ends exactly in the heading's place.
- **Its timings** are a handful of numbers. How long the wash takes to leave is `LEAVE` (`journey.ts`) times `INK_SLOWER` (`index.ts`), and `sweep` is its pace: quickest early, with the part below the window got through at once. How fast it covers the window by itself after a click is `SPILL_RATE`. `GO_FROM` is the share of the runway from which it takes over. `CARRY` and `INK_CARRY` say how close the edge comes before the heading starts, and how far past before it rests.
- **The run is a round.** The last case study leads on to the contact page, and the contact page, which has no footer, back to the opening page: it names where its end leads with a hidden `a[data-wash-onward]`, as a footer does with `<PageFooter wash>`. Neither page has a heading, so the wash that leads to them carries none.
- **The navigation goes under the wash too.** Its two links carry `data-wash`, and so does the name, which leads to the opening page (not on that page itself, where it only loads it again). The one beside "Contact" is the owner's to name, to point and to switch off (`work` in `identity.json`, in the editor under **Opening**). It leads to where the selected work begins on the home page, below the opening spread (`/#work`), unless it is given a page: a case study, whose heading the wash then carries, or the side works, once there is one. On the home page itself the selected work is a place on the same page: the wash covers the window, the page is brought there underneath, and the wash leaves as it leaves a page that has just opened (`arriveHere` in `index.ts`).

### The font atlases

They live in `src/assets/fonts/msdf/`: one picture and one JSON file for each font weight that is drawn this way.

| Weight | Used by                              | Characters                            |
| ------ | ------------------------------------ | ------------------------------------- |
| 312    | Case-study headings                  | Capitals, digits and punctuation      |
| 400    | The home statement, the archive rows | The same, with lower case and accents |
| 450    | Case-study copy                      | The same, with lower case and accents |
| 700    | The home hover title                 | Capitals, digits and punctuation      |

Lettering with a character its atlas lacks keeps its HTML. To add a weight or characters, edit the lists at the top of `scripts/font-atlas.ts`, run `pnpm font:atlas` (it needs [msdf-atlas-gen](https://github.com/Chlumsky/msdf-atlas-gen): `brew install msdf-atlas-gen`) and add the weight to `src/webgl/scenes/lettering/files.ts`.

The pictures are the heaviest thing the opening lettering waits for (144 to 285 KB each, beside three.js's 213 KB). The loader asks for them as a scene starts to load, not once three.js has arrived, and they come one at a time in the order the page needs them: the headline of a page that opens with one, then its copy, then lettering that only shows under the pointer. On a 9 Mbit/s line the opening headline arrives after about 0.9 s instead of 1.6 s.

The code both scenes share is in `src/webgl/scenes/lettering/`. It reads the page as Chrome paints it: text sits on whole device-pixel rows, and Apple systems paint letters a little heavier than their outlines (`weight.ts`). Canvas and HTML text were compared in Chrome on macOS only; on other systems the hand-over between the two may show slightly.

## Media library

The [media catalog](MEDIA.md) links to every project folder, full film and image archive. It also lists the destination for each incoming original. The [originals request](FILMS-TO-REQUEST.md) collects the Vimeo links and runtimes in a short note for Nando. Both files are generated: edit `scripts/media.ts`, not the Markdown.

| Asset                                                          | Location                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Case artwork, slides and responsive images                     | `public/media/projects/<slug>/images/`                                  |
| Film and clip poster images                                    | `public/media/projects/<slug>/posters/`                                 |
| Full films, motion clips, gallery previews and scrub sequences | `public/media/projects/<slug>/videos/{films,clips,previews,sequences}/` |
| Intro, shared identity and Contact artwork                     | `public/media/site/<section>/`                                          |
| Published source images and the BMW’s 300 JPEG frames          | `media-sources/`                                                        |

Video, raster images and Lottie files are stored in Git LFS (see `.gitattributes`). Commit them normally; Git LFS takes over from there.

The [source index](media-sources/index.json) maps the published images to their local source and web renditions. Byte-identical assets can serve several cards or panels. Image dimensions and smaller web renditions are listed in `src/data/images.json`. A new image can also be referenced directly by its `src`.

When an original arrives, save a browser-ready MP4 at its [reserved path](MEDIA.md#filing-the-originals), then run `pnpm media:catalog` and `pnpm build`. Astro automatically switches that case study to native playback. If the original arrives as an editing master, retain the master separately and export an H.264 MP4 with AAC audio for the website.

For new films, set the film panel’s `src` to its local or reserved path. Its `vimeo` field retains the original film ID, `duration` records the published runtime in seconds, and `sourceUrl` records the source of a downloaded copy. The media audit reports a missing file when a previous download has a recorded source.

`pnpm media:check` checks file references, archived sources, video headers and catalog consistency.

The opening spread is available at `/` and `/intro/`. Scrolling continues into the gallery, which also opens directly at `/home/`. The original case-study slugs are preserved, including `/peguinandwhale/`. All 28 numbered routes follow the updated Readymag order. The final four open Extraordinary Fractions, Wonderful Mixes, Contact and, where Readymag had its Playground, the gallery.

## Visual regression

Layout and CSS changes can be checked pixel by pixel. Before the change, build and record a baseline; after it, build and compare:

```sh
pnpm build && pnpm test:visual:update   # on the version you trust
pnpm build && pnpm test:visual          # after your change
```

Screenshots cover every page at desktop and phone widths, on pages that hold still and with videos blocked, so they are deterministic. They are stored in `.visual/`, which is not committed. When a page differs, `test-results/` holds the expected, actual and diff images.
