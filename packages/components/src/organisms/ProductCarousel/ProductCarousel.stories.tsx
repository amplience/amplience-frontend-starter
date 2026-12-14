import type { Meta, StoryObj } from '@storybook/react'

import { storyResolvedProducts as products } from '../../fixtures/products'
import { ProductCarousel } from './ProductCarousel'

const meta = {
  title: 'Organisms/ProductCarousel',
  component: ProductCarousel,
  tags: ['autodocs'],
  parameters: {
    controls: { disable: true },
    layout: 'fullscreen',
  },
} satisfies Meta<typeof ProductCarousel>

export default meta
type Story = StoryObj<typeof ProductCarousel>

export const Playground: Story = {
  parameters: { controls: { disable: false } },
  args: { products, locale: 'en-GB' },
}

export const Peek: Story = {
  name: 'Mobile peek — 1.2 slides',
  args: { products, locale: 'en-GB', slidesMobile: 1.2, slidesTablet: 2, slidesDesktop: 3 },
}

export const FewProducts: Story = {
  name: 'Fewer products than slides — no dead controls',
  args: { products: products.slice(0, 2), locale: 'en-GB', slidesDesktop: 4 },
}

export const SingleProduct: Story = {
  name: 'One product',
  args: { products: products.slice(0, 1), locale: 'en-GB' },
}

export const Empty: Story = {
  name: 'No products — renders nothing',
  args: { products: [] },
}
