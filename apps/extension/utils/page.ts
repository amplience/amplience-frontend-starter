// DOM helpers the content script applies to the page. Kept separate so they can be unit-tested.

export const GUIDES_CONTAINERS_ID = 'ql-guides-containers'

const GUIDES_CONTAINERS_CSS = [
  '[class^="Container-module"] {',
  '  --ql-guide: transparent;',
  '  box-shadow: -1px 0 0 0 var(--ql-guide), 1px 0 0 0 var(--ql-guide);',
  '}',
  '[class^="Container-module"][data-max-width="narrow"]  { --ql-guide: red; }',
  '[class^="Container-module"][data-max-width="default"] { --ql-guide: orange; }',
  '[class^="Container-module"][data-max-width="wide"]    { --ql-guide: green; }',
  '[class^="Container-module"][data-max-width="none"]    { --ql-guide: blue; }',
  '[class^="Container-module"][data-gutter] {',
  '  box-shadow:',
  '    -1px 0 0 0 var(--ql-guide),',
  '     1px 0 0 0 var(--ql-guide),',
  '    inset var(--site-gutter) 0 0 0 rgb(255 0 255 / 0.12),',
  '    inset calc(-1 * var(--site-gutter)) 0 0 0 rgb(255 0 255 / 0.12);',
  '}',
].join('\n')

/** True when the page carries the Frontend Starter bridge marker (published by QL-84). */
export function isStarterSite(doc: Document): boolean {
  return doc.documentElement.dataset.amplienceStarter != null
}

// INTERIM (QL-84): replace the direct data-brand write with bridge brand:set.
export function applyBrand(brand: string): void {
  document.documentElement.dataset.brand = brand
}

/** Restores data-brand to the value the site rendered, or removes it if there was none. */
export function resetBrand(originalBrand: string | undefined): void {
  if (originalBrand != null) {
    document.documentElement.dataset.brand = originalBrand
  } else {
    delete document.documentElement.dataset.brand
  }
}

export function applyGuidesContainers(enabled: boolean): void {
  const existing = document.getElementById(GUIDES_CONTAINERS_ID)
  if (enabled && existing == null) {
    const style = document.createElement('style')
    style.id = GUIDES_CONTAINERS_ID
    style.textContent = GUIDES_CONTAINERS_CSS
    document.head.appendChild(style)
  } else if (!enabled && existing != null) {
    existing.remove()
  }
}
