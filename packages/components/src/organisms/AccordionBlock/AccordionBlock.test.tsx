// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AccordionBlock } from './AccordionBlock'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.ComponentPropsWithoutRef<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

afterEach(cleanup)

const items = [
  { title: 'Delivery', content: 'Read **more** about [delivery](/delivery).' },
  { title: 'Returns', content: 'Returns are accepted.' },
]

describe('AccordionBlock', () => {
  it('renders independent, initially closed native disclosures with decorative icons', () => {
    const { container } = render(<AccordionBlock items={items} />)
    const details = container.querySelectorAll('details')

    expect(details).toHaveLength(2)
    for (const [index, detail] of Array.from(details).entries()) {
      expect(detail.open).toBe(false)
      expect(detail.hasAttribute('name')).toBe(false)
      expect(detail.firstElementChild?.tagName).toBe('SUMMARY')
      expect(detail.querySelector('summary')?.textContent).toBe(items[index]?.title)
      expect(detail.querySelector('.Icon')?.getAttribute('aria-hidden')).toBe('true')
    }

    // Native details owns its state; setting open models the browser, not a React handler.
    const [first, second] = details
    if (!first || !second) throw new Error('Expected two disclosure elements')
    first.open = true
    second.open = true
    expect(first.open).toBe(true)
    expect(second.open).toBe(true)
  })

  it('renders markdown and localizes internal links', () => {
    const { container } = render(<AccordionBlock items={items} localeBasePath="/fr-fr" />)
    const first = container.querySelector('details')
    if (!first) throw new Error('Expected a disclosure element')

    expect(within(first).getByText('more').tagName).toBe('STRONG')
    expect(
      within(first).getByRole('link', { name: 'delivery', hidden: true }).getAttribute('href'),
    ).toBe('/fr-fr/delivery')
  })

  it('renders section heading and layout settings in normal mode', () => {
    const { container } = render(
      <AccordionBlock
        items={items}
        sectionHeader={{ title: 'Help', description: 'Useful information' }}
        maxWidth="narrow"
        gutter
        verticalPadding={24}
        backgroundColor="light"
        className="custom-accordion"
      />,
    )
    const section = container.querySelector('section')
    expect(section?.classList.contains('AccordionBlock')).toBe(true)
    expect(section?.classList.contains('custom-accordion')).toBe(true)
    expect(section?.getAttribute('data-background-color')).toBe('light')
    expect(section?.getAttribute('style')).toContain('--accordion-block-padding-y: 24px')
    expect(section?.querySelector('[data-max-width="narrow"][data-gutter="true"]')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Help' })).toBeTruthy()
    expect(screen.getByText('Useful information')).toBeTruthy()
  })

  it('preserves the class hook, custom class, heading and items in bare mode', () => {
    const { container } = render(
      <AccordionBlock
        items={items}
        sectionHeader={{ title: 'Help' }}
        verticalPadding={24}
        className="custom-accordion"
        bare
      />,
    )
    expect(container.querySelector('section')).toBeNull()
    expect(container.querySelector('.Container')).toBeNull()
    expect(container.firstElementChild?.classList.contains('AccordionBlock')).toBe(true)
    expect(container.firstElementChild?.classList.contains('custom-accordion')).toBe(true)
    expect(container.firstElementChild?.getAttribute('style')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Help' })).toBeTruthy()
    expect(container.querySelectorAll('details')).toHaveLength(2)
  })

  it('renders an empty items array without errors', () => {
    const { container } = render(<AccordionBlock items={[]} />)
    expect(container.querySelectorAll('details')).toHaveLength(0)
  })
})
