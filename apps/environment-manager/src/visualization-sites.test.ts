import { describe, expect, it } from 'vitest'

import type { WebApp } from './types.js'
import { visualizationSignature } from './visualization-sites.js'

const site = (label: string, over: Partial<WebApp> = {}): WebApp => ({
  label,
  url: `https://${label}.example.com`,
  brand: 'base',
  name: label,
  ...over,
})
const sites = [site('uk'), site('fr')]
const changes = (after: WebApp[]) => visualizationSignature(after) !== visualizationSignature(sites)

describe('visualizationSignature', () => {
  it('changes with a label, URL, order, or a site added or removed', () => {
    expect(changes([site('uk', { label: 'gb' }), site('fr')])).toBe(true)
    expect(changes([site('uk', { url: 'https://new.example.com' }), site('fr')])).toBe(true)
    expect(changes([site('fr'), site('uk')])).toBe(true)
    expect(changes([...sites, site('de')])).toBe(true)
    expect(changes([site('uk')])).toBe(true)
  })

  it('changes with the visualizer and thumbnail checkboxes', () => {
    expect(changes([site('uk'), site('fr', { visualization: false })])).toBe(true)
    expect(changes([site('uk'), site('fr', { thumbnail: true })])).toBe(true)
  })

  it("ignores what visualizations don't use, and flagging the site that was already the thumbnail", () => {
    expect(changes([site('uk', { brand: 'other', vercelProjectName: 'p' }), site('fr')])).toBe(
      false,
    )
    expect(changes([site('uk', { thumbnail: true }), site('fr')])).toBe(false)
  })
})
