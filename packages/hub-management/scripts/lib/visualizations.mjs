/**
 * Per-site visualizations for content types, injected at import time from the
 * hub's `webApps` in amplience.config.json.
 */
import { webAppLabel } from './preview-apps.mjs'

/** Whether a site takes part in visualizations — opted out with `visualization: false`. */
export const inVisualizer = (site) => site.visualization !== false

/**
 * The site that backs card thumbnails, among the sites in the visualizer: the
 * one flagged `thumbnail`, else the first. A hand-edited config with several
 * flags resolves to the first of them.
 */
export const thumbnailSite = (webApps) => {
  const sites = webApps.filter(inVisualizer)
  return sites.find((site) => site.thumbnail) ?? sites[0]
}

/**
 * A copy of a content-type definition with the hub's sites wired in: the
 * thumbnail site backs the card thumbnail, and — for types that preview on the
 * web, i.e. list `Web (localhost)` — one `Web (…)` visualization per site goes
 * just ahead of it, with the thumbnail site as the default. Site Components
 * types (repository `sitestructure`) aren't page content, so they get no card
 * thumbnail. Sites opted out of the visualizer are left out altogether. With no
 * sites, the definition is left as is. URLs are expected without a trailing slash.
 */
export const withWebAppVisualizations = (contentType, allWebApps) => {
  const data = JSON.parse(JSON.stringify(contentType))
  const webApps = allWebApps.filter(inVisualizer)
  const thumb = thumbnailSite(webApps)
  if (thumb === undefined) return data

  if (!data.repositories?.includes('sitestructure')) {
    const cards = ((data.settings ??= {}).cards ??= [])
    cards[0] = {
      ...cards[0],
      templatedUri: `${thumb.url}/visualization?vse={{vse.domain}}&content={{content.sys.id}}&isThumbnail=true`,
    }
  }

  const visualizations = data.settings?.visualizations ?? []
  const localhostIdx = visualizations.findIndex((v) => v.label === 'Web (localhost)')
  if (localhostIdx >= 0) {
    for (const v of visualizations) v.default = false
    visualizations.splice(
      localhostIdx,
      0,
      ...webApps.map((site) => ({
        label: webAppLabel(site),
        templatedUri: `${site.url}/visualization?vse={{vse.domain}}&content={{content.sys.id}}`,
        default: site === thumb,
      })),
    )
  }
  return data
}
