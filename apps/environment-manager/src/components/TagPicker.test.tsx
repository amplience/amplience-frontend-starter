// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TagPicker } from './TagPicker.js'

afterEach(cleanup)

const option = (value: string) => ({ value, label: value })

function setup(selected: string[] = []) {
  const onAdd = vi.fn()
  const onRemove = vi.fn()
  render(
    <TagPicker
      id="picker"
      options={['hero', 'hero.title', 'media'].map(option)}
      selected={selected.map(option)}
      onAdd={onAdd}
      onRemove={onRemove}
    />,
  )
  return { input: screen.getByRole('combobox'), onAdd, onRemove }
}

describe('TagPicker', () => {
  it('shows no list until the field is focused', () => {
    const { input } = setup()
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.focus(input)
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('narrows the list as you type, and adds the clicked option', () => {
    const { input, onAdd } = setup()
    fireEvent.change(input, { target: { value: 'tit' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['hero.title'])
    fireEvent.click(screen.getByRole('option', { name: 'hero.title' }))
    expect(onAdd).toHaveBeenCalledWith('hero.title')
    expect(input).toHaveProperty('value', '')
  })

  it('adds with the keyboard', () => {
    const { input, onAdd } = setup()
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onAdd).toHaveBeenCalledWith('hero.title')
  })

  it('removes a tag by its button, or the last one with Backspace in an empty field', () => {
    const { input, onRemove } = setup(['hero', 'media'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove hero' }))
    expect(onRemove).toHaveBeenCalledWith('hero')
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onRemove).toHaveBeenLastCalledWith('media')
  })

  it('closes on Escape without letting it reach the form', () => {
    const { input } = setup()
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(outer).not.toHaveBeenCalled()
    window.removeEventListener('keydown', outer)
  })
})
