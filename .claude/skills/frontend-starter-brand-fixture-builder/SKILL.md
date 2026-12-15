---
name: 'frontend-starter-brand-fixture-builder'
description: "Build a gitignored local fixture set (fixtures/local/brand-name/) for Amplience Frontend Starter from a brand's live homepage and featured product pages, with brand CSS in the custom-css item."
---

# Brand fixture set from a live site

Turns a brand's homepage (plus the products it features) into a **local, gitignored** fixture set in the Amplience Frontend Starter repo. The result serves offline in mock mode, seeds to a hub with `hub:import:content --set acme`, and shows up in the Environment Manager.

A brand-shaped set gives a realistic starting point for work that stays in a controlled environment: testing the starter against real-world content, preparing a demo, setting up a sandbox, or planning a migration of an existing site's content into Amplience. The content and imagery still belong to the brand, so the set stays local and private; anything beyond testing and demos (a public site, say) uses content the brand has supplied or approved.

**`acme` is a placeholder.** Everywhere below — directory names, `SET`, delivery keys, `[data-brand='acme']`, the CSS filename and env values — replace `acme` with the slug of the brand the user is asking for (lowercase, hyphenated, e.g. `northwind-home`), and `Acme` with its display name. Never leave `acme` in the generated set.

If any set already exists under `packages/content/fixtures/local/*/_source/` (`gen.py`, `<brand>.css`, `products.json`), read one first and copy its structure — it's the worked example. Those folders are gitignored, so they only exist on the machine that built them. Never copy another prospect's name, copy or imagery into the new set.

## 0. Preconditions (check, don't assume)

- **Find the repo.** It's the user's local clone of `amplience/amplience-frontend-starter`: the folder whose root `package.json` has `"name": "amplience-frontend-starter"`. Look through the session's connected folders (`ls $HOME/mnt/*/package.json` in device_bash) and pick that one. If none matches, ask the user to connect their clone (device_request_folder_access) — don't guess paths. Below, `<repo>` means that folder.
- Work on the user's machine. Never stage or commit anything.
- **Don't touch the repo's untracked/gitignored config files without asking.** `apps/web/.env`, other `.env` files, `amplience.config.json` and the like hold the user's own settings and credentials, and git can't restore them. Never create `.env.local` (it silently outranks the Environment Manager). If a value needs changing, show the user the exact line(s) and ask before editing; otherwise give them the values to set. The only gitignored path this skill writes to is the new set's directory.
- Local-set support must exist: `packages/hub-management/scripts/lib/fixture-sets.mjs` exports `LOCAL_SETS_DIR`/`setDirFor`, `.gitignore` lists `packages/content/fixtures/local/`, and `apps/web/lib/local-fixture-set.ts` exists. If any is missing, stop and tell the user — that plumbing is a tracked change, not part of this skill.
- The set name (= directory = delivery-key prefix) must be lowercase-hyphenated and must NOT match a checked-in set (`frontend-starter`, `anyafinn`, `bare-bones`, …) or an existing local one.
- Re-read the schemas you use from `packages/hub-management/content-type-schemas/schemas/` (`content_*.json`, `partials_*.json`) — field names and limits drift.

## 1. Ask up front (one AskUserQuestion, skip what was already stated)

- Set name / brand slug.
- Locales to author (default: the site's own language only; translations are a later step).
- Products: the ones featured as product cards on the homepage (default), a cap (default 12), or none.

## 2. Scrape the homepage — built-in browser only

Retail sites usually block the cloud container's egress; use `mcp__remote-devices__Claude_Browser__*` (load them all with one ToolSearch). Don't accept consent banners — hide them with JS if they cover the page, or choose the privacy-preserving option.

1. `preview_start` the homepage.
2. Content is lazy: scroll the whole page in steps (`for (y…) scrollTo; await 250ms`), then for each top-level section `scrollIntoView()` + wait ~1s before reading it. Find the section container (e.g. `main > .cms-content > *`) and extract per section: headings, paragraph text, every link (text→href), every `img`/`picture source` (`currentSrc`/`srcset`, `alt`), computed background colour, height, and whether it is a product list (repeated cards with prices).
   - **Carousels: read the real slides, in their real order.** Infinite-loop carousels clone slides before and after the real ones, so DOM order starts mid-list (and reading every node duplicates items). Drop the clones and sort by the library's slide index from 0: Slick `.slick-slide:not(.slick-cloned)` by `data-slick-index`; Swiper loop `.swiper-slide-duplicate` (≤ v8) or, from v9, real slides re-ordered in the DOM, so sort by `data-swiper-slide-index`; Owl `.owl-item.cloned`; Splide `.splide__slide--clone`; Glide `.glide__slide--clone`; Flickity `wrapAround`, Embla and Keen loop modes move real slides around, so use their index or the order in the page source. The same applies to product rows built on a carousel.
   - Look at each banner image before writing its alt text: the slide showing when you read the page is often not slide 0.
3. Header: logo, nav links, icon buttons (search/account/favourites/bag), background colours. Footer: column headings + links, background, and whether its logo is a light version. The logo is just another image — step 6 applies to it.
4. Brand tokens via `getComputedStyle`: body + heading `font-family`/size/weight/letter-spacing, text colour, button backgrounds/colours/radius for each CTA variant (primary/secondary/accent), header/strip background colours.
   **Layout, largest screen first.** Emulate a very wide viewport (2560px) with `resize_window`, then 1280px and 390px, and measure the section containers (rect, `max-width`, `padding`, `box-sizing`), the gap between cards, the space between sections and the corner radius. Many sites step `max-width` through breakpoints (Bootstrap's 540/720/960/1140, then fluid, then a cap): only the widest cap matters, because the starter's container is 100% below `--site-max-width`. With `box-sizing: border-box` the cap includes the gutter (e.g. 1610px = 1596px of content + two 7px gutters), which matches the starter's `Container`, so the cap is used as it is. Reset the viewport with preset `desktop` afterwards.
5. Image dimensions: on Amplience DM hosts (`cdn.media.amplience.net/i/<acct>/…` or a custom domain like `assets.acme.com/i/<acct>/…`) `fetch(url + '.json')` returns `{width,height}` and is usually CORS-open from the brand's origin — batch them with `Promise.all`. Use the bare asset URL (strip `?w=…&qlt=…`, and unwrap template URLs like `…/b?$tpl$&n=<asset>` to `…/<asset>`). Elsewhere, use `naturalWidth/Height` of a loaded `Image()`. Never invent dimensions.
6. **Images that can't be hotlinked.** Every image (logo included) is referenced by its live URL. If any image is an inline/embedded `<svg>`, a data URI, a canvas, or otherwise can't be hotlinked (signed or expiring URLs, hotlink protection), collect them and ask the user once how to handle them — e.g. they find an equivalent image elsewhere online and give you its URL, they upload and publish one to their own Amplience DAM and give you that URL, or that section is dropped. Don't extract, redraw or recreate the image yourself.
7. Prefer the desktop `<source media="(min-width…)">` image for wide banners and the square/mobile one for tiles. Drop sections whose images live on a third-party ad/banner CDN, and say so.

## 3. Map sections to content types

Decide each section with this table. **Ask the user (one AskUserQuestion listing only the uncertain sections, with your recommended mapping first) when a section matches no row, matches two rows equally, or its content would be lost by the mapping.** Don't ask about confident ones.

| Live section looks like                                                                   | Content type                                                            | Notes                                                                                                              |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Full-width promo/campaign banner with headline + CTA over an image                        | `content/hero`                                                          | overlay; very wide images → `heightBehaviour: flexible` + `minHeight`/`maxHeight`; `textColor`, `overlayIntensity` |
| Heading + a row of pill/button links (departments, categories, "for the family")          | `content/markdown-block`                                                | `content: "## Heading"`, `ctas: [...]` secondary solid; centre via brand CSS                                       |
| 2–4 large image tiles side by side, each with headline + CTA                              | `content/grid` of `content/media-card`                                  | `layout: overlay`, `headingVariant: h2`, `columnsTablet/Desktop` = tile count                                      |
| Horizontally scrolling row of products with prices                                        | `content/product-carousel` + `content/product` items                    | `skus: [...]`; products from step 4. If products are out of scope, a `content/carousel` of media-cards             |
| Horizontally scrolling row of non-product image cards (looks, inspiration, brands, deals) | `content/carousel` of `content/media-card`                              | text-variant CTA; `backgroundColor: light` if the strip is tinted                                                  |
| Grid of image cards (not scrolling)                                                       | `content/grid` of `content/media-card`                                  |                                                                                                                    |
| Image + text side by side                                                                 | `content/columns` of `content/media` + `content/markdown-block`         |                                                                                                                    |
| Thin text strip / USP / newsletter / payment message                                      | `content/markdown-block`                                                | `backgroundColor: light`/`dark`; CTA colour `tertiary` for an accent button                                        |
| Standalone image                                                                          | `content/media`                                                         |                                                                                                                    |
| Video banner                                                                              | ask — `rich-media` supports video but verify the asset rendition exists |                                                                                                                    |

Always: header (2 rows: logo row with header-groups of icon-buttons + menu-toggle, nav row with a `hierarchy-menu`), footer (`footer-row` dark with `menu` per column using `display: megaMenu`, plus a row with the logo), `pages/home.json` → `slots/home-main.json` → the blocks, and `site-components/custom-css.json`.

Copy the live header's arrangement, not a stock one. Header rows take header-groups, logos, icon-buttons, menus, hierarchy-menus, locale selectors and menu toggles; announcement bars sit between rows. Patterns that work:

- A message in the middle of the logo row: an announcement bar (no `href`, since its link stretches over the row) that the brand CSS positions over the row on desktop (`position: absolute`, transparent background, `pointer-events: none`) and leaves as a strip on phones. Use a markdown line break (`\` + newline) where the live text breaks.
- A "Shop by department" button: one hierarchy-menu item with an `icon` and no link, with the departments as its children.
- A search field: the search icon-button styled as a white box with a `::after` placeholder.
- Utility links (store finder, help): a `content/menu` of menu-items with icons.

Hard limits learned the hard way:

- `media-card.title` is **required** (title-less outfit/brand tiles get a short title like "Look 1" or the brand name).
- Carousel/product-carousel `slidesMobile/Tablet/Desktop` are **1–6**.
- Localized text uses core `localized-value` (`{values:[{locale,value}],_meta:{schema:…localized-value}}`) for both localized-string and localized-value fields — never plain strings.
- Hierarchy children: `_meta.hierarchy {parentId, root:false, position}` where sibling _i_ has position `'g'*i + 'O' + '~'*(127-i)`; the root item has `hierarchy {root:true}` and a delivery key; also write `_hierarchy/manifests.json`.
- Product schema has one price per currency — no compare-at/was price. Use the current price; mention dropped was-prices.
- Prices per currency: use the site's own price whenever it exposes one — a currency switcher or parameter (Shopify `?currency=EUR`), a market subdomain or path, the platform's product JSON. Convert only when the site exposes no price in that currency, and then say so in the hand-off, naming the rate and where it came from.
- Delivery keys: `acme/homepage`, `acme/site/header`, `acme/site/footer`, `acme/site/hierarchy-menu-main`, `acme/site/custom-css`, `acme/products/<slug>`.
- Set `robots: {noindex: true, nofollow: true}` on the page — it's a prospect's content.
- **Links are objects, not strings** (`partials/link`): CTA `href`, media-card `links.href`, media `href`, announcement-bar `href`, and `link` on logo / icon-button / menu-item / hierarchy-menu-item. Pick the type per link: a page or blog article in this set → `page`; a scraped product (`/products/<slug>`) → `product` with its SKU; a category id from the breadcrumbs → `category`; anything else (external URLs, pages not in the set, `/cart`, `/search`) → `url`. For an empty or `#` link, leave the field out — a menu item without a link is a parent-only label. A link to a category or product that isn't in this set (or a dead live link) becomes an empty link, `{'type': 'url'}`, so the card or menu item still appears; a CTA must have an `href`, so it gets the empty link too.
- A media card's `links.href` makes the whole card the link and hides its CTA: when the live card has a visible button, set only `links.cta`.
- A card whose live panel has its own colour: give it `color: 'primary'` and `customCss: '--color-primary: #hex;'`, which leaves the palette alone for every other block.

## 4. Scrape the products

In the browser **on the brand's origin**, for each product URL: `const h = await (await fetch(url)).text(); const doc = new DOMParser().parseFromString(h, 'text/html')` — no navigation needed, and server-rendered accordion text is in the HTML.

- JSON-LD (`script[type="application/ld+json"]`, walk `@graph`): `Product` → name, color, sku, `offers.price`/`priceCurrency`, `image[]`, brand. ⚠️ The graph often holds **every colour variant** — pick the node whose `sku` matches the URL's id, not the last one.
- `BreadcrumbList` → category paths. Use the URL paths stripped of the leading `/` as category ids (`women`, `women/jackets`, …): category ids may contain `/`, so `/women` etc. become working listing pages.
- Description: slice the document text between the description heading ("Description", "Details", or its equivalent in the site's language) and the article-number line; split into prose/bullets and `Key: Value` lines. That parser is **site-specific** — adapt it, and check its output for run-on text (a note glued to a value, e.g. "size 36Pockets are…") before writing.
- Gallery images: fetch `.json` dims for every image (and apply step 2.6 to any that can't be hotlinked).
- Save the raw scrape as `_source/products.json` so the generator can be re-run without re-scraping.

Product item (`pages/products/<slug>.json`, slug from the URL's name segment, must be unique): `sku`, `name` (localized), `brand` (the specific line, e.g. "Acme Studio"), `prices: [{amount, currencyCode}]`, `shortDescription` (one short sentence — it also shows on cards), `status: active`, `images` (ManualImage, all gallery shots), `attributes` (colour first, then Key: Value rows, then a "details" row with the bullets), `categories`, `tags`, `title`, `description`.

## 5. Generate

Write `_source/gen.py` (+ `acme.css`, `products.json`) inside the set directory and run `python3 _source/gen.py <set dir>`. Author every id as `tmp-<relative path>`; then run `node packages/content/scripts/stamp-fixture-ids.mjs` from `<repo>`, which derives real ids and rewrites every reference (including the hierarchy manifest). It's idempotent — run it twice to confirm `0 re-minted`. ⚠️ device_bash rejects very large commands (`spawn E2BIG`): write long files in several heredocs and `cat` them together, or write in the cloud container and `device_commit_files` back.

Core helpers:

```python
import json, os, sys
ROOT = sys.argv[1]; SET = 'acme'; LOCALE = 'en-GB'
S = 'https://quadratic.amplience.com/v2/'
LINK = 'http://bigcontent.io/cms/schema/v1/core#/definitions/content-link'
LV = 'http://bigcontent.io/cms/schema/v1/core#/definitions/localized-value'
REF = 'http://bigcontent.io/cms/schema/v1/core#/definitions/content-reference'
IMG = 'https://<image host>/i/<account>/'
items, items_schema = {}, {}
def L(t): return {'values': [{'locale': LOCALE, 'value': t}], '_meta': {'schema': LV}}
def tid(rel): return 'tmp-' + rel
def link(rel): return {'id': tid(rel), 'contentType': S + items_schema[rel], '_meta': {'schema': LINK}}
def add(rel, schema, label, body, key=None, extra_meta=None):
    items_schema[rel] = schema
    meta = {'name': label, 'schema': S + schema, 'deliveryId': tid(rel)}
    if key: meta['deliveryKeys'] = {'values': [{'value': f'{SET}/{key}'}]}
    if extra_meta: meta.update(extra_meta)
    items[rel] = {'id': tid(rel), 'label': label, 'body': {'_meta': meta, **body}}
    return rel
def img(name, w, h, alt=''): return {'mediaType': 'ManualImage', 'image': {'src': IMG + name, 'alt': alt, 'width': w, 'height': h}}
# Link values (partials/link) — every href/link field takes one of these, never a bare string.
def url(u): return {'type': 'url', 'url': u}
def page(rel, schema='content/page'): return {'type': 'page', 'page': {'_meta': {'schema': REF}, 'contentType': S + schema, 'id': tid(rel)}}
def product(sku): return {'type': 'product', 'product': sku}
def category(cid): return {'type': 'category', 'category': cid}
def cta(label, href, variant='solid', color='secondary'): return {'label': L(label), 'href': href, 'variant': variant, 'color': color}  # href: a link value
def card(rel, label, title, media, href, desc=None, cta_label=None, layout='above', color='white', cta_color='secondary', cta_variant='solid', heading='h3'):
    b = {'media': media, 'links': {'href': href}, 'layout': layout, 'headingVariant': heading, 'elevation': 'flat', 'color': color, 'title': L(title)}
    if desc: b['description'] = L(desc)
    if cta_label: b['links']['cta'] = cta(cta_label, href, cta_variant, cta_color)
    return add(rel, 'content/media-card', label, b)
def section(t, d=None): return {'title': L(t), **({'description': L(d)} if d else {})}
def carousel_opts(m, t, d, gap=16): return {'slidesMobile': m, 'slidesTablet': t, 'slidesDesktop': min(d, 6), 'gap': gap, 'showArrows': True, 'showDots': False, 'dragToScroll': True, 'maxWidth': 'wide', 'gutter': True}
# … header, footer, blocks (append to `blocks` in page order), products …
# slot + page + custom-css, then write every item as pretty JSON, _hierarchy/manifests.json and set.json:
# {name, label, description, defaultBrand: SET, defaultLocale, authoredLocales, generatedDocs: false}
```

The logo item is `content/logo` with `image` as a ManualImage (full URL in `src`, real width/height) and `link` set to `page(<home page rel>)`; reuse the same item in the footer's logo row. `page()` only needs the target's rel, so it can point at an item that's added later; the stamper rewrites the `tmp-` id like any other reference.

If regenerating over an existing set and a file is no longer produced, `mv -n` it into `<set dir>/_stale/` (not an item directory, so it's ignored) unless delete permission has been granted. To find them, run the generator into an empty temp directory and `comm -23` the two file lists.

The connected folder can't delete files until the user allows it. Never leave a `.ts`/`.tsx`/`.js`/`.mjs` file anywhere in the repo, gitignored folders included: ESLint's type-aware project service lints every one it finds, and a file outside every tsconfig fails `pnpm lint` ("was not found by the project service"). Helper scripts and `.py` or `.json` scratch can go in the set's `_source/`. The device VM's own disk can be full: pass helper scripts to `python3 -` on stdin rather than writing them to `$HOME`.

## 6. Brand CSS (the custom-css item body)

Scope everything under `[data-brand='acme'] { … }` — the same contract as `packages/theme/src/tokens.css`, but delivered from the CMS. Override tokens first, then hooks:

- Tokens: `--font-heading`, `--font-body` (system/macOS fonts first, web-safe fallbacks; next/font isn't available from CMS CSS), `--color-black`, `--color-gray-100` (= `light` background), `--color-gray-800` (= `dark` background), `--color-primary/-contrast`, `--color-secondary/-contrast` (pill buttons), `--color-tertiary/-contrast` (accent CTA), `--radius`, `--button-border-radius`, `--button-*`, `--site-max-width(-wide)`, `--logo-height`, `--product-card-media-ratio` and `--product-detail-image-ratio` (e.g. `2 / 3` for fashion packshots).
- Stable class hooks: `.Typography` (`h1&`, `h2&`), `.Button`, `.HeaderRow:first-child`, `.HeaderRow + .HeaderRow`, `.MarkdownBlock [class*='ctas']` (centre pill rows), `.HeroBlock .title|.description|.preTitle`, `.MediaCard h2|h3|p`, `.ProductCard h3` and `[class*='description']`, `.SectionHeader`, `.FooterRow a`, `.FooterRow .Logo img { filter: brightness(0) invert(1) }` for a dark logo on a dark footer.
- Section spacing: each block defines its own spacing token on its root, so setting it on `[data-brand]` does nothing. Set it on the block class: `.CarouselBlock { --carousel-block-padding-y }`, `.ProductCarouselBlock { --product-carousel-block-padding-y }`, `.GridBlock { --grid-block-padding-y }`, `.MediaBlock { --media-block-padding-y }`, and `padding-block` on `.MarkdownBlock` plus its `[class*='container']`. Other component tokens (`--media-card-*`, `--card-*`, `--announcement-bar-*`) work the same way.
- A block's `customCss` loses to these rules: its scope class is one class, and `[data-brand] .CarouselBlock` is two. To override a token the brand CSS sets on a block, nest it: `&.CarouselBlock { --carousel-block-padding-y: 0; }`. Tokens the brand CSS only sets on `[data-brand]` (e.g. `--radius`) work as plain declarations.
- Hover states: measure the live ones (hover with the browser's `computer` hover, then read `getComputedStyle`) instead of guessing — e.g. image zoom scale and duration, label or button colours, carousel arrows shown only while the carousel is hovered. Hang every card hover effect off the card's own wrapping link or button, never `.Card:hover`: `.MediaCard :is(.Link, .Button):hover img { transform: scale(1.05); }`, and the same for `.ProductCard` or a tile's `h3`. The image (or label) must be inside the hovered element, so a card with no wrapping link (one whose only link is its CTA) and the slideshow's media blocks stay still. The `--interactive-hover-*` / `--card-hover-*` tokens move the whole card, not the image inside its frame, so don't rely on them for an image zoom yet. Where the live card swaps to a second image on hover, just zoom the one image.
- Carousel arrows are IconButtons: style them as `.Carousel .IconButton` with `--carousel-arrow-background`/`-color`/`-shadow`/`-inset`, keeping `translateY(-50%)` in any `transform`.
- Prices are formatted by `Intl.NumberFormat` (e.g. de-DE EUR → "85,00 €"), so symbol vs ISO code and decimals can't be changed from CSS (tracked in Jira QL-165).

## 7. Verify

1. All bodies validate against their schemas: temporarily copy `packages/hub-management/src/fixtures.test.ts` to a scratch test that swaps `allFixtures` for `loadLocalFixtureSet('acme', '<repo>/packages/content/fixtures/local').fixtures` (from `apps/web/lib/local-fixture-set.ts`), run it with vitest, then delete it. Fix every failure. Run that scratch test in the cloud clone (see Where to run) rather than in the user's repo. If it has to be created on the user's machine, ask for delete permission (`device_request_delete_permission`) first and delete it straight after the run; if permission is declined, rename it to `.ts.txt` and tell the user.
2. `git status` shows nothing for the set (it's gitignored).
3. `next dev` with the env below: `/`, two product pages, and one or two category paths return 200 with no `SchemaUnknown`/render-error markers, `data-brand="acme"`, the custom CSS present and prices rendered. **Restart `next dev` after every regeneration** — the local set is read once at boot. If the env differs from the user's `apps/web/.env`, verify in a scratch copy or ask before changing their file (step 0).
4. Screenshot with Playwright for layout. Expect images missing in the cloud (brand image hosts are usually blocked there); say so rather than claiming the images were seen. To judge layout anyway, `page.route` the image hosts to grey SVG placeholders at each image's real width and height (read from the fixture's `src`/`width`/`height`; a `/_next/image` URL carries the original in its `url` parameter, so match on the file name). Check the widest viewport, 1280px and 390px, and that `document.documentElement.scrollWidth` equals the viewport width (no sideways overflow on phones).

Where to run: if `pnpm install` can't run on the user's machine (e.g. the device VM is short of disk), clone the repo into the cloud container (`git clone --depth 20 --branch <current branch> https://github.com/amplience/amplience-frontend-starter.git`), copy the set in, `npx -y pnpm@9.15.4 install --frozen-lockfile --ignore-scripts --config.engine-strict=false`, and verify there with a scratch env. The stamper is deterministic, so ids match the device copy.

## 8. Hand-off

Tell the user: the set's path, item count, the section → type mapping in one line each (flag anything dropped and why), and the values to set in `apps/web/.env` or via the Environment Manager (don't edit their `.env` unless they say so):

```
FIXTURE_SET=acme
NEXT_PUBLIC_BRAND=acme
AMPLIENCE_CUSTOM_CSS=TRUE
AMPLIENCE_LOCALES=<locale(s)>          # ⚠️ not switched per set — a stale list hides every price
SITE_TITLE=Acme
PRODUCT_CURRENCIES=<locale>:<CUR>      # appended to any existing pairs
PRODUCT_CURRENCY_DEFAULT=<CUR>
```

A price only renders when the request locale's mapped currency is among the product's prices — `PRODUCT_CURRENCY_DEFAULT` only covers unmapped locales. For a hub seed: `pnpm hub:import:content --set acme` (the hub needs the locale and a Site Components repo for the CSS).
