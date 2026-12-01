// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AudiencePicker } from './AudiencePicker'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))

const AUDIENCES = [
  { key: 'vip', name: 'VIP customers' },
  { key: 'new-customer', name: 'New customers' },
]

describe('AudiencePicker', () => {
  afterEach(cleanup)

  beforeEach(() => {
    replace.mockClear()
    window.history.replaceState(null, '', '/visualization?vse=x&content=y')
  })

  it('lists everyone plus each audience, showing the active one', () => {
    render(<AudiencePicker audiences={AUDIENCES} active="vip" />)
    const select = screen.getByRole<HTMLSelectElement>('combobox')
    expect([...select.options].map((o) => o.text)).toEqual([
      'Everyone (default content)',
      'VIP customers',
      'New customers',
    ])
    expect(select.value).toBe('vip')
  })

  it('re-requests the route with ?audience= for a pick, and without it for everyone', () => {
    render(<AudiencePicker audiences={AUDIENCES} />)
    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'new-customer' } })
    expect(replace).toHaveBeenLastCalledWith('/visualization?vse=x&content=y&audience=new-customer')
    window.history.replaceState(null, '', '/visualization?vse=x&content=y&audience=vip')
    fireEvent.change(select, { target: { value: '' } })
    expect(replace).toHaveBeenLastCalledWith('/visualization?vse=x&content=y')
  })

  it('keeps an active key the list does not name, and hints when the list is empty', () => {
    render(<AudiencePicker audiences={[]} active="vip" />)
    expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('vip')
    expect(screen.getByText(/Audiences item/)).toBeTruthy()
  })

  it('says where to add audiences for the commercetools source', () => {
    render(<AudiencePicker audiences={[]} source="commercetools" />)
    expect(screen.getByText(/customer groups a key/)).toBeTruthy()
  })
})
