/**
 * Schema manifest — every content-type schema in this package, keyed by
 * schema ID, with its dc-cli validation level.
 *
 * One list, three consumers: the fixture-validation test (every fixture body
 * must validate against its schema), the INTERIM dc-cli import scripts, and
 * eventually the automation CLI's `schemas push` (QL-58) — all walk this
 * manifest rather than globbing the filesystem, so a schema that exists on
 * disk but isn't listed here is loudly absent everywhere at once.
 *
 * The JSON files live in the layout dc-cli imports directly:
 * `content-type-schemas/<name>.json` is the registration wrapper (schemaId +
 * validation level + relative body path) and
 * `content-type-schemas/schemas/<name>.json` is the JSON Schema body.
 */

import contentAccordionBlock from '../content-type-schemas/schemas/content_accordion-block.json'
import contentAnnouncementBar from '../content-type-schemas/schemas/content_announcement-bar.json'
import contentAudienceContent from '../content-type-schemas/schemas/content_audience-content.json'
import contentBlogArticle from '../content-type-schemas/schemas/content_blog-article.json'
import contentCarousel from '../content-type-schemas/schemas/content_carousel.json'
import contentColumns from '../content-type-schemas/schemas/content_columns.json'
import contentFooterRow from '../content-type-schemas/schemas/content_footer-row.json'
import contentFooter from '../content-type-schemas/schemas/content_footer.json'
import contentGrid from '../content-type-schemas/schemas/content_grid.json'
import contentHeaderGroup from '../content-type-schemas/schemas/content_header-group.json'
import contentHeaderRow from '../content-type-schemas/schemas/content_header-row.json'
import contentHeader from '../content-type-schemas/schemas/content_header.json'
import contentHero from '../content-type-schemas/schemas/content_hero.json'
import contentHierarchyMenuItem from '../content-type-schemas/schemas/content_hierarchy-menu-item.json'
import contentHierarchyMenu from '../content-type-schemas/schemas/content_hierarchy-menu.json'
import contentIconButton from '../content-type-schemas/schemas/content_icon-button.json'
import contentLocaleContent from '../content-type-schemas/schemas/content_locale-content.json'
import contentLocaleSelector from '../content-type-schemas/schemas/content_locale-selector.json'
import contentLogo from '../content-type-schemas/schemas/content_logo.json'
import contentMarkdownBlock from '../content-type-schemas/schemas/content_markdown-block.json'
import contentMediaCard from '../content-type-schemas/schemas/content_media-card.json'
import contentMedia from '../content-type-schemas/schemas/content_media.json'
import contentMenuItem from '../content-type-schemas/schemas/content_menu-item.json'
import contentMenuToggleButton from '../content-type-schemas/schemas/content_menu-toggle-button.json'
import contentMenu from '../content-type-schemas/schemas/content_menu.json'
import contentMultiPimProductCarousel from '../content-type-schemas/schemas/content_multi-pim-product-carousel.json'
import contentPage from '../content-type-schemas/schemas/content_page.json'
import contentProductCarousel from '../content-type-schemas/schemas/content_product-carousel.json'
import contentProduct from '../content-type-schemas/schemas/content_product.json'
import partialsBlockCss from '../content-type-schemas/schemas/partials_block-css.json'
import partialsCarouselItems from '../content-type-schemas/schemas/partials_carousel-items.json'
import partialsCarouselOptions from '../content-type-schemas/schemas/partials_carousel-options.json'
import partialsColour from '../content-type-schemas/schemas/partials_colour.json'
import partialsContainer from '../content-type-schemas/schemas/partials_container.json'
import partialsContentBlocks from '../content-type-schemas/schemas/partials_content-blocks.json'
import partialsCta from '../content-type-schemas/schemas/partials_cta.json'
import partialsIcon from '../content-type-schemas/schemas/partials_icon.json'
import partialsLink from '../content-type-schemas/schemas/partials_link.json'
import partialsMedia from '../content-type-schemas/schemas/partials_media.json'
import partialsRichMedia from '../content-type-schemas/schemas/partials_rich-media.json'
import partialsSectionHeader from '../content-type-schemas/schemas/partials_section-header.json'
import partialsSeo from '../content-type-schemas/schemas/partials_seo.json'
import partialsVisibility from '../content-type-schemas/schemas/partials_visibility.json'
import sitestructureAudiences from '../content-type-schemas/schemas/sitestructure_audiences.json'
import sitestructureCustomCss from '../content-type-schemas/schemas/sitestructure_custom-css.json'
import slotsSlot from '../content-type-schemas/schemas/slots_slot.json'

/**
 * dc-cli validation levels. CONTENT_TYPE and SLOT schemas become content
 * types; PARTIAL schemas exist only to be `$ref`'d by the others.
 */
export type SchemaValidationLevel = 'CONTENT_TYPE' | 'SLOT' | 'PARTIAL'

/** One entry per schema file the package carries. */
export type SchemaManifestEntry = {
  /** The schema's `$id` — also the URI content bodies dispatch on. */
  readonly schemaId: string
  /** The parsed JSON Schema body. */
  readonly schema: Record<string, unknown>
  /** How dc-cli registers it. */
  readonly validationLevel: SchemaValidationLevel
}

const entry = (
  schema: Record<string, unknown>,
  validationLevel: SchemaValidationLevel,
): SchemaManifestEntry => ({
  schemaId: schema.$id as string,
  schema,
  validationLevel,
})

/** Every schema in the package, partials included. */
export const schemaManifest: readonly SchemaManifestEntry[] = [
  entry(partialsMedia, 'PARTIAL'),
  entry(partialsRichMedia, 'PARTIAL'),
  entry(partialsLink, 'PARTIAL'),
  entry(partialsCta, 'PARTIAL'),
  entry(partialsContentBlocks, 'PARTIAL'),
  entry(partialsCarouselItems, 'PARTIAL'),
  entry(partialsCarouselOptions, 'PARTIAL'),
  entry(partialsColour, 'PARTIAL'),
  entry(partialsContainer, 'PARTIAL'),
  entry(partialsSectionHeader, 'PARTIAL'),
  entry(partialsIcon, 'PARTIAL'),
  entry(partialsBlockCss, 'PARTIAL'),
  entry(partialsSeo, 'PARTIAL'),
  entry(partialsVisibility, 'PARTIAL'),
  entry(contentPage, 'CONTENT_TYPE'),
  entry(contentBlogArticle, 'CONTENT_TYPE'),
  entry(contentProduct, 'CONTENT_TYPE'),
  entry(contentHero, 'CONTENT_TYPE'),
  entry(contentAccordionBlock, 'CONTENT_TYPE'),
  entry(contentMarkdownBlock, 'CONTENT_TYPE'),
  entry(contentLocaleContent, 'CONTENT_TYPE'),
  entry(contentAudienceContent, 'CONTENT_TYPE'),
  entry(contentColumns, 'CONTENT_TYPE'),
  entry(contentGrid, 'CONTENT_TYPE'),
  entry(contentCarousel, 'CONTENT_TYPE'),
  entry(contentProductCarousel, 'CONTENT_TYPE'),
  entry(contentMultiPimProductCarousel, 'CONTENT_TYPE'),
  entry(contentMediaCard, 'CONTENT_TYPE'),
  entry(contentMedia, 'CONTENT_TYPE'),
  entry(slotsSlot, 'SLOT'),
  entry(contentAnnouncementBar, 'CONTENT_TYPE'),
  entry(contentHeader, 'CONTENT_TYPE'),
  entry(contentHeaderRow, 'CONTENT_TYPE'),
  entry(contentHeaderGroup, 'CONTENT_TYPE'),
  entry(contentLogo, 'CONTENT_TYPE'),
  entry(contentIconButton, 'CONTENT_TYPE'),
  entry(contentMenuToggleButton, 'CONTENT_TYPE'),
  entry(contentLocaleSelector, 'CONTENT_TYPE'),
  entry(contentMenu, 'CONTENT_TYPE'),
  entry(contentMenuItem, 'CONTENT_TYPE'),
  entry(contentHierarchyMenu, 'CONTENT_TYPE'),
  entry(contentHierarchyMenuItem, 'CONTENT_TYPE'),
  entry(contentFooter, 'CONTENT_TYPE'),
  entry(contentFooterRow, 'CONTENT_TYPE'),
  entry(sitestructureCustomCss, 'CONTENT_TYPE'),
  entry(sitestructureAudiences, 'CONTENT_TYPE'),
]

/** Manifest entries that register as content types (CONTENT_TYPE + SLOT). */
export const contentTypeSchemas: readonly SchemaManifestEntry[] = schemaManifest.filter(
  (e) => e.validationLevel !== 'PARTIAL',
)

/** Look up a manifest entry by schema ID. */
export const findSchema = (schemaId: string): SchemaManifestEntry | undefined =>
  schemaManifest.find((e) => e.schemaId === schemaId)
