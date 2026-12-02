// @vitest-environment jsdom
//
// VisualizationClient tests (QL-93).
//
// Four axes:
//   1. Initial render — the component renders initialModel straight away,
//      matching the server-rendered output the editor sees before any form
//      interaction.
//   2. Listener lifecycle — init() is called on mount, the returned
//      unsubscribe function is called on unmount; form.changed() receives
//      the correct SDK options ({ format: 'inlined', depth: 'all' }).
//   3. Live update / fallback — the component re-renders when form.changed
//      fires; gracefully keeps the initial model when init() rejects.
//
//   4. Locale sync — the pane follows the host's locale picker by re-requesting
//      the route with `?locale=`, and leaves the URL alone when they agree.
//
// dc-visualization-sdk is mocked throughout so tests run without a real
// content-form iframe. Each test configures the mock to the shape it needs.
//
// Patterns used:
//   render() — @testing-library/react wraps it in act() automatically.
//   waitFor() — polls until async effects (init(), subscription) have settled.
//   act()     — synchronous wrapper for state-triggering calls (_fire, unmount).

import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { init } from 'dc-visualization-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { VisualizationClient } from './VisualizationClient'

// ---------------------------------------------------------------------------
// dc-visualization-sdk mock
//
// vi.mock is hoisted by Vitest; the static import below receives the mock.
// ---------------------------------------------------------------------------

vi.mock('dc-visualization-sdk', () => ({
  init: vi.fn(),
}))

const mockInit = init as ReturnType<typeof vi.fn>

// The pane re-requests the route through the app router, which isn't mounted
// under jsdom — stand in a spy so tests can assert on the navigation. One
// router object for every render, as in Next, where `useRouter()` is stable.
const { mockRouter } = vi.hoisted(() => ({ mockRouter: { replace: vi.fn() } }))
const mockReplace = mockRouter.replace
vi.mock('next/navigation', () => ({ useRouter: () => mockRouter }))

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Minimal valid hero body — satisfies the hero schema's validate() guard. */
const HERO_MODEL = {
  _meta: {
    name: 'Home — hero',
    schema: 'https://quadratic.amplience.com/v2/content/hero',
    deliveryId: 'a1b2c3d4-0001-4000-8000-000000000003',
  },
  title: 'Build composable sites.',
  image: {
    src: 'https://picsum.photos/seed/ql-hero/1200/600',
    alt: 'Hero image',
    width: 1200,
    height: 600,
  },
}

/**
 * CDv2Response-wrapped hero — what sdk.form.changed delivers.
 * The SDK wraps the content body in { content: body } (CDv2Response shape);
 * the component unwraps it so the renderer gets the same { _meta, ...fields }
 * it would receive from the server's getById() call.
 */
const UPDATED_HERO_SDK_MODEL = {
  content: {
    ...HERO_MODEL,
    title: 'Updated title from live form.',
  },
}

/**
 * CDv2Response-wrapped unresolved content-link stub.
 * What the SDK emits when a cross-item reference can't be inlined
 * (e.g., references an unpublished item).
 */
const STUB_SDK_MODEL = {
  content: {
    _id: 'aaaaaaaa-bbbb-cccc-dddd-000000000001',
    contentType: 'https://quadratic.amplience.com/v2/content/hero',
  },
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a mock SDK object. `_fire(model)` simulates the content-form pushing
 * a new model; `_opts()` returns the options form.changed was called with;
 * `_unsubscribe` is the spy the component should call on unmount.
 */
const makeMockSdk = (hostLocale: string | null = null) => {
  const unsubscribe = vi.fn()
  const unsubscribeLocale = vi.fn()
  let capturedCb: ((model: unknown) => void) | undefined
  let capturedOpts: unknown
  let capturedLocaleCb: ((locale: string | null) => void) | undefined

  return {
    form: {
      changed: vi.fn((cb: (model: unknown) => void, opts: unknown) => {
        capturedCb = cb
        capturedOpts = opts
        return unsubscribe
      }),
    },
    locale: {
      get: vi.fn(() => Promise.resolve(hostLocale)),
      changed: vi.fn((cb: (locale: string | null) => void) => {
        capturedLocaleCb = cb
        return unsubscribeLocale
      }),
    },
    _fire: (model: unknown) => capturedCb?.(model),
    _fireLocale: (locale: string | null) => capturedLocaleCb?.(locale),
    _unsubscribeLocale: unsubscribeLocale,
    _opts: () => capturedOpts,
    _unsubscribe: unsubscribe,
  }
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

// ---------------------------------------------------------------------------
// 1. Initial render
// ---------------------------------------------------------------------------

describe('VisualizationClient — initial render', () => {
  beforeEach(() => {
    mockInit.mockResolvedValue(makeMockSdk())
  })

  it('renders the initial model immediately', () => {
    render(<VisualizationClient initialModel={HERO_MODEL} />)
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toContain('Build composable sites.')
  })

  it('does not crash with a loadPriority tier set', () => {
    render(<VisualizationClient initialModel={HERO_MODEL} loadPriority="lcp" />)
    expect(screen.getByRole('heading', { level: 1 })).not.toBeNull()
  })

  it('renders a failure card for an unresolved content-link stub as initialModel', () => {
    // initialModel comes from the server (not CDv2-wrapped). The renderer's
    // existing stub path produces a failure card rather than throwing.
    const stub = {
      _id: 'aaaaaaaa-bbbb-cccc-dddd-000000000001',
      contentType: 'https://quadratic.amplience.com/v2/content/hero',
    }
    render(<VisualizationClient initialModel={stub} />)
    expect(document.querySelector('[data-renderer-failure]')).not.toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 2. Listener lifecycle
// ---------------------------------------------------------------------------

describe('VisualizationClient — audiences', () => {
  beforeEach(() => {
    mockInit.mockResolvedValue(makeMockSdk())
  })

  const AUDIENCE_MODEL = {
    _meta: { schema: 'https://quadratic.amplience.com/v2/content/audience-content' },
    defaultContent: [HERO_MODEL],
    audienceOverrides: [{ audiences: ['vip'], content: [{ ...HERO_MODEL, title: 'VIP hero.' }] }],
  }

  it("renders the variant for the pane's audiences, else the default", () => {
    render(<VisualizationClient initialModel={AUDIENCE_MODEL} audiences={['vip']} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('VIP hero.')
    cleanup()
    render(<VisualizationClient initialModel={AUDIENCE_MODEL} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Build composable sites.',
    )
  })
})

describe('VisualizationClient — listener lifecycle', () => {
  it('calls init() on mount', async () => {
    mockInit.mockResolvedValue(makeMockSdk())
    render(<VisualizationClient initialModel={HERO_MODEL} />)
    await waitFor(() => {
      expect(mockInit).toHaveBeenCalledOnce()
    })
  })

  it('subscribes with { format: inlined, depth: all }', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} />)
    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })

    expect(sdk._opts()).toEqual({ format: 'inlined', depth: 'all' })
  })

  it('calls unsubscribe on unmount', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    const { unmount } = render(<VisualizationClient initialModel={HERO_MODEL} />)

    // Wait for the subscription to be established before unmounting.
    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })

    expect(sdk._unsubscribe).not.toHaveBeenCalled()
    act(() => {
      unmount()
    })
    expect(sdk._unsubscribe).toHaveBeenCalledOnce()
    expect(sdk._unsubscribeLocale).toHaveBeenCalledOnce()
  })

  it('does not throw on unmount when init() rejected before subscribe', async () => {
    // unsubscribe is never set when init rejects — unmount must not throw.
    mockInit.mockRejectedValue(new Error('not in form'))

    const { unmount } = render(<VisualizationClient initialModel={HERO_MODEL} />)

    // Wait for the rejected promise to settle.
    await waitFor(() => {
      expect(mockInit).toHaveBeenCalledOnce()
    })

    expect(() => {
      act(() => {
        unmount()
      })
    }).not.toThrow()
  })
})

// ---------------------------------------------------------------------------
// 3. Live updates and fallback
// ---------------------------------------------------------------------------

describe('VisualizationClient — live updates', () => {
  it('re-renders with the pushed model when form.changed fires', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} />)

    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Build composable sites.',
    )

    act(() => {
      sdk._fire(UPDATED_HERO_SDK_MODEL)
    })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Updated title from live form.',
    )
  })

  it('keeps the initial model when init() rejects (standalone / fallback path)', async () => {
    mockInit.mockRejectedValue(new Error('not embedded in content form'))

    render(<VisualizationClient initialModel={HERO_MODEL} />)

    await waitFor(() => {
      expect(mockInit).toHaveBeenCalledOnce()
    })

    // Still shows initial content — no blank, no crash.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Build composable sites.',
    )
  })

  // WORKAROUND test — remove alongside isEmptyHostPush in VisualizationClient.tsx.
  it('ignores an empty push from the host and keeps the last good model', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} />)
    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })

    // What the unified app pushes before its form has loaded.
    act(() => {
      sdk._fire({ content: { _meta: { deliveryId: HERO_MODEL._meta.deliveryId } } })
    })

    expect(document.querySelector('[data-renderer-failure]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Build composable sites.',
    )

    // The real model that follows still renders.
    act(() => {
      sdk._fire(UPDATED_HERO_SDK_MODEL)
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Updated title from live form.',
    )
  })

  it('renders a stub failure card for an unresolvable cross-item reference', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} />)

    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })

    // Form pushes a CDv2Response whose .content is an unresolved stub.
    act(() => {
      sdk._fire(STUB_SDK_MODEL)
    })

    expect(document.querySelector('[data-renderer-failure]')).not.toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 4. Locale sync
// ---------------------------------------------------------------------------

describe('VisualizationClient — locale sync with the host picker', () => {
  it("re-requests the route in the host's locale when it differs from the pane's", async () => {
    mockInit.mockResolvedValue(makeMockSdk('fr-FR'))
    window.history.replaceState(null, '', '/visualization?vse=a.com&content=abc')

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="en-US" />)

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/visualization?vse=a.com&content=abc&locale=fr-fr')
    })
  })

  it('follows the host when its picker changes after load', async () => {
    const sdk = makeMockSdk('en-US')
    mockInit.mockResolvedValue(sdk)
    window.history.replaceState(null, '', '/visualization?vse=a.com&content=abc')

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="en-US" />)
    await waitFor(() => {
      expect(sdk.locale.changed).toHaveBeenCalledOnce()
    })
    expect(mockReplace).not.toHaveBeenCalled()

    act(() => {
      sdk._fireLocale('de-DE')
    })

    expect(mockReplace).toHaveBeenCalledWith('/visualization?vse=a.com&content=abc&locale=de-de')
  })

  it('replaces a stale ?locale= rather than appending a second one', async () => {
    mockInit.mockResolvedValue(makeMockSdk('fr-FR'))
    window.history.replaceState(null, '', '/visualization?vse=a.com&locale=en-us&content=abc')

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="en-US" />)

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/visualization?vse=a.com&locale=fr-fr&content=abc')
    })
  })

  it('leaves the URL alone when the host and the pane agree, whatever the casing', async () => {
    const sdk = makeMockSdk('fr-FR')
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="fr-fr" />)

    await waitFor(() => {
      expect(sdk.locale.get).toHaveBeenCalledOnce()
    })
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('keeps the pane’s own locale when the host has none selected', async () => {
    const sdk = makeMockSdk(null)
    mockInit.mockResolvedValue(sdk)

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="de-DE" />)

    await waitFor(() => {
      expect(sdk.locale.get).toHaveBeenCalledOnce()
    })
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('does nothing standalone, where init() rejects and there is no host picker', async () => {
    mockInit.mockRejectedValue(new Error('not embedded in content form'))

    render(<VisualizationClient initialModel={HERO_MODEL} localeCode="de-DE" />)

    await waitFor(() => {
      expect(mockInit).toHaveBeenCalledOnce()
    })
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("does not navigate in a loop for a host locale the deployment doesn't serve", async () => {
    // The server falls back to the default, so `localeCode` stays put and the
    // effect has no new inputs to run on again.
    mockInit.mockResolvedValue(makeMockSdk('es-ES'))
    window.history.replaceState(null, '', '/visualization?vse=a.com&content=abc')

    const { rerender } = render(
      <VisualizationClient initialModel={HERO_MODEL} localeCode="en-US" />,
    )
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledOnce()
    })

    rerender(<VisualizationClient initialModel={HERO_MODEL} localeCode="en-US" />)
    expect(mockReplace).toHaveBeenCalledOnce()
  })
})

// ---------------------------------------------------------------------------
// 5. A new server model (the route re-rendered in another locale)
// ---------------------------------------------------------------------------

describe('VisualizationClient — re-rendered by the server', () => {
  it('shows the new initialModel when the route re-renders, standalone', () => {
    mockInit.mockRejectedValue(new Error('not embedded in content form'))

    const { rerender } = render(<VisualizationClient initialModel={HERO_MODEL} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Build composable sites.',
    )

    rerender(
      <VisualizationClient
        initialModel={{ ...HERO_MODEL, title: 'Créez des sites composables.' }}
      />,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Créez des sites composables.',
    )
  })

  it('keeps the live form model over a re-rendered initialModel', async () => {
    const sdk = makeMockSdk()
    mockInit.mockResolvedValue(sdk)

    const { rerender } = render(<VisualizationClient initialModel={HERO_MODEL} />)
    await waitFor(() => {
      expect(sdk.form.changed).toHaveBeenCalledOnce()
    })
    act(() => {
      sdk._fire(UPDATED_HERO_SDK_MODEL)
    })

    rerender(<VisualizationClient initialModel={{ ...HERO_MODEL, title: 'Saved title.' }} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Updated title from live form.',
    )
  })
})
