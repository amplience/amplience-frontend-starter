/**
 * Per-hub product pickers — which editor a carousel's product field gets, and
 * which product-related types and extensions a hub is seeded with.
 *
 * Driven by the hub's entry in amplience.config.json:
 *
 *   "commercetools": { "projectKey", "clientId", "clientSecret", "region"? }
 *       Seeds the commercetools eComm Toolkit extension with these credentials,
 *       for whichever carousels use it (see `mainPim` and `multiPimDemo`).
 *       The secret reaches editors' browsers (the toolkit calls commercetools
 *       from there), so use an API client that can only read published
 *       products and categories.
 *
 *   "mainPim": "cms" | "commercetools"
 *       The hub's main product source — which picker the product carousel
 *       gets. Same values as a site's PRODUCT_SOURCE. Without it, commercetools
 *       when the hub has commercetools settings, and the CMS otherwise.
 *
 *   "mainAudienceSource": "cms" | "commercetools"
 *       The hub's main audience source (ADR-0029) — whether Audience-based
 *       Content's audiences are picked from commercetools customer groups or
 *       typed as keys. Same values as a site's AUDIENCE_SOURCE. Without it, the
 *       CMS: commercetools also needs `view_customer_groups` on the hub's API
 *       client, so it is never inferred.
 *
 * Every hub is seeded with the Amplience PIM extension: it needs no
 * credentials, because it reads the hub's own Product items as the signed-in
 * editor. It stores SKUs, which is what the `cms` product source reads.
 *
 *   "multiPimDemo": true
 *       Registers the Multi-PIM Product Carousel content type — a demo tool
 *       for hubs whose sites use different product sources. Off by default,
 *       so a real client's hub only ever has the one carousel, and ignored on
 *       a hub with only one PIM available, where it would hold a single list.
 *
 * The multi-PIM *schema* is always seeded (schemas are invisible to editors
 * and the content-blocks palette lists it); only its content type is gated.
 */

export const PRODUCT_CAROUSEL_SCHEMA = 'https://quadratic.amplience.com/v2/content/product-carousel'
export const LINK_SCHEMA = 'https://quadratic.amplience.com/v2/partials/link'
export const MULTI_PIM_PRODUCT_CAROUSEL_SCHEMA =
  'https://quadratic.amplience.com/v2/content/multi-pim-product-carousel'
export const AUDIENCE_CONTENT_SCHEMA = 'https://quadratic.amplience.com/v2/content/audience-content'
export const VISIBILITY_SCHEMA = 'https://quadratic.amplience.com/v2/partials/visibility'

/** The content-type file that only opted-in hubs register. */
export const MULTI_PIM_CONTENT_TYPE_FILE = 'content_multi-pim-product-carousel.json'

/** commercetools' own region default, which Quadratic 1.0's projects use. */
const DEFAULT_REGION = 'europe-west1.gcp'

/**
 * A toolkit product-picker editor, which stores product references as strings.
 * `name` is the extension's: one per product source, defined in extensions/.
 */
const toolkitPicker = (name, type = 'strings') => ({
  name,
  params: {
    label: 'Search by keyword or category',
    view: 'product',
    data: 'product',
    type,
  },
})

/**
 * A toolkit category picker, storing one category as a string. Category URLs use the slug, so the
 * commercetools extension is installed with `categoryIdentifier: "slug"`; Amplience PIM ids already are.
 */
const toolkitCategoryPicker = (name) => ({
  name,
  params: { label: 'Product category', view: 'single', data: 'category', type: 'string' },
})

const toolkitName = (mainPim) =>
  mainPim === 'commercetools' ? 'ecomm-toolkit-commercetools' : 'ecomm-toolkit-amplience'

/** How each product source is named in field titles, matching the multi-PIM carousel's lists. */
const PIM_NAMES = { cms: 'Amplience', commercetools: 'commercetools' }

/** A picker field's title with the source it picks from, e.g. "Products (commercetools)". */
const withSource = (field, mainPim) => ({
  ...field,
  title: `${field.title} (${PIM_NAMES[mainPim]})`,
})

/** Picks commercetools customer groups, storing their keys (the extension's `customerGroupIdentifier`). */
const CUSTOMER_GROUP_PICKER = {
  name: 'ecomm-toolkit-commercetools',
  params: { label: 'Customer groups', view: 'multi', data: 'segment', type: 'string' },
}

/** Stores commercetools product ids. */
const COMMERCETOOLS_PICKER = toolkitPicker('ecomm-toolkit-commercetools')

/** Stores SKUs of Product items authored in Amplience. */
const AMPLIENCE_PICKER = toolkitPicker('ecomm-toolkit-amplience')

/** The product sources a hub can name as its main one — PRODUCT_SOURCE's values. */
export const PRODUCT_SOURCES = ['cms', 'commercetools']

/**
 * The hub's commercetools settings as `${commercetools:…}` token values, or
 * `undefined` when it has none (or an incomplete block — no half-configured
 * picker).
 */
export const commercetoolsSettings = (hubEntry) => {
  const ct = hubEntry?.commercetools
  if (!ct?.projectKey || !ct.clientId || !ct.clientSecret) return undefined
  const region = ct.region || DEFAULT_REGION
  return {
    project: ct.projectKey,
    clientId: ct.clientId,
    clientSecret: ct.clientSecret,
    language: ct.language || 'en',
    authUrl: `https://auth.${region}.commercetools.com/oauth/token`,
    apiUrl: `https://api.${region}.commercetools.com`,
    scope:
      `view_published_products:${ct.projectKey} view_categories:${ct.projectKey}` +
      // Only when asked for: a token requesting a scope its client lacks is refused.
      (hubEntry.mainAudienceSource === 'commercetools'
        ? ` view_customer_groups:${ct.projectKey}`
        : ''),
  }
}

/**
 * The hub's main product source: its `mainPim`, or — when it doesn't name one —
 * commercetools if it has commercetools settings and the CMS otherwise. Throws
 * on a value that isn't a product source, or on commercetools without
 * settings, rather than quietly seeding the other picker.
 */
export const mainPim = (hubEntry) => {
  const hasCommercetools = commercetoolsSettings(hubEntry) !== undefined
  const pim = hubEntry?.mainPim ?? (hasCommercetools ? 'commercetools' : 'cms')
  if (!PRODUCT_SOURCES.includes(pim)) {
    throw new Error(
      `"mainPim": "${pim}" isn't a product source. Use ${PRODUCT_SOURCES.map((p) => `"${p}"`).join(' or ')}.`,
    )
  }
  if (pim === 'commercetools' && !hasCommercetools) {
    throw new Error(
      `"mainPim": "commercetools" needs a complete "commercetools" block for this hub in amplience.config.json.`,
    )
  }
  return pim
}

/**
 * The hub's main audience source: its `mainAudienceSource`, else the CMS.
 * Throws on a value that isn't a source, or on commercetools without settings.
 */
export const mainAudienceSource = (hubEntry) => {
  const source = hubEntry?.mainAudienceSource ?? 'cms'
  if (!PRODUCT_SOURCES.includes(source)) {
    throw new Error(
      `"mainAudienceSource": "${source}" isn't an audience source. Use ${PRODUCT_SOURCES.map((p) => `"${p}"`).join(' or ')}.`,
    )
  }
  if (source === 'commercetools' && commercetoolsSettings(hubEntry) === undefined) {
    throw new Error(
      `"mainAudienceSource": "commercetools" needs a complete "commercetools" block for this hub in amplience.config.json.`,
    )
  }
  return source
}

/** Whether an extension definition needs commercetools settings to resolve. */
export const needsCommercetools = (definitionText) => definitionText.includes('${commercetools:')

/**
 * The product sources this hub can pick from: the CMS always (the Amplience
 * PIM needs no credentials), and commercetools when the hub has its settings.
 */
export const availablePims = (hubEntry) =>
  PRODUCT_SOURCES.filter((pim) => pim === 'cms' || commercetoolsSettings(hubEntry) !== undefined)

/**
 * Whether this hub registers a content-type file. The multi-PIM carousel needs
 * the hub to opt in *and* to have more than one PIM to show lists for.
 */
export const seedsContentType = (file, hubEntry) =>
  file !== MULTI_PIM_CONTENT_TYPE_FILE ||
  (hubEntry?.multiPimDemo === true && availablePims(hubEntry).length > 1)

/**
 * A schema with this hub's product pickers applied. Every picker field's title
 * names the source it picks from. Only these schemas change:
 *
 *   - link: its product and category fields get the main PIM's pickers;
 *   - product carousel: `products` gets the main PIM's picker;
 *   - multi-PIM carousel: its Amplience list gets the Amplience PIM picker, and
 *     its commercetools list the commercetools one — or is removed on a hub
 *     without commercetools, along with the per-source tabs, which would
 *     otherwise hold a single list;
 *   - audience-based content and the visibility partial: with commercetools as
 *     the main audience source, each override's audiences, and the audience
 *     visibility rule's, get the customer-group picker (otherwise they stay
 *     typed keys).
 *
 * Every other schema is returned unchanged.
 */
export const withProductPickers = (
  schema,
  { mainPim, commercetools, mainAudienceSource = 'cms' },
) => {
  if (schema?.$id === AUDIENCE_CONTENT_SCHEMA && mainAudienceSource === 'commercetools') {
    const overrides = schema.properties.audienceOverrides
    const audiences = {
      ...overrides.items.properties.audiences,
      title: 'Audiences (commercetools)',
      'ui:extension': CUSTOMER_GROUP_PICKER,
    }
    const items = {
      ...overrides.items,
      properties: { ...overrides.items.properties, audiences },
    }
    const audienceOverrides = { ...overrides, items }
    return { ...schema, properties: { ...schema.properties, audienceOverrides } }
  }
  if (schema?.$id === VISIBILITY_SCHEMA && mainAudienceSource === 'commercetools') {
    // The list sits in the rule's `then`, so it only appears once a rule is chosen.
    const rule = schema.definitions.audiences
    const audiences = {
      ...rule.then.properties.audiences,
      title: 'Audiences (commercetools)',
      'ui:extension': CUSTOMER_GROUP_PICKER,
    }
    const then = { ...rule.then, properties: { ...rule.then.properties, audiences } }
    const definitions = { ...schema.definitions, audiences: { ...rule, then } }
    return { ...schema, definitions }
  }
  if (schema?.$id === LINK_SCHEMA) {
    const name = toolkitName(mainPim)
    const extensions = {
      product: toolkitPicker(name, 'string'),
      category: toolkitCategoryPicker(name),
    }
    const oneOf = schema.oneOf.map((option) => {
      const field = Object.keys(extensions).find((key) => key in option.properties)
      if (field === undefined) return option
      const picked = {
        ...withSource(option.properties[field], mainPim),
        'ui:extension': extensions[field],
      }
      return { ...option, properties: { ...option.properties, [field]: picked } }
    })
    return { ...schema, oneOf }
  }
  if (schema?.$id === PRODUCT_CAROUSEL_SCHEMA) {
    const picker = mainPim === 'commercetools' ? COMMERCETOOLS_PICKER : AMPLIENCE_PICKER
    const products = { ...withSource(schema.properties.products, mainPim), 'ui:extension': picker }
    return { ...schema, properties: { ...schema.properties, products } }
  }
  if (schema?.$id === MULTI_PIM_PRODUCT_CAROUSEL_SCHEMA) {
    const { 'ui:component': tabs, ...field } = schema.properties.products
    const lists = {
      ...field.properties,
      cms: { ...field.properties.cms, 'ui:extension': AMPLIENCE_PICKER },
    }
    if (commercetools) {
      lists.commercetools = { ...lists.commercetools, 'ui:extension': COMMERCETOOLS_PICKER }
      const products = { ...field, 'ui:component': tabs, properties: lists }
      return { ...schema, properties: { ...schema.properties, products } }
    }
    // One list left, so no tabs: just the Amplience list.
    delete lists.commercetools
    const products = { ...field, properties: lists }
    return { ...schema, properties: { ...schema.properties, products } }
  }
  return schema
}
