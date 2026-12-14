// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import {
  applyBrand,
  applyGuidesContainers,
  GUIDES_CONTAINERS_ID,
  isStarterSite,
  resetBrand,
} from './page'

const html = document.documentElement

afterEach(() => {
  delete html.dataset.brand
  delete html.dataset.amplienceStarter
  document.getElementById(GUIDES_CONTAINERS_ID)?.remove()
})

describe('isStarterSite', () => {
  it('is false without the bridge marker', () => {
    expect(isStarterSite(document)).toBe(false)
  })

  it('is true when the bridge marker is present', () => {
    html.dataset.amplienceStarter = '1'
    expect(isStarterSite(document)).toBe(true)
  })
})

describe('applyBrand / resetBrand', () => {
  it('sets data-brand', () => {
    applyBrand('anyafinn')
    expect(html.dataset.brand).toBe('anyafinn')
  })

  it('restores the original brand', () => {
    applyBrand('anyafinn')
    resetBrand('default')
    expect(html.dataset.brand).toBe('default')
  })

  it('removes data-brand when the site had none', () => {
    applyBrand('anyafinn')
    resetBrand(undefined)
    expect(html.hasAttribute('data-brand')).toBe(false)
  })
})

describe('applyGuidesContainers', () => {
  const guideStyles = () => document.querySelectorAll(`#${GUIDES_CONTAINERS_ID}`)

  it('injects the guide style once, however often it is enabled', () => {
    applyGuidesContainers(true)
    applyGuidesContainers(true)
    expect(guideStyles()).toHaveLength(1)
  })

  it('removes the guide style when disabled', () => {
    applyGuidesContainers(true)
    applyGuidesContainers(false)
    expect(guideStyles()).toHaveLength(0)
  })

  it('does nothing when disabling with no style present', () => {
    applyGuidesContainers(false)
    expect(guideStyles()).toHaveLength(0)
  })
})
