import type { Meta, StoryObj } from '@storybook/react'

import { AccordionBlock } from './AccordionBlock'

const meta = {
  title: 'Organisms/AccordionBlock',
  component: AccordionBlock,
  tags: ['autodocs'],
  argTypes: {
    maxWidth: { control: 'radio', options: ['narrow', 'default', 'wide', 'none'] },
    backgroundColor: {
      control: 'select',
      options: ['light', 'white', 'dark', 'black', 'primary', 'secondary', 'tertiary'],
    },
    gutter: { control: 'boolean' },
    bare: { control: 'boolean' },
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AccordionBlock>

export default meta
type Story = StoryObj<typeof AccordionBlock>

const items = [
  { title: 'How does delivery work?', content: 'See our [delivery information](/delivery).' },
  {
    title: 'Can I return an item?',
    content: 'Yes. Please see our **returns policy** for details.',
  },
  { title: 'Need more help?', content: 'Contact our team and we will be happy to help.' },
]

export const Default: Story = {
  args: { items, sectionHeader: { title: 'Frequently asked questions' }, gutter: true },
}

export const Narrow: Story = {
  args: { items, maxWidth: 'narrow', gutter: true, backgroundColor: 'light' },
}

export const Bare: Story = {
  args: { items, sectionHeader: { title: 'Help' }, bare: true },
}
