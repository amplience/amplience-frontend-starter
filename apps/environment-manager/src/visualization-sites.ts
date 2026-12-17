import type { WebApp } from './types.js'

/**
 * What a hub's content-type visualizations are built from, as one comparable
 * string: the sites in the visualizer, in order, by label and URL, and which
 * one backs thumbnails (flagged, else the first). Mirrors `hub:import`'s
 * withWebAppVisualizations, so it changes exactly when a types sync would.
 */
export const visualizationSignature = (webApps: readonly WebApp[]) => {
  const sites = webApps.filter((site) => site.visualization !== false)
  const thumb = sites.find((site) => site.thumbnail) ?? sites[0]
  return JSON.stringify(sites.map((site) => [site.label, site.url, site === thumb]))
}
