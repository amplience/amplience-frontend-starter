[← Back](..)

# Content types

Amplience Frontend Starter ships a content model of 29 content types — eight renderable blocks (plus an opt-in [demo variant](#multi-pim-product-carousel-demo) of the product carousel), plus the smaller repeatable types that make up pages, navigation and site chrome. Every item carries its schema URI in `_meta.schema` and the recursive renderer dispatches on it, so this page is also the map from a content type to the component that draws it.

The model is registered in a hub by `pnpm hub:import` — see [Working with a hub](working-with-a-hub.md). Where things live:

|                                                  |                                                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Schemas                                          | [`packages/hub-management/content-type-schemas/schemas`](../packages/hub-management/content-type-schemas/schemas) |
| Type registrations (label, icon, visualisations) | [`packages/hub-management/content-types`](../packages/hub-management/content-types)                               |
| Icons                                            | [`packages/hub-management/icons`](../packages/hub-management/icons)                                               |
| Components + registry entries                    | [`packages/components/src`](../packages/components/src)                                                           |

Storybook links point at a hosted Storybook. If you are offline you can run storybook locally with `pnpm sb` (see [Storybook](storybook.md)) before visiting the equivalent links.

Every schema URI is prefixed `https://quadratic.amplience.com/v2/` — the tables below show the part after it.

## Contents

- [At a glance](#at-a-glance)
- [Blocks](#blocks) — the types a slot can hold
- [Pages](#pages) — routable content, including [products](#product)
- [Composition](#composition)
- [Header and footer](#header-and-footer)
- [Navigation](#navigation)
- [Site configuration](#site-configuration)
- [Shared partials](#shared-partials)

## At a glance

|                                                                                              | Type                                                           | Group        | Component                      | Storybook                                                                                                                       |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_markdown-block?w=24)             | [Accordion Block](#accordion-block)                            | Block        | `AccordionBlock`               | [Organisms/AccordionBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-accordionblock--docs)             |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_hero?w=24)                       | [Hero Block](#hero-block)                                      | Block        | `HeroBlock`                    | [Organisms/HeroBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-heroblock--docs)                       |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_markdown-block?w=24)             | [Rich Text Block](#rich-text-block)                            | Block        | `MarkdownBlock`                | [Organisms/MarkdownBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-markdownblock--docs)               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_media?w=24)                      | [Media Block](#media-block)                                    | Block        | `MediaBlock`                   | [Organisms/MediaBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-mediablock--docs)                     |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_media-card?w=24)                 | [Card](#card)                                                  | Block        | `MediaCard`                    | [Molecules/MediaCard](https://quadratic-lite-components.vercel.app/?path=/docs/molecules-mediacard--docs)                       |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_carousel?w=24)                   | [Carousel Block](#carousel-block)                              | Block        | `CarouselBlock`                | [Organisms/CarouselBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-carouselblock--docs)               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_columns?w=24)                    | [Columns Block](#columns-block)                                | Block        | `ColumnsBlock`                 | [Organisms/ColumnsBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-columnsblock--docs)                 |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_grid?w=24)                       | [Grid Block](#grid-block)                                      | Block        | `GridBlock`                    | [Organisms/GridBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-gridblock--docs)                       |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_product-carousel?w=24)           | [Product Carousel Block](#product-carousel-block)              | Block        | `ProductCarouselBlock`         | [Organisms/ProductCarouselBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-productcarouselblock--docs) |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_multi-pim-product-carousel?w=24) | [Multi-PIM Product Carousel](#multi-pim-product-carousel-demo) | Block (demo) | `ProductCarouselBlock`         | [Organisms/ProductCarouselBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-productcarouselblock--docs) |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_page?w=24)                       | [Page](#page)                                                  | Page         | `ContentPage`                  | [Templates/ContentPage](https://quadratic-lite-components.vercel.app/?path=/docs/templates-contentpage--docs)                   |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_blog-article?w=24)               | [Blog Article](#blog-article)                                  | Page         | `BlogArticlePage`              | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_product?w=24)                    | [Product](#product)                                            | Page         | `ProductDetailPage`            | [Templates/ProductDetailPage](https://quadratic-lite-components.vercel.app/?path=/docs/templates-productdetailpage--docs)       |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/slots_slot?w=24)                         | [Slot](#slot)                                                  | Composition  | `Slot`                         | [Organisms/Slot](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-slot--docs)                                 |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_locale-content?w=24)             | [Locale-based Content](#locale-based-content)                  | Composition  | _n/a — resolved pre-render_    | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_audience-content?w=24)           | [Audience-based Content](#audience-based-content)              | Composition  | _n/a — resolved pre-render_    | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_header?w=24)                     | [Header](#header)                                              | Chrome       | `HeaderBlock`                  | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_announcement-bar?w=24)           | [Announcement Bar](#announcement-bar)                          | Chrome       | `AnnouncementBar`              | [Organisms/AnnouncementBar](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-announcementbar--docs)           |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_header-row?w=24)                 | [Header Row](#header-row)                                      | Chrome       | `HeaderRow`                    | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_header-group?w=24)               | [Header Group](#header-group)                                  | Chrome       | `HeaderGroup`                  | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_footer?w=24)                     | [Footer](#footer)                                              | Chrome       | `FooterBlock`                  | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_footer-row?w=24)                 | [Footer Row](#footer-row)                                      | Chrome       | `FooterRow`                    | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_menu?w=24)                       | [Menu](#menu)                                                  | Navigation   | `Menu`                         | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_menu-item?w=24)                  | [Menu Item](#menu-item)                                        | Navigation   | `MenuItem`                     | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_hierarchy-menu?w=24)             | [Hierarchy Menu](#hierarchy-menu)                              | Navigation   | `Menu`                         | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_hierarchy-menu-item?w=24)        | [Hierarchy Menu Item](#hierarchy-menu-item)                    | Navigation   | `MenuItem`                     | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_logo?w=24)                       | [Logo](#logo)                                                  | Navigation   | `Logo`                         | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_icon-button?w=24)                | [Icon Button](#icon-button)                                    | Navigation   | `IconButton`                   | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_menu-toggle-button?w=24)         | [Menu Toggle Button](#menu-toggle-button)                      | Navigation   | `MenuToggleButton`             | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/content_locale-selector?w=24)            | [Locale Selector](#locale-selector)                            | Navigation   | `LocaleSelector`               | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/sitestructure_custom-css?w=24)           | [Custom CSS](#custom-css)                                      | Site config  | _n/a — injected by `apps/web`_ | —                                                                                                                               |
| ![](https://cdn.media.amplience.net/i/quadraticdemo/sitestructure_audiences?w=24)            | [Audiences](#audiences)                                        | Site config  | _n/a — read by the visualiser_ | —                                                                                                                               |

Each type's schema URI and repository are in its own section below. The icons are the published assets DC shows in the content library, served from Content Hub (`https://cdn.media.amplience.net/i/quadraticdemo/{type}`) with a `?w=` size parameter. The sources live in [`icons/svg`](../packages/hub-management/icons/svg) and [`icons/png`](../packages/hub-management/icons/png), and each type registration points at the CDN URL.

## Blocks

Blocks are the renderable sections of a page. They are members of the [Content Block](#content-block) union, which is what [pages](#page), [blog articles](#blog-article), [products](#product), [slots](#slot), [columns](#columns-block) and [grids](#grid-block) accept — so any block goes anywhere a block is allowed, and nesting is the editor's choice rather than a per-container list.

Five fields recur across blocks, and mean the same thing everywhere: `backgroundColor` ([palette](#colour)), `maxWidth`, `gutter` and `verticalPadding` ([container](#container)), and `sectionHeader` ([section header](#section-header)).

Every block also carries an optional `customCss` field — **Custom CSS (advanced)**, the last field on its Options (or Layout) tab. It is omitted from the tables below because it behaves identically across blocks: CSS scoped to that block and whatever is nested inside it. See [Per-block custom CSS](theming.md#per-block-custom-css) and [Block CSS](#block-css).

### Accordion Block

A reusable set of expandable sections for FAQs, product details or other content. Items are initially closed and can be opened independently; native disclosure controls support keyboard use without client JavaScript. Item content is Markdown, not nested content blocks.

- **Schema** [`content/accordion-block`](../packages/hub-management/content-type-schemas/schemas/content_accordion-block.json) · **Repository** `content`
- **Component** [`AccordionBlock`](../packages/components/src/organisms/AccordionBlock/AccordionBlock.tsx)
- **Example** [Anya Finn home accordion](../packages/content/fixtures/anyafinn/components/home-accordion.json)

| Field             | Label                 | Type                              | Req | Notes                             |
| ----------------- | --------------------- | --------------------------------- | --- | --------------------------------- |
| `sectionHeader`   | Section header        | [Section Header](#section-header) |     | Optional heading above the items  |
| `items`           | Accordion items       | array                             | ✅  | Ordered list; at least one item   |
| `items[].title`   | Heading               | localized string                  | ✅  | Label shown when closed or open   |
| `items[].content` | Content               | localized Markdown                | ✅  | Shown when the item is open       |
| `backgroundColor` | Background colour     | [Palette](#colour)                |     |                                   |
| `maxWidth`        | Max width             | [Max width](#container)           |     |                                   |
| `gutter`          | Gutter                | boolean                           |     |                                   |
| `verticalPadding` | Vertical padding (px) | number                            |     | Ignored inside a layout container |

The component inherits brand typography, colours and spacing; its `AccordionBlock` class is a stable theming hook. Per-block custom CSS is available when more specific styling is needed.

### Hero Block

![Hero Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_hero?w=48)

A leading banner — title, optional subtitle, image or background video, and CTAs, with overlay and positioning controls.

- **Schema** [`content/hero`](../packages/hub-management/content-type-schemas/schemas/content_hero.json) · **Repository** `content`
- **Components** [`HeroBlock`](../packages/components/src/organisms/HeroBlock) (organism) → `Container`, `Typography`, `Button`, `ContentMedia`, `ArtDirectedMedia`
- **Storybook** [Organisms/HeroBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-heroblock--docs)
- **Authoring** four editor tabs — Foreground, Overlay, Background, Layout

| Field                     | Label                                      | Type                                         | Req | Notes                                                                                                                                              |
| ------------------------- | ------------------------------------------ | -------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preTitle`                | Pre-title                                  | [Localized string](#localisation)            |     |                                                                                                                                                    |
| `title`                   | Title                                      | [Localized string](#localisation)            | ✅  | Drives the `<h1>` and the section's accessible name                                                                                                |
| `subtitle`                | Subtitle                                   | [Localized string](#localisation)            |     |                                                                                                                                                    |
| `description`             | Description                                | [Localized string](#localisation)            |     |                                                                                                                                                    |
| `media`                   | Media                                      | [Rich media](#rich-media)                    |     | A video here always plays as an ambient background                                                                                                 |
| `mobileOverride`          | Mobile override                            | boolean                                      |     | Show a different image at ≤768px. Images only — ignored when `media` is a video. Default `false`                                                   |
| `mobileMedia`             | Mobile media                               | [Media](#media)                              |     | Required when `mobileOverride` is on. May use a different aspect ratio — each breakpoint reserves its own box, so only the matched image downloads |
| `ctas`                    | CTAs                                       | [Call To Action](#call-to-action)[]          |     |                                                                                                                                                    |
| `textColor`               | Text colour                                | [Palette](#colour)                           |     |                                                                                                                                                    |
| `contentPositionMobile`   | Content position (mobile)                  | `overlay` \| `above` \| `beneath`            |     | Where content sits relative to the image at ≤768px                                                                                                 |
| `contentPositionDesktop`  | Content position (desktop)                 | `overlay` \| `above` \| `beneath`            |     | Default `overlay`                                                                                                                                  |
| `heightBehaviour`         | Height behaviour                           | `flexible` \| `fitToContent` \| `fitToImage` |     | How height is determined when content overlays the image                                                                                           |
| `verticalPosition`        | Vertical position                          | `top` \| `center` \| `bottom`                |     | Default `top`                                                                                                                                      |
| `horizontalPosition`      | Horizontal position                        | `left` \| `center` \| `right`                |     | Extent and alignment of the content panel                                                                                                          |
| `textAlign`               | Text alignment                             | `left` \| `center` \| `right`                |     |                                                                                                                                                    |
| `overlayStyle`            | Overlay style                              | `gradient` \| `hard` \| `solid`              |     | Scrim drawn over the image. Default `gradient`                                                                                                     |
| `overlayColor`            | Overlay colour                             | [Palette](#colour)                           |     | Default `black`                                                                                                                                    |
| `overlayIntensity`        | Overlay intensity                          | number (0–100)                               |     | Scrim opacity, as a percentage                                                                                                                     |
| `backgroundColor`         | Background colour                          | [Palette](#colour)                           |     |                                                                                                                                                    |
| `contentWidth`            | Foreground content width (px)              | number                                       |     |                                                                                                                                                    |
| `contentPadding`          | Foreground content top+bottom padding (px) | number                                       |     |                                                                                                                                                    |
| `maxWidth`                | Max width                                  | [Max width](#container)                      |     | Constrains the content slot. Default `default`                                                                                                     |
| `minHeight` / `maxHeight` | Min / max height (px)                      | number                                       |     |                                                                                                                                                    |

### Rich Text Block

![Rich Text Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_markdown-block?w=48)

A markdown content section with optional CTAs.

- **Schema** [`content/markdown-block`](../packages/hub-management/content-type-schemas/schemas/content_markdown-block.json) · **Repository** `content`
- **Components** [`MarkdownBlock`](../packages/components/src/organisms/MarkdownBlock) (organism) → `Markdown`, `Container`, `Button`
- **Storybook** [Organisms/MarkdownBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-markdownblock--docs)

| Field             | Label                 | Type                                | Req | Notes                                          |
| ----------------- | --------------------- | ----------------------------------- | --- | ---------------------------------------------- |
| `content`         | Content               | Localized value                     | ✅  | Markdown source, standard CommonMark           |
| `ctas`            | CTAs                  | [Call To Action](#call-to-action)[] |     |                                                |
| `backgroundColor` | Background colour     | [Palette](#colour)                  |     |                                                |
| `maxWidth`        | Max width             | [Max width](#container)             |     |                                                |
| `gutter`          | Gutter                | boolean                             |     | Inset content from the viewport edge           |
| `verticalPadding` | Vertical padding (px) | number                              |     | Space above and below. Empty keeps the default |

### Media Block

![Media Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_media?w=48)

A standalone media section with optional caption and link. Takes an image or a video — from the DAM or from a URL (YouTube, Vimeo, `.mp4`) — and a video can be a player or an ambient loop.

- **Schema** [`content/media`](../packages/hub-management/content-type-schemas/schemas/content_media.json) · **Repository** `content`
- **Components** [`MediaBlock`](../packages/components/src/organisms/MediaBlock) (organism) → `ContentMedia` (`DynamicImage` / `ManualImage` / `DynamicVideo` / `ExternalVideo`), `Container`, `Typography`, `Link`
- **Storybook** [Organisms/MediaBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-mediablock--docs)

| Field             | Label             | Type                              | Req | Notes                                                                                                    |
| ----------------- | ----------------- | --------------------------------- | --- | -------------------------------------------------------------------------------------------------------- |
| `media`           | Media             | [Rich media](#rich-media)         | ✅  |                                                                                                          |
| `caption`         | Caption           | [Localized string](#localisation) |     |                                                                                                          |
| `href`            | Link              | [Link](#link)                     |     | Wraps the media in a link. External URLs open in a new tab. A linked video is ambient and plays on hover |
| `fullBleed`       | Full bleed        | boolean                           |     | Edge-to-edge, ignoring container padding and max-width                                                   |
| `backgroundColor` | Background colour | [Palette](#colour)                |     |                                                                                                          |
| `maxWidth`        | Max width         | [Max width](#container)           |     | Ignored when full bleed is on                                                                            |

### Card

![Card icon](https://cdn.media.amplience.net/i/quadraticdemo/content_media-card?w=48)

A card with an optional cover image, title, body copy, and a CTA. The workhorse of grids and carousels.

- **Schema** [`content/media-card`](../packages/hub-management/content-type-schemas/schemas/content_media-card.json) · **Repository** `content`
- **Components** [`MediaCard`](../packages/components/src/molecules/MediaCard) (molecule) → `Card`, `ContentMedia`, `Typography`, `Button`, `Link`
- **Storybook** [Molecules/MediaCard](https://quadratic-lite-components.vercel.app/?path=/docs/molecules-mediacard--docs)

| Field            | Label         | Type                                          | Req | Notes                                                        |
| ---------------- | ------------- | --------------------------------------------- | --- | ------------------------------------------------------------ |
| `title`          | Title         | [Localized string](#localisation)             | ✅  |                                                              |
| `description`    | Description   | [Localized string](#localisation)             |     |                                                              |
| `media`          | Media         | [Rich media](#rich-media)                     |     | A video in a linked or `overlay` card plays as ambient       |
| `layout`         | Layout        | `above` \| `beside` \| `dynamic` \| `overlay` |     | Image and body arrangement                                   |
| `imageSize`      | Image size    | `cover` \| `icon`                             |     | `icon`: small uncropped image above the title; always stacks |
| `alignment`      | Alignment     | `left` \| `center` \| `right`                 |     | Aligns icon, text and CTA                                    |
| `headingVariant` | Heading level | `h2`–`h6`                                     |     | Heading element for the card title                           |
| `elevation`      | Card Type     | `flat` \| `raised` \| `bordered`              |     |                                                              |
| `color`          | Card colour   | [Palette](#colour)                            |     |                                                              |
| `links.href`     | Card Link     | [Link](#link)                                 |     | Makes the whole card one link. When set, the CTA is ignored  |

### Carousel Block

![Carousel Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_carousel?w=48)

A horizontally scrolling track of content items — cards, media, rich text or heroes, in any combination.

- **Schema** [`content/carousel`](../packages/hub-management/content-type-schemas/schemas/content_carousel.json) · **Repository** `content`
- **Components** [`CarouselBlock`](../packages/components/src/organisms/CarouselBlock) (organism) → `Carousel`, `SectionHeader`, `Container`
- **Storybook** [Organisms/CarouselBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-carouselblock--docs)

| Field                                       | Label                    | Type                              | Req | Notes                                                         |
| ------------------------------------------- | ------------------------ | --------------------------------- | --- | ------------------------------------------------------------- |
| `sectionHeader`                             | Section header           | [Section Header](#section-header) |     |                                                               |
| `items`                                     | Carousel Items           | [Carousel Item](#carousel-item)[] |     | One content item per slide, in scroll order. Mix types freely |
| `slidesMobile`                              | Slides visible (mobile)  | number                            |     | Below 769px. `1.2` leaves a sliver of the next slide showing  |
| `slidesTablet`                              | Slides visible (tablet)  | number                            |     | From 769px                                                    |
| `slidesDesktop`                             | Slides visible (desktop) | number                            |     | From 992px                                                    |
| `gap`                                       | Gap (px)                 | number                            |     |                                                               |
| `scrollStep`                                | Arrow step               | `slide` \| `page`                 |     |                                                               |
| `showArrows` / `showDots` / `showScrollbar` | Scroll affordances       | boolean                           |     |                                                               |
| `dragToScroll`                              | Drag to scroll           | boolean                           |     |                                                               |
| `backgroundColor`                           | Background colour        | [Palette](#colour)                |     |                                                               |
| `maxWidth`                                  | Max width                | [Max width](#container)           |     |                                                               |
| `gutter`                                    | Gutter                   | boolean                           |     | Off gives an edge-to-edge track                               |
| `verticalPadding`                           | Vertical padding (px)    | number                            |     | Space above and below. Empty keeps the default                |

Slides come from [Carousel Item](#carousel-item), not the wider [Content Block](#content-block) union — a carousel cannot be a slide of itself, because two nested horizontal scroll containers contend for the same drag and touch pan (ADR-0020).

### Columns Block

![Columns Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_columns?w=48)

A fixed, non-wrapping set of equal-width columns — each item occupies one column.

- **Schema** [`content/columns`](../packages/hub-management/content-type-schemas/schemas/content_columns.json) · **Repository** `content`
- **Components** [`ColumnsBlock`](../packages/components/src/organisms/ColumnsBlock) (organism) → `SectionHeader`, `Container`
- **Storybook** [Organisms/ColumnsBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-columnsblock--docs)

| Field             | Label                 | Type                              | Req | Notes                                          |
| ----------------- | --------------------- | --------------------------------- | --- | ---------------------------------------------- |
| `sectionHeader`   | Section header        | [Section Header](#section-header) |     |                                                |
| `items`           | Column Content        | [Content Block](#content-block)[] |     | One content item per column                    |
| `gap`             | Gap (px)              | number                            |     | Falls back to `var(--gap)` when empty          |
| `alignItems`      | Vertical alignment    | `top` \| `center` \| `bottom`     |     | Alignment of column children within the row    |
| `backgroundColor` | Background colour     | [Palette](#colour)                |     |                                                |
| `maxWidth`        | Max width             | [Max width](#container)           |     |                                                |
| `gutter`          | Gutter                | boolean                           |     |                                                |
| `verticalPadding` | Vertical padding (px) | number                            |     | Space above and below. Empty keeps the default |

### Grid Block

![Grid Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_grid?w=48)

A wrapping grid of content items — fixed columns per breakpoint, or auto-fit by minimum item width.

- **Schema** [`content/grid`](../packages/hub-management/content-type-schemas/schemas/content_grid.json) · **Repository** `content`
- **Components** [`GridBlock`](../packages/components/src/organisms/GridBlock) (organism) → `SectionHeader`, `Container`
- **Storybook** [Organisms/GridBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-gridblock--docs)

| Field                                                | Label                  | Type                              | Req | Notes                                                                                           |
| ---------------------------------------------------- | ---------------------- | --------------------------------- | --- | ----------------------------------------------------------------------------------------------- |
| `sectionHeader`                                      | Section header         | [Section Header](#section-header) |     |                                                                                                 |
| `items`                                              | Grid Items             | [Content Block](#content-block)[] |     |                                                                                                 |
| `sizingMode`                                         | Sizing mode            | `fixed` \| `auto`                 |     | `fixed` — explicit column counts; `auto` — fit as many columns as the minimum item width allows |
| `columnsMobile` / `columnsTablet` / `columnsDesktop` | Columns per breakpoint | integer 1–6                       |     | Shown only when sizing mode is `fixed`                                                          |
| `minItemWidth`                                       | Min item width (px)    | number                            |     | Shown only when sizing mode is `auto`                                                           |
| `gap`                                                | Gap (px)               | number                            |     |                                                                                                 |
| `backgroundColor`                                    | Background colour      | [Palette](#colour)                |     |                                                                                                 |
| `maxWidth`                                           | Max width              | [Max width](#container)           |     |                                                                                                 |
| `gutter`                                             | Gutter                 | boolean                           |     |                                                                                                 |
| `verticalPadding`                                    | Vertical padding (px)  | number                            |     | Space above and below. Empty keeps the default                                                  |

### Product Carousel Block

![Product Carousel Block icon](https://cdn.media.amplience.net/i/quadraticdemo/content_product-carousel?w=48)

A horizontally scrolling rail of curated products.

- **Schema** [`content/product-carousel`](../packages/hub-management/content-type-schemas/schemas/content_product-carousel.json) · **Repository** `content`
- **Components** [`ProductCarouselBlock`](../packages/components/src/organisms/ProductCarouselBlock) (organism) → `SectionHeader`, `Container`, [`ProductCarousel`](../packages/components/src/organisms/ProductCarousel) → `ProductCard` per slide
- **Storybook** [Organisms/ProductCarouselBlock](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-productcarouselblock--docs)

It holds product references, not links to [products](#product): the renderer resolves each one through the active product source (`PRODUCT_SOURCE` — see [Deploying](deploying.md#products)), so the same rail works whether products live in the CMS or in commercetools. A reference is a SKU, which is what the product pickers store; with commercetools, a product id also resolves, for carousels picked before the picker stored SKUs. References the source doesn't know are skipped, and a rail that resolves to nothing isn't rendered.

How the field is edited depends on the hub. `hub:import` seeds it with the eComm Toolkit [product picker](working-with-a-hub.md#product-pickers) (search by keyword or category) for the hub's main PIM — `"mainPim"` on its entry in `amplience.config.json`: the Amplience PIM one, which finds [Product](#product) items in the hub, or the commercetools one. Both store SKUs. The schema in the repo is the same either way — the picker is added at import time.

| Field                                             | Label                 | Type                                  | Req | Notes                                                              |
| ------------------------------------------------- | --------------------- | ------------------------------------- | --- | ------------------------------------------------------------------ |
| `sectionHeader`                                   | Section header        | [Section Header](#section-header)     |     |                                                                    |
| `products`                                        | Products              | string[]                              | ✓   | SKUs or product ids, one per slide, in display order. At least one |
| `slidesMobile` / `slidesTablet` / `slidesDesktop` | Slides visible        | [Carousel Options](#carousel-options) |     | Fractional values leave the next slide peeking, e.g. `1.2`         |
| `gap` / `scrollStep`                              | Gap, scroll step      | [Carousel Options](#carousel-options) |     | `scrollStep` defaults to `slide`                                   |
| `showArrows` / `showDots` / `showScrollbar`       | Controls              | [Carousel Options](#carousel-options) |     | Arrows on by default; dots and scrollbar off                       |
| `dragToScroll`                                    | Drag to scroll        | [Carousel Options](#carousel-options) |     | On by default                                                      |
| `backgroundColor`                                 | Background colour     | [Palette](#colour)                    |     |                                                                    |
| `maxWidth`                                        | Max width             | [Max width](#container)               |     |                                                                    |
| `gutter`                                          | Gutter                | boolean                               |     | Off for an edge-to-edge rail                                       |
| `verticalPadding`                                 | Vertical padding (px) | number                                |     | Space above and below. Empty keeps the default                     |

### Multi-PIM Product Carousel (demo)

![Multi-PIM Product Carousel icon](https://cdn.media.amplience.net/i/quadraticdemo/content_multi-pim-product-carousel?w=48)

A [Product Carousel](#product-carousel-block) for demo hubs that serve sites backed by more than one product source. Opt-in: `hub:import` only seeds it on hubs whose entry in `amplience.config.json` sets `"multiPimDemo": true` and that have more than one PIM (today: commercetools details as well as the built-in Amplience PIM) (see [Working with a hub](working-with-a-hub.md#product-pickers)).

- **Schema** [`content/multi-pim-product-carousel`](../packages/hub-management/content-type-schemas/schemas/content_multi-pim-product-carousel.json) · **Repository** `content`
- **Components** the same [`ProductCarouselBlock`](../packages/components/src/organisms/ProductCarouselBlock) as the Product Carousel

Every field matches the Product Carousel except `products`, which holds one list per product source, each on its own tab:

| Field                    | Label                    | Type     | Req | Notes                                                                                                                                                                                |
| ------------------------ | ------------------------ | -------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `products.cms`           | Products (Amplience)     | string[] |     | Amplience PIM product picker (SKUs); read by sites running `PRODUCT_SOURCE=cms`                                                                                                      |
| `products.commercetools` | Products (commercetools) | string[] |     | commercetools product picker; read by sites running `PRODUCT_SOURCE=commercetools`. Omitted on hubs without a `commercetools` block, which then show the Amplience list without tabs |

Each site renders the list for its own `PRODUCT_SOURCE` and ignores the others, so one content item can drive a CMS-backed site and a commercetools-backed site side by side. Single-source hubs should use the Product Carousel, so editors see one field.

## Pages

Routable content: head metadata plus an ordered list of [slots](#slot) and [blocks](#blocks) the renderer composes. A URL maps to a delivery key, so launching a page is a publish rather than a deployment.

### Page

![Page icon](https://cdn.media.amplience.net/i/quadraticdemo/content_page?w=48)

A routable page — head metadata plus an ordered list of slots and blocks the renderer composes.

- **Schema** [`content/page`](../packages/hub-management/content-type-schemas/schemas/content_page.json) · **Repository** `content`
- **Components** [`ContentPage`](../packages/components/src/templates/ContentPage) (template) → each entry in order: a [`Slot`](#slot) (then whatever it holds) or a block
- **Storybook** [Templates/ContentPage](https://quadratic-lite-components.vercel.app/?path=/docs/templates-contentpage--docs)

| Field                                                  | Label         | Type                                                                                    | Req | Notes                                                                                |
| ------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------ |
| `title`                                                | Title         | [Localized string](#localisation)                                                       |     | Document title — `<title>` and SEO                                                   |
| `description`                                          | Description   | [Localized string](#localisation)                                                       |     | Meta description — search snippets and social previews                               |
| `keywords`                                             | Keywords      | [Localized](#localisation) string[]                                                     |     | Low SEO weight today, but cheap to carry                                             |
| `social.title` / `social.description` / `social.image` | Social card   | [Localized string](#localisation) / [Localized string](#localisation) / [Media](#media) |     | Open Graph overrides. Unset fields fall back to the page's own title and description |
| `canonicalUrl`                                         | Canonical URL | string                                                                                  |     | Rarely set — defaults to the page's own route path                                   |
| `robots.noindex` / `robots.nofollow`                   | Robots        | boolean                                                                                 |     | Absent flags mean indexable and followable — editors opt out, never in               |
| `slots`                                                | Content       | [Content Block](#content-block)[]                                                       |     | Slots and blocks composing the page body, in order                                   |
| `_meta.deliveryKeys`                                   | Delivery keys | object                                                                                  |     | Variant keys namespaced by site: `{site}/{path}` (ADR-0014)                          |

### Blog Article

![Blog Article icon](https://cdn.media.amplience.net/i/quadraticdemo/content_blog-article?w=48)

A blog article page — editorial metadata plus an ordered list of slots and blocks the renderer composes.

- **Schema** [`content/blog-article`](../packages/hub-management/content-type-schemas/schemas/content_blog-article.json) · **Repository** `content`
- **Components** [`BlogArticlePage`](../packages/components/src/templates/BlogArticlePage) (template) → [`HeroBlock`](#hero-block), `Tags`, `Container`, `Icon`, then each slot or block in order
- **Storybook** — no story yet

Shares the head-metadata shape with [Page](#page) (`title`, `description`, `keywords`, `social`, `canonicalUrl`, `robots`, `slots`, `_meta`), and adds:

| Field         | Label               | Type                      | Req | Notes                                                                                         |
| ------------- | ------------------- | ------------------------- | --- | --------------------------------------------------------------------------------------------- |
| `coverImage`  | Cover Image         | [Rich media](#rich-media) |     | Article header, and article cards on the archive page. A video plays as an ambient background |
| `author`      | Author              | string                    |     | Display name                                                                                  |
| `publishDate` | Publish Date        | string (date)             |     | ISO 8601, e.g. `2026-06-29`. Drives the displayed date and archive sort order                 |
| `category`    | Category            | string                    |     | Free-text label, e.g. "Getting Started". A managed DC content type is the natural next step   |
| `tags`        | Tags                | string[]                  |     | Topic tags — filtering and display                                                            |
| `readTime`    | Read Time (minutes) | number                    |     |                                                                                               |

`_meta.deliveryKeys` follows the `{site}/blog/{slug}` convention.

### Product

![Product icon](https://cdn.media.amplience.net/i/quadraticdemo/content_product?w=48)

A product page — presentation-grade commerce fields plus optional slots and blocks for editorial content. Deliberately a brochure, not a catalogue: no variants, no inventory, no pricing rules. A field belongs here only if a real PIM would overwrite it; anything a PIM would have to be reconciled with — a category taxonomy, a variant graph, a product-type schema — does not (ADR-0018).

- **Schema** [`content/product`](../packages/hub-management/content-type-schemas/schemas/content_product.json) · **Repository** `content`, or a dedicated products repository when `AMPLIENCE_REPO_PRODUCTS` is set (see [Commands](commands.md))
- **Components** [`ProductDetailPage`](../packages/components/src/templates/ProductDetailPage) (template) → `Price`, `AttributeList`, `Tags`, `ContentMedia` (or a `Carousel` gallery for several images), then each slot or block in order. Listings use `ProductListingPage` → `ProductCard`
- **Storybook** [Templates/ProductDetailPage](https://quadratic-lite-components.vercel.app/?path=/docs/templates-productdetailpage--docs)

Only read when `PRODUCT_SOURCE` is `cms` (the default) — with `commercetools` the same pages render from the commerce project instead, and these items are ignored. See [Deploying › Products](deploying.md#products).

Shares the head-metadata shape with [Page](#page) (`title`, `keywords`, `social`, `canonicalUrl`, `robots`, `slots`, `_meta`) — except `description`, which here is the product's long copy rather than the meta description — and adds:

| Field              | Label             | Type                                        | Req | Notes                                                                                                                                     |
| ------------------ | ----------------- | ------------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `sku`              | SKU               | string                                      | ✓   | The identifier in your commerce or PIM system — what [product carousels](#product-carousel-block) reference. Not displayed                |
| `name`             | Product Name      | localized string                            | ✓   |                                                                                                                                           |
| `shortDescription` | Short Description | localized string                            |     | A few words for cards and the top of the product page. Also the meta description                                                          |
| `description`      | Description       | localized string                            |     | The full product description, shown on the product page below the short one. Never on cards                                               |
| `prices`           | Prices            | object[]                                    |     | One per currency: `amount`, `currencyCode` (ISO 4217), and optional `compareAtAmount`. See below                                          |
| `images`           | Images            | [Media](#media)[]                           |     | The first is the card and lead image; two or more make the product page a gallery                                                         |
| `attributes`       | Attributes        | object[]                                    |     | Display-only spec rows: localized `label` and `value`                                                                                     |
| `brand`            | Brand             | string                                      |     | Display name, not a reference                                                                                                             |
| `categories`       | Categories        | string[]                                    |     | Category identifiers. Each one becomes a category page at `/<identifier>`; list a product's parent categories too (`mens`, `mens-shirts`) |
| `tags`             | Tags              | string[]                                    |     |                                                                                                                                           |
| `status`           | Status            | `active` \| `coming-soon` \| `discontinued` |     | Editorial lifecycle, not stock. Defaults to `active`                                                                                      |

**Prices.** Amounts are in major units (`19.99`, not `1999`). Which currency a visitor sees is a deployment setting (`PRODUCT_CURRENCIES`), not a property of the product, so prices are keyed by currency rather than localized — and never converted: a product with no price in the requested currency shows none. `compareAtAmount` is the "was" price: when it's higher than `amount` the card and product page show both, the old one struck through; otherwise it's ignored.

**Categories** are derived, not authored: there is no category content type, and the set of category pages is simply every distinct value across published products (ADR-0024). Publishing a product into a new category creates that category's page; a CMS page at the same path takes precedence.

`_meta.deliveryKeys` follows the `{site}/products/{slug}` convention; the slug is the product's URL.

## Composition

### Slot

![Slot icon](https://cdn.media.amplience.net/i/quadraticdemo/slots_slot?w=48)

An ordered list of component content the renderer recurses into. A reusable group of blocks, and a DC slot rather than a content item — so the same page can carry different content per edition or variant. A slot adds no layout of its own: wherever it's placed (a page, another slot, a grid or columns), its blocks sit exactly as if they were placed there directly, so a slot of three cards in a grid fills three cells.

- **Schema** [`slots/slot`](../packages/hub-management/content-type-schemas/schemas/slots_slot.json) · **Repository** `slots`
- **Components** [`Slot`](../packages/components/src/organisms/Slot) (organism) — dispatches each child on its `_meta.schema`
- **Storybook** [Organisms/Slot](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-slot--docs)

| Field                | Label         | Type                              | Req | Notes                                    |
| -------------------- | ------------- | --------------------------------- | --- | ---------------------------------------- |
| `components`         | Components    | [Content Block](#content-block)[] |     | Ordered components rendered in this slot |
| `_meta.deliveryKeys` | Delivery keys | object                            |     |                                          |

### Locale-based Content

![Locale-based Content icon](https://cdn.media.amplience.net/i/quadraticdemo/content_locale-content?w=48)

Different blocks for different locales: default content that everyone sees, plus locale overrides that replace it for the locales they name. This is item-level localisation — which blocks appear — and it sits alongside [field-level localisation](#localisation), which translates the fields of whichever block is shown. Wrap only the blocks that differ; anything identical in every locale stays outside.

- **Schema** [`content/locale-content`](../packages/hub-management/content-type-schemas/schemas/content_locale-content.json) · **Repository** `content`
- **Components** none — resolved before rendering by [`resolveVariantContent`](../apps/web/src/renderer/variant-content.ts), which splices the selected blocks into the parent in the wrapper's place
- **Storybook** — n/a

| Field                       | Label           | Type                              | Req | Notes                                                                                                  |
| --------------------------- | --------------- | --------------------------------- | --- | ------------------------------------------------------------------------------------------------------ |
| `defaultContent`            | Default content | [Content Block](#content-block)[] | ✓   | Shown for every locale with no matching override. May be empty                                         |
| `localeOverrides[].locales` | Locales         | string[]                          | ✓   | Amplience locale codes (`fr-FR`), matched exactly and case-insensitively — `fr` does not cover `fr-CA` |
| `localeOverrides[].content` | Content         | [Content Block](#content-block)[] |     | Replaces the default for those locales. Leave empty to hide the content there                          |

How it resolves: the active locale is the one in the URL (`ctx.locale`), so the choice is made per route and is as cacheable as the page. The first override whose `locales` include it wins and replaces the default **in full**; with no match, the default applies. Because the wrapper is replaced rather than rendered, the first selected block is the page's LCP candidate exactly as if it had been authored there, and product SKUs are collected only for the variant that will render. A wrapper can sit anywhere a [Content Block](#content-block) can, and may nest — inside itself or inside [Audience-based Content](#audience-based-content), and the other way round.

Override locales are free text because a hub cannot list the locales a deployment serves — they are configured with `AMPLIENCE_LOCALES`. An override naming a locale the site never serves is never selected, and is not reported.

### Audience-based Content

![Audience-based Content icon](https://cdn.media.amplience.net/i/quadraticdemo/content_audience-content?w=48)

Different blocks for different audiences (personalisation): default content that everyone sees, plus audience overrides that replace it for visitors in the audiences they name. The same shape as [Locale-based Content](#locale-based-content), keyed on who the visitor is rather than where (ADR-0029).

- **Schema** [`content/audience-content`](../packages/hub-management/content-type-schemas/schemas/content_audience-content.json) · **Repository** `content`
- **Components** none — resolved before rendering by [`resolveVariantContent`](../apps/web/src/renderer/variant-content.ts), alongside Locale-based Content
- **Storybook** — n/a

| Field                           | Label           | Type                              | Req | Notes                                                                                         |
| ------------------------------- | --------------- | --------------------------------- | --- | --------------------------------------------------------------------------------------------- |
| `defaultContent`                | Default content | [Content Block](#content-block)[] | ✓   | Shown to every visitor no override applies to, including visitors with no audience            |
| `audienceOverrides[].audiences` | Audiences       | string[]                          | ✓   | Audience keys (`vip`) — letters, numbers, hyphens and underscores, matched case-insensitively |
| `audienceOverrides[].content`   | Content         | [Content Block](#content-block)[] |     | Replaces the default for those audiences. Leave empty to hide the content from them           |

How it resolves: a visitor can be in several audiences, so an override applies when any of its keys is one of theirs, and the **first** override that applies wins — order the overrides by priority. With none, the default applies. Selection, splicing and SKU collection work exactly as for Locale-based Content.

Where a visitor's audiences come from:

- **On the site**, the `afs-audiences` cookie. Visit any page with `?audience=vip` (or `?audience=vip,loyalty-member`) to set it, and `?audience=` to clear it — a shareable way to demo each audience without the helper extension. A real deployment would derive audiences from the signed-in customer or a CDP instead; `getAudiences()` in [`apps/web/lib/audiences-request.ts`](../apps/web/lib/audiences-request.ts) is the one function to change.
- **In the visualisation pane**, the `?audience=` param, set by the **Viewing as** picker that appears above content holding this wrapper or an [audience visibility](#visibility) rule. The picker lists the site's [Audiences](#audiences).

An override naming a key no visitor has is simply never selected.

## Header and footer

Site chrome is content too: a header or footer holds rows, and rows hold logos, menus and buttons. Rows are what let one header carry a logo bar above a nav bar without a schema change.

### Header

![Header icon](https://cdn.media.amplience.net/i/quadraticdemo/content_header?w=48)

Site header — one or more rows of navigation content.

- **Schema** [`content/header`](../packages/hub-management/content-type-schemas/schemas/content_header.json) · **Repository** `content`
- **Components** [`HeaderBlock`](../packages/components/src/organisms/HeaderBlock) (organism) → `Container`, then [Header Row](#header-row) per entry
- **Storybook** — no story yet

| Field                | Label         | Type                                                                                | Req | Notes                                                 |
| -------------------- | ------------- | ----------------------------------------------------------------------------------- | --- | ----------------------------------------------------- |
| `rows`               | Header rows   | Content link → [Header Row](#header-row) or [Announcement Bar](#announcement-bar)[] |     | Ordered, e.g. announcement bar, logo row, nav row     |
| `sticky`             | Sticky        | boolean                                                                             |     | Fixes the header to the top of the viewport on scroll |
| `maxWidth`           | Max width     | [Max width](#container)                                                             |     | Passed to child Containers                            |
| `_meta.deliveryKeys` | Delivery keys | object                                                                              |     |                                                       |

### Announcement Bar

![Announcement Bar icon](https://cdn.media.amplience.net/i/quadraticdemo/content_announcement-bar?w=48)

A slim, full-width notification banner — one line of message with an optional whole-bar link, optionally dismissible by the visitor. Sits in a [Header](#header) as one of its rows, or in a [Slot](#slot) like any other [block](#content-block).

- **Schema** [`content/announcement-bar`](../packages/hub-management/content-type-schemas/schemas/content_announcement-bar.json) · **Repository** `content`
- **Components** [`AnnouncementBar`](../packages/components/src/organisms/AnnouncementBar) (organism) → `Container`, `Markdown`; the dismiss behaviour is the only client code (`AnnouncementBarDismiss`)
- **Storybook** [Organisms/AnnouncementBar](https://quadratic-lite-components.vercel.app/?path=/docs/organisms-announcementbar--docs)

| Field             | Label             | Type                          | Req | Notes                                                                                                                                                                                                                          |
| ----------------- | ----------------- | ----------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `message`         | Message           | localized markdown            | ✓   | One line, max 300 characters. Bold, italics and inline links render; block elements are flattened onto the line                                                                                                                |
| `href`            | Bar link          | [Link](#link)                 |     | Makes the whole bar a link (a stretched link — inline links and the close button still work on top of it)                                                                                                                      |
| `linkLabel`       | Link text         | localized string              |     | Shown after the message, e.g. "Shop now". Without it the link is named by the message                                                                                                                                          |
| `dismissible`     | Dismissible       | boolean                       |     | Adds a close (×) button. The dismissal is stored in the visitor's `localStorage` under `announcement-bar:dismissed:<delivery id>`, with a fingerprint of the message as the value — so editing the message shows the bar again |
| `backgroundColor` | Background colour | [Palette](#colour)            |     | Defaults to `black`; sets the matching contrast text colour                                                                                                                                                                    |
| `textColor`       | Text colour       | [Palette](#colour)            |     | Overrides the contrast colour                                                                                                                                                                                                  |
| `textAlign`       | Text alignment    | `left` \| `center` \| `right` |     | Defaults to `center`                                                                                                                                                                                                           |
| `maxWidth`        | Max width         | [Max width](#container)       |     | Width of the message area; the background always spans the page. Defaults to `wide`                                                                                                                                            |
| `customCss`       | Custom CSS        | [Block CSS](#block-css)       |     |                                                                                                                                                                                                                                |

The server render always includes the bar — storage isn't readable there — so a returning visitor who dismissed it can see it briefly until the page hydrates. A sticky header's scroll offset follows the height change on its own. Theming hooks: the `.AnnouncementBar` class, and the `--announcement-bar-font-size`, `--announcement-bar-padding-y`, `--announcement-bar-background` and `--announcement-bar-color` custom properties.

### Header Row

![Header Row icon](https://cdn.media.amplience.net/i/quadraticdemo/content_header-row?w=48)

A single horizontal row within the header — contains logos, menus, and icon buttons.

- **Schema** [`content/header-row`](../packages/hub-management/content-type-schemas/schemas/content_header-row.json) · **Repository** `content`
- **Components** [`HeaderRow`](../packages/components/src/organisms/HeaderBlock/HeaderRow.tsx) (organism) → `Container`
- **Storybook** — no story yet

| Field                | Label               | Type                      | Req | Notes                                                                                                                                 |
| -------------------- | ------------------- | ------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `items`              | Items               | Content link[]            |     | [Logo](#logo), [Menu](#menu), [Icon Button](#icon-button), [Menu Toggle Button](#menu-toggle-button) or [Header Group](#header-group) |
| `backgroundColor`    | Background colour   | [Palette](#colour)        |     |                                                                                                                                       |
| `localeVisibility`   | Locale visibility   | [Visibility](#visibility) |     | Only show in, or hide in, the listed locales                                                                                          |
| `audienceVisibility` | Audience visibility | [Visibility](#visibility) |     | Only show to, or hide from, the listed audiences                                                                                      |

### Header Group

![Header Group icon](https://cdn.media.amplience.net/i/quadraticdemo/content_header-group?w=48)

A grouping wrapper for header items — keeps its children visually together within a space-between row.

- **Schema** [`content/header-group`](../packages/hub-management/content-type-schemas/schemas/content_header-group.json) · **Repository** `content`
- **Components** [`HeaderGroup`](../packages/components/src/organisms/HeaderBlock/HeaderGroup.tsx) (organism)
- **Storybook** — no story yet

| Field   | Label | Type           | Req | Notes                                                                                                  |
| ------- | ----- | -------------- | --- | ------------------------------------------------------------------------------------------------------ |
| `items` | Items | Content link[] |     | [Logo](#logo), [Menu](#menu), [Icon Button](#icon-button) or [Menu Toggle Button](#menu-toggle-button) |

### Footer

![Footer icon](https://cdn.media.amplience.net/i/quadraticdemo/content_footer?w=48)

Site footer — one or more rows of navigation content.

- **Schema** [`content/footer`](../packages/hub-management/content-type-schemas/schemas/content_footer.json) · **Repository** `content`
- **Components** [`FooterBlock`](../packages/components/src/organisms/FooterBlock) (organism) → `Container`, then [Footer Row](#footer-row) per entry
- **Storybook** — no story yet

| Field                | Label         | Type                                       | Req | Notes                                          |
| -------------------- | ------------- | ------------------------------------------ | --- | ---------------------------------------------- |
| `rows`               | Footer rows   | Content link → [Footer Row](#footer-row)[] |     |                                                |
| `sticky`             | Sticky        | boolean                                    |     | Fixes the footer to the bottom of the viewport |
| `maxWidth`           | Max width     | [Max width](#container)                    |     | Passed to child Containers                     |
| `_meta.deliveryKeys` | Delivery keys | object                                     |     |                                                |

### Footer Row

![Footer Row icon](https://cdn.media.amplience.net/i/quadraticdemo/content_footer-row?w=48)

A single horizontal row within the footer — contains logos, menus, and icon buttons.

- **Schema** [`content/footer-row`](../packages/hub-management/content-type-schemas/schemas/content_footer-row.json) · **Repository** `content`
- **Components** [`FooterRow`](../packages/components/src/organisms/FooterBlock/FooterRow.tsx) (organism) → `Container`
- **Storybook** — no story yet

| Field             | Label             | Type               | Req | Notes                                                         |
| ----------------- | ----------------- | ------------------ | --- | ------------------------------------------------------------- |
| `items`           | Items             | Content link[]     |     | [Logo](#logo), [Menu](#menu) or [Header Group](#header-group) |
| `backgroundColor` | Background colour | [Palette](#colour) |     |                                                               |

## Navigation

The small, repeatable pieces. Menus come in two flavours that render identically — [Menu](#menu) with an inline array of items, and [Hierarchy Menu](#hierarchy-menu) authored in DC's tree UI — so the choice is an authoring preference, not a rendering one.

### Menu

![Menu icon](https://cdn.media.amplience.net/i/quadraticdemo/content_menu?w=48)

A navigation menu — a hierarchy of menu items.

- **Schema** [`content/menu`](../packages/hub-management/content-type-schemas/schemas/content_menu.json) · **Repository** `content`
- **Components** [`Menu`](../packages/components/src/organisms/Menu) (organism) → [`MenuItem`](#menu-item) per entry
- **Storybook** — no story yet

| Field                | Label                                   | Type                                                 | Req | Notes                                                                                   |
| -------------------- | --------------------------------------- | ---------------------------------------------------- | --- | --------------------------------------------------------------------------------------- |
| `items`              | Menu items                              | Content link → [Menu Item](#menu-item)[]             |     |                                                                                         |
| `useMobileLayout`    | Use mobile menu layout on small screens | boolean                                              |     | Collapses into a hamburger drawer — pair with [Menu Toggle Button](#menu-toggle-button) |
| `display`            | Display mode                            | `dropdownOnHover` \| `megaMenuOnHover` \| `megaMenu` |     | Default top-nav, wide panel on hover, or always-open panel                              |
| `localeVisibility`   | Locale visibility                       | [Visibility](#visibility)                            |     | Only show in, or hide in, the listed locales                                            |
| `audienceVisibility` | Audience visibility                     | [Visibility](#visibility)                            |     | Only show to, or hide from, the listed audiences                                        |

### Menu Item

![Menu Item icon](https://cdn.media.amplience.net/i/quadraticdemo/content_menu-item?w=48)

A single item in a navigation menu — with an optional link and optional child items.

- **Schema** [`content/menu-item`](../packages/hub-management/content-type-schemas/schemas/content_menu-item.json) · **Repository** `content`
- **Components** [`MenuItem`](../packages/components/src/molecules/MenuItem) (molecule) → `Link`, `Icon`
- **Storybook** — no story yet

| Field                 | Label                                | Type                              | Req | Notes                                                                                                                                                                       |
| --------------------- | ------------------------------------ | --------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icon`                | Icon                                 | [Icon name](#icon)                |     | Shown alongside the label                                                                                                                                                   |
| `label`               | Label                                | [Localized string](#localisation) | ✅  | Display text                                                                                                                                                                |
| `link`                | Link                                 | [Link](#link)                     |     | Omit for parent-only items                                                                                                                                                  |
| `showChildCategories` | Show child categories as child items | boolean                           |     | Only for category links. Lists the category's child categories (with products) ahead of `children`. Needs a source with a category tree — commercetools, not the CMS source |
| `visibility`          | Device visibility                    | `mobileOnly` \| `desktopOnly`     |     | Unset shows on every device                                                                                                                                                 |
| `localeVisibility`    | Locale visibility                    | [Visibility](#visibility)         |     | Only show in, or hide in, the listed locales                                                                                                                                |
| `audienceVisibility`  | Audience visibility                  | [Visibility](#visibility)         |     | Only show to, or hide from, the listed audiences                                                                                                                            |
| `children`            | Child items                          | Content link → Menu Item[]        |     | Nested items                                                                                                                                                                |

### Hierarchy Menu

![Hierarchy Menu icon](https://cdn.media.amplience.net/i/quadraticdemo/content_hierarchy-menu?w=48)

A navigation menu managed as an Amplience hierarchy — editors get a native tree UI for authoring nested items. Functionally equivalent to [Menu](#menu); the difference is authoring experience only.

- **Schema** [`content/hierarchy-menu`](../packages/hub-management/content-type-schemas/schemas/content_hierarchy-menu.json) · **Repository** `content` · also a `hierarchy-node`
- **Components** [`Menu`](../packages/components/src/organisms/Menu) (organism, shared with [Menu](#menu)) → [`MenuItem`](#hierarchy-menu-item) per node
- **Storybook** — no story yet

| Field                | Label                                   | Type                                                 | Req | Notes                                            |
| -------------------- | --------------------------------------- | ---------------------------------------------------- | --- | ------------------------------------------------ |
| `useMobileLayout`    | Use mobile menu layout on small screens | boolean                                              |     |                                                  |
| `display`            | Display mode                            | `dropdownOnHover` \| `megaMenuOnHover` \| `megaMenu` |     |                                                  |
| `_meta.deliveryKeys` | Delivery keys                           | object                                               |     |                                                  |
| `localeVisibility`   | Locale visibility                       | [Visibility](#visibility)                            |     | Only show in, or hide in, the listed locales     |
| `audienceVisibility` | Audience visibility                     | [Visibility](#visibility)                            |     | Only show to, or hide from, the listed audiences |

No `items` array — children come from the hierarchy tree.

### Hierarchy Menu Item

![Hierarchy Menu Item icon](https://cdn.media.amplience.net/i/quadraticdemo/content_hierarchy-menu-item?w=48)

A single node in a Hierarchy Menu. Child items are managed by DC's hierarchy tree UI, so there is no inline children array.

- **Schema** [`content/hierarchy-menu-item`](../packages/hub-management/content-type-schemas/schemas/content_hierarchy-menu-item.json) · **Repository** `content` · also a `hierarchy-node`
- **Components** [`MenuItem`](../packages/components/src/molecules/MenuItem) (molecule, shared with [Menu Item](#menu-item)) → `Link`, `Icon`
- **Storybook** — no story yet

| Field                 | Label                                | Type                              | Req | Notes                                                                                                                                                                                |
| --------------------- | ------------------------------------ | --------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `icon`                | Icon                                 | [Icon name](#icon)                |     |                                                                                                                                                                                      |
| `label`               | Label                                | [Localized string](#localisation) | ✅  |                                                                                                                                                                                      |
| `link`                | Link                                 | [Link](#link)                     |     | Omit for parent-only category labels                                                                                                                                                 |
| `showChildCategories` | Show child categories as child items | boolean                           |     | Only for category links. Lists the category's child categories (with products) ahead of the tree's children. Needs a source with a category tree — commercetools, not the CMS source |
| `visibility`          | Device visibility                    | `mobileOnly` \| `desktopOnly`     |     | Unset shows on every device                                                                                                                                                          |
| `localeVisibility`    | Locale visibility                    | [Visibility](#visibility)         |     | Only show in, or hide in, the listed locales                                                                                                                                         |
| `audienceVisibility`  | Audience visibility                  | [Visibility](#visibility)         |     | Only show to, or hide from, the listed audiences                                                                                                                                     |

### Logo

![Logo icon](https://cdn.media.amplience.net/i/quadraticdemo/content_logo?w=48)

A brand logo — an image with an optional link.

- **Schema** [`content/logo`](../packages/hub-management/content-type-schemas/schemas/content_logo.json) · **Repository** `content`
- **Components** [`Logo`](../packages/components/src/molecules/Logo) (molecule) → `ContentMedia`, `Link`
- **Storybook** — no story yet

| Field   | Label | Type            | Req | Notes         |
| ------- | ----- | --------------- | --- | ------------- |
| `image` | Image | [Media](#media) | ✅  |               |
| `link`  | Link  | [Link](#link)   |     | Typically `/` |

### Icon Button

![Icon Button icon](https://cdn.media.amplience.net/i/quadraticdemo/content_icon-button?w=48)

A clickable icon from the design system's icon set.

- **Schema** [`content/icon-button`](../packages/hub-management/content-type-schemas/schemas/content_icon-button.json) · **Repository** `content`
- **Components** [`IconButton`](../packages/components/src/molecules/IconButton) (molecule) → `Icon`, `Link`
- **Storybook** — no story yet

| Field        | Label            | Type                          | Req | Notes                                            |
| ------------ | ---------------- | ----------------------------- | --- | ------------------------------------------------ |
| `icon`       | Icon             | [Icon name](#icon)            | ✅  |                                                  |
| `label`      | Accessible label | string                        | ✅  | Screen reader label — required for accessibility |
| `link`       | Link             | [Link](#link)                 |     |                                                  |
| `visibility` | Visibility       | `mobileOnly` \| `desktopOnly` |     |                                                  |

### Menu Toggle Button

![Menu Toggle Button icon](https://cdn.media.amplience.net/i/quadraticdemo/content_menu-toggle-button?w=48)

The hamburger button that opens and closes the mobile menu drawer. Place it in the header alongside the menu — it toggles every menu on the page using the mobile layout.

- **Schema** [`content/menu-toggle-button`](../packages/hub-management/content-type-schemas/schemas/content_menu-toggle-button.json) · **Repository** `content`
- **Components** [`MenuToggleButton`](../packages/components/src/molecules/MenuToggleButton) (molecule) → [`IconButton`](#icon-button)
- **Storybook** — no story yet

| Field   | Label            | Type   | Req | Notes               |
| ------- | ---------------- | ------ | --- | ------------------- |
| `label` | Accessible label | string |     | Screen reader label |

### Locale Selector

![Locale Selector icon](https://cdn.media.amplience.net/i/quadraticdemo/content_locale-selector?w=48)

A locale switcher for the header or footer. Shows a dropdown of the site's languages and takes visitors to the current page in the language they choose. Renders nothing when the site serves only one language.

- **Schema** [`content/locale-selector`](../packages/hub-management/content-type-schemas/schemas/content_locale-selector.json) · **Repository** `content`
- **Components** [`LocaleSelector`](../packages/components/src/molecules/LocaleSelector) (molecule)
- **Storybook** — no story yet

| Field   | Label            | Type   | Req | Notes                               |
| ------- | ---------------- | ------ | --- | ----------------------------------- |
| `label` | Accessible label | string |     | Screen reader label for the control |

## Site configuration

### Custom CSS

![Custom CSS icon](https://cdn.media.amplience.net/i/quadraticdemo/sitestructure_custom-css?w=48)

Optional site-wide custom CSS. When the deployment opts in with `AMPLIENCE_CUSTOM_CSS="TRUE"`, it is injected after the design tokens as an override — so a team that owns site config can add brand overrides without editing or redeploying `tokens.css`.

- **Schema** [`sitestructure/custom-css`](../packages/hub-management/content-type-schemas/schemas/sitestructure_custom-css.json) · **Repository** `sitestructure`
- **Components** none — consumed by [`apps/web/app/layout.tsx`](../apps/web/app/layout.tsx); see [Theming](theming.md)
- **Storybook** — n/a

| Field                | Label         | Type   | Req | Notes                                                                 |
| -------------------- | ------------- | ------ | --- | --------------------------------------------------------------------- |
| `css`                | Custom CSS    | string |     | Raw CSS, injected after `tokens.css` and any `[data-brand]` overrides |
| `_meta.deliveryKeys` | Delivery keys | object |     |                                                                       |

### Audiences

![Audiences icon](https://cdn.media.amplience.net/i/quadraticdemo/sitestructure_audiences?w=48)

The audiences a site personalises for, named for previewing. [Audience-based Content](#audience-based-content) refers to them by key; this list feeds the visualisation pane's **Viewing as** picker. Public pages never read it, so it costs live traffic nothing. A deployment with `AUDIENCE_SOURCE="commercetools"` lists the commercetools project's customer groups instead — see [Deploying](deploying.md#audiences).

- **Schema** [`sitestructure/audiences`](../packages/hub-management/content-type-schemas/schemas/sitestructure_audiences.json) · **Repository** `sitestructure`
- **Components** none — read by [`apps/web/app/visualization/page.tsx`](../apps/web/app/visualization/page.tsx) from `{siteKey}/site/audiences`
- **Storybook** — n/a

| Field                | Label         | Type   | Req | Notes                                                                                |
| -------------------- | ------------- | ------ | --- | ------------------------------------------------------------------------------------ |
| `audiences[].key`    | Key           | string | ✓   | What content refers to — letters, numbers, hyphens and underscores; case-insensitive |
| `audiences[].name`   | Name          | string | ✓   | Shown in the picker (`VIP customers`)                                                |
| `_meta.deliveryKeys` | Delivery keys | object |     |                                                                                      |

## Shared partials

Partials are not content types — they are schema fragments referenced by the types above, so a shape used in several places is maintained once. They live in [`content-type-schemas/schemas/partials_*.json`](../packages/hub-management/content-type-schemas/schemas) and are registered as content type schemas without a matching content type registration.

### Media

[`partials/media`](../packages/hub-management/content-type-schemas/schemas/partials_media.json) — an image-only media field covering both sources, switched by `mediaType`. Used where a video makes no sense: the Logo, social images and the Hero's mobile override. Fields that also take video use [Rich media](#rich-media).

| `mediaType`              | Fields                                                                                                                                                                                                                                              | Rendered by    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `DynamicImage` (default) | `image` — DAM `image-link` plus `crop`, `poi`, `rot`, `hue`, `sat`, `bri`, `fliph`, `flipv`, `aspectLock`, `query`, and the extension-written `width`, `height`, `aspectRatio`; `imageAltText` auto-populated from the asset for the current locale | `DynamicImage` |
| `ManualImage`            | `image.src`, `image.alt`, `image.width`, `image.height` (all required) plus optional `image.aspectRatio`                                                                                                                                            | `ManualImage`  |

The delivered `width`/`height`/`aspectRatio` are written by the media extension so the frontend can reserve layout space without a second call — which is what keeps images from shifting the page as they load.

### Rich media

[`partials/rich-media`](../packages/hub-management/content-type-schemas/schemas/partials_rich-media.json) — image or video, picked from an object [content palette](https://amplience.com/developers/docs/schema-reference/content-palettes/) of four options (the editor doesn't support switching between more than two field sets with conditionals). `mediaType` is each option's hidden `const`, so the stored value has the same shape as [Media](#media)'s. The two image options are exact copies of Media's fields (a test in `fixtures.test.ts` fails if they drift apart); two video options sit alongside them:

| `mediaType`     | Fields                                                                                                                                                                                     | Rendered by     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| `DynamicVideo`  | `video` — DAM `video-link` (required); optional `poster` image (defaults to the video's DAM thumbnail), `title`, `aspectRatio`, `playback`                                                 | `DynamicVideo`  |
| `ExternalVideo` | `url` — a YouTube or Vimeo link in any form (share, watch, embed, Shorts), or a direct `.mp4` URL; `title` (required, for screen readers); optional `posterUrl`, `aspectRatio`, `playback` | `ExternalVideo` |

`aspectRatio` is one of `16:9` (default), `9:16`, `4:3`, `1:1` or `21:9`, and reserves the video's box before it loads. `playback` is the author's choice of how it plays:

- **`player`** (default) — nothing loads until the visitor presses play; then it plays with controls and sound. YouTube and Vimeo show their thumbnail (or `posterUrl`) with a play button, and only load the provider's player when it's pressed.
- **`ambient`** — plays automatically, muted and looping, with no controls: movement for the page rather than something to watch. It only plays while on screen, shows a pause button, and doesn't autoplay for visitors who prefer reduced motion.

Where a player can't work, the block overrides the choice. A video in a Hero or an overlay Card is always ambient. So is one inside a link (a linked Card, a Media Block with an `href`), but there it plays only while the link is hovered or focused: a pause button can't sit inside a link, and motion that starts by itself needs one.

YouTube sometimes asks a visitor to "Sign in to confirm you're not a bot" instead of playing, depending on their network, VPN and privacy settings. The site can't switch that check off, but embeds use youtube.com (not youtube-nocookie.com, which can't see a signed-in visitor's session) to make it less likely. An ambient YouTube or Vimeo embed stays hidden behind its poster until the player reports that it's playing, and drops back to the poster if it hasn't after a few seconds, so a check screen that nobody can click through never shows. For ambient video you control end to end, use a DAM video or an `.mp4`.

DAM videos play the account's transcode renditions (`/v/{endpoint}/{name}/{profile}`). The default list tries `mp4_720p` on small screens, then `mp4_1080p`, `mp4_720p` and `mp4_480p`; a missing profile just falls through to the next. If your account uses other profiles, change `DEFAULT_DAM_VIDEO_PROFILES` in [`NativeVideo/video-utils.ts`](../packages/components/src/molecules/NativeVideo/video-utils.ts).

### Call To Action

[`partials/cta`](../packages/hub-management/content-type-schemas/schemas/partials_cta.json) — a button-style link, rendered by the `Button` atom.

| Field     | Label          | Type                              | Req |
| --------- | -------------- | --------------------------------- | --- |
| `label`   | CTA Text       | [Localized string](#localisation) | ✅  |
| `href`    | CTA Link       | [Link](#link)                     | ✅  |
| `variant` | Button Variant | `text` \| `solid` \| `outlined`   |     |
| `color`   | Button Colour  | [Button palette](#colour)         |     |

### Link

[`partials/link`](../packages/hub-management/content-type-schemas/schemas/partials_link.json) — where a link goes, picked from an object [content palette](https://amplience.com/developers/docs/schema-reference/content-palettes/). `type` is each option's hidden `const`:

| `type`     | Option           | Field      | Stores                                        | Renders as                          |
| ---------- | ---------------- | ---------- | --------------------------------------------- | ----------------------------------- |
| `url`      | Custom URL       | `url`      | A site path or an `https://` URL              | The URL as written                  |
| `page`     | Page             | `page`     | A content reference to a Page or Blog Article | The page's own URL                  |
| `product`  | Product          | `product`  | A SKU or product id, from the product picker  | `/products/{slug}`                  |
| `category` | Product category | `category` | A category slug, from the category picker     | `/{category}` ([listing](#product)) |

The product and category pickers are the eComm Toolkit extension for the hub's main PIM, added when the schemas are seeded. Pages and products are looked up before render (`apps/web/lib/resolve-links.ts`), so a page whose URL changes is followed automatically. Picking a type and leaving its field empty is allowed, so the form doesn't flag the field before anything is entered. An empty link, or a target that no longer resolves, renders without a link.

### Colour

[`partials/colour`](../packages/hub-management/content-type-schemas/schemas/partials_colour.json) — the design-token colour choices offered to authors, so every schema surfacing a colour draws from the same palette as the [theme tokens](theming.md).

| Definition           | Values                                                                           |
| -------------------- | -------------------------------------------------------------------------------- |
| `palette`            | `primary`, `secondary`, `tertiary`, `light`, `dark`, `black`, `white`            |
| `background-palette` | The `palette` values, labelled **Background colour** (used by `backgroundColor`) |
| `button-palette`     | `primary`, `secondary`, `tertiary`, `black`, `white`                             |

### Container

[`partials/container`](../packages/hub-management/content-type-schemas/schemas/partials_container.json) — the `Container` atom's authoring contract, referenced property-by-property by the blocks that wrap their content in one.

| Definition         | Values                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `max-width`        | **Max width**: `narrow`, `default`, `wide`, `none`; defaults to `default`                       |
| `gutter`           | **Gutter**: boolean, with a generic help text that blocks override to name what is inset        |
| `vertical-padding` | **Vertical padding (px)**: number ≥ 0; empty keeps the block's default (40px at the base scale) |

### Block CSS

[`partials/block-css`](../packages/hub-management/content-type-schemas/schemas/partials_block-css.json) — the value contract for every block's optional `customCss`: a string capped at 4,000 characters, the same limit the renderer enforces. The field's label (**Custom CSS (advanced)**), help text and CSS-editor extension are all held here and shared by every block, so each block's `customCss` property is just a reference (ADR-0026; ADR-0025 originally repeated these per block).

### Icon

[`partials/icon`](../packages/hub-management/content-type-schemas/schemas/partials_icon.json) — the curated icon set the `Icon` atom renders; names and order mirror the component's registry. Browse them in [Atoms/Icon](https://quadratic-lite-components.vercel.app/?path=/docs/atoms-icon--docs).

`calendar`, `clock`, `menu`, `x`, `chevron-up`, `chevron-down`, `chevron-left`, `chevron-right`, `arrow-left`, `arrow-right`, `search`, `filter`, `sliders`, `layout-grid`, `list`, `eye`, `plus`, `minus`, `play`, `pause`, `user`, `log-in`, `log-out`, `shopping-cart`, `cart`, `shopping-bag`, `heart`, `tag`, `credit-card`, `package`, `truck`, `map-pin`, `trash`, `share`, `star`, `check`, `check-circle`, `alert-circle`, `info`

### Section Header

[`partials/section-header`](../packages/hub-management/content-type-schemas/schemas/partials_section-header.json) — the optional `title`, `subtitle` and `description` rendered above a block's content, all [localized strings](#localisation). Grouped as one object definition, so the fields stay together in the editor and the delivered object spreads straight into the [`SectionHeader`](https://quadratic-lite-components.vercel.app/?path=/docs/molecules-sectionheader--docs) molecule.

### SEO

[`partials/seo`](../packages/hub-management/content-type-schemas/schemas/partials_seo.json) — the SEO fields shared by every type that owns a URL ([Page](#page), [Blog Article](#blog-article) and [Product](#product)): `title`, `description`, `keywords`, the `social` card, `canonicalUrl` and the `robots` flags, as listed on [Page](#page). Each field is referenced on its own at the body root rather than as one grouped object, so a type can override a single field's title or description, and existing content keeps its shape.

### Visibility

[`partials/visibility`](../packages/hub-management/content-type-schemas/schemas/partials_visibility.json) — who sees an item, on the 👁️ Visibility tab of [Menu](#menu), [Menu Item](#menu-item), [Hierarchy Menu](#hierarchy-menu), [Hierarchy Menu Item](#hierarchy-menu-item) and [Header Row](#header-row). The show-or-hide counterpart to [Locale-based](#locale-based-content) and [Audience-based Content](#audience-based-content), for navigation, where a wrapper can't go: a hierarchy menu's tree can only hold hierarchy items.

| Field                | Label               | Type                                          | Notes                                                                                 |
| -------------------- | ------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `visibility`         | Device visibility   | `mobileOnly` \| `desktopOnly`                 | Menu items only. Applied in CSS by the component                                      |
| `localeVisibility`   | Locale visibility   | `{ rule: only \| hide, locales: string[] }`   | Locale codes matched exactly and case-insensitively, as in Locale-based Content       |
| `audienceVisibility` | Audience visibility | `{ rule: only \| hide, audiences: string[] }` | Audience keys, matched case-insensitively. A visitor with no audience matches nothing |

Each rule is optional, and an item shows only where every rule it sets allows it. Locale and audience rules are applied by [`resolveVariantContent`](../apps/web/src/renderer/variant-content.ts) in the same pass as the wrappers, so a hidden item is dropped before render — a menu item whose children are all hidden renders as a plain link, not an empty dropdown.

### Carousel Options

[`partials/carousel-options`](../packages/hub-management/content-type-schemas/schemas/partials_carousel-options.json) — the `Carousel` molecule's presentation contract: `slides-per-view` (with `slides-per-view-mobile`, `-tablet` and `-desktop` variants that add the breakpoint's label, help text and default of 1.2, 3 and 4 slides), `gap`, `scroll-step` (`slide` \| `page`), `show-arrows`, `show-dots`, `show-scrollbar`, `drag-to-scroll`. Each definition carries its own label, help text and default, so a block only adds an override where it differs. Held separately because more than one content type renders through the same molecule (ADR-0020), so a new option is one edit rather than several.

### Content Block

[`partials/content-blocks`](../packages/hub-management/content-type-schemas/schemas/partials_content-blocks.json) — a content link narrowed to the renderable [blocks](#blocks): [Accordion](#accordion-block), [Announcement Bar](#announcement-bar), [Carousel](#carousel-block), [Columns](#columns-block), [Grid](#grid-block), [Hero](#hero-block), [Rich Text](#rich-text-block), [Media](#media-block), [Card](#card), [Product Carousel](#product-carousel-block) (and its opt-in [multi-PIM](#multi-pim-product-carousel-demo) variant) — plus [Locale-based](#locale-based-content) and [Audience-based Content](#audience-based-content), which wrap other blocks rather than rendering anything themselves, and [Slot](#slot), a reusable group of blocks. Referenced by pages, blog articles, products, slots, columns and grids, so the allowed set is maintained in one place.

### Carousel Item

[`partials/carousel-items`](../packages/hub-management/content-type-schemas/schemas/partials_carousel-items.json) — a deliberately narrower union for carousel slides: [Card](#card), [Media](#media-block), [Rich Text](#rich-text-block), [Hero](#hero-block). Grid and columns are excluded because neither means anything as a slide; the carousel excludes itself because nested horizontal scroll containers contend for the same drag and touch pan (ADR-0020).

### Localisation

Fields typed "localized string" use Amplience's `localization` core schema: one value per locale, resolved at the content-client boundary. Delivery returns the value for the requested locale, so components receive a plain string.

Which fields are localised is a hub setting: a hub can switch some or all of them to a single value, for teams that keep a copy per market rather than translating in place. Those fields are then plain strings (or plain markdown) on that hub, and render the same way. See [Field localisation](working-with-a-hub.md#field-localisation); it's best chosen before the hub has content, because changing it later means migrating the items it affects.

That only covers _what a field says_. When a locale should see different _blocks_ — a promotion for one market, a legal notice for another — use [Locale-based Content](#locale-based-content) instead; the two compose, so a block inside an override is still field-localised as normal. In navigation, where wrappers can't go, a [locale visibility](#visibility) rule shows or hides an item instead.

When a locale needs a whole page, blog article, header or footer of its own, give it a **locale variant**: a separate item whose delivery key adds the locale after the site name. `acme/fr-fr/about` is the French variant of `acme/about`, and `acme/fr-fr/site/header` the French header. A variant replaces the shared item for that locale only, at the same URL (`/fr-fr/about`); every other locale keeps the shared item, and a variant with no shared item is a page that only that locale has. Variants are ordinary items, so each has its own schedule, expiry and repository permissions (ADR-0030). The `frontend-starter` set has an example at `/top-level-localisation`, with a German variant at `/de-de/top-level-localisation` (add `de-DE` to `AMPLIENCE_LOCALES` to see it).

## Adding a content type

The shape of the work, end to end:

1. Add the JSON schema to [`content-type-schemas/schemas`](../packages/hub-management/content-type-schemas/schemas), following the `{repository}_{name}.json` convention, plus a same-named definition file one level up in [`content-type-schemas`](../packages/hub-management/content-type-schemas) (`body`, `schemaId`, `validationLevel`) — that is the file dc-cli imports, so without it the schema never reaches the hub. Register it in `src/index.ts` too.
2. Add the matching registration to [`content-types`](../packages/hub-management/content-types) — label, icon URL, visualisations, repository.
3. Add an icon to [`icons/svg`](../packages/hub-management/icons/svg), generate the PNG, and publish it to Content Hub so the registration URL resolves.
4. Build the component in [`packages/components/src`](../packages/components/src) with a `*.registry.ts` entry that dispatches on the schema URI.
5. Add a `*.stories.tsx` with the `autodocs` tag.
6. If it is a block, add it to [`partials/content-blocks`](#content-block) (and [`partials/carousel-items`](#carousel-item) if it works as a slide).
7. Run `pnpm hub:import` to push the model to a hub — see [Working with a hub](working-with-a-hub.md).
8. Add it to this page.
