import { describe, expect, it } from 'vitest'
import LazyRouteBoundary from './LazyRouteBoundary.jsx'
import {
  getLazyRouteErrorMessage,
  LAZY_ROUTE_ERROR_MESSAGE,
  LAZY_ROUTE_ERROR_TITLE,
  resolveLazyBoundaryDisplay,
} from './lazyRouteError.js'

describe('lazyRouteError', () => {
  it('returns the neutral reload message regardless of the error payload', () => {
    expect(getLazyRouteErrorMessage()).toBe(LAZY_ROUTE_ERROR_MESSAGE)
    expect(
      getLazyRouteErrorMessage(
        new Error(
          'Failed to fetch dynamically imported module: https://secret.example/chunk.js',
        ),
      ),
    ).toBe("Couldn't load this page. Check your connection and reload.")
    expect(getLazyRouteErrorMessage(null)).toBe(LAZY_ROUTE_ERROR_MESSAGE)
  })

  it('preserves Step 8.2 route boundary defaults and supports chart-boundary overrides', () => {
    expect(resolveLazyBoundaryDisplay()).toEqual({
      title: LAZY_ROUTE_ERROR_TITLE,
      message: LAZY_ROUTE_ERROR_MESSAGE,
      showReload: true,
    })

    expect(
      resolveLazyBoundaryDisplay({
        title: 'Charts unavailable',
        message: "Charts couldn't load. The data tables below still work.",
        showReload: false,
        error: new Error('network error'),
      }),
    ).toEqual({
      title: 'Charts unavailable',
      message: "Charts couldn't load. The data tables below still work.",
      showReload: false,
    })
  })

  it('resets error state in LazyRouteBoundary.getDerivedStateFromProps only when resetKey changes', () => {
    const errorState = {
      hasError: true,
      error: new Error('chunk failed'),
      prevResetKey: '/analytics',
    }

    expect(
      LazyRouteBoundary.getDerivedStateFromProps(
        { resetKey: '/analytics' },
        errorState,
      ),
    ).toBeNull()

    expect(
      LazyRouteBoundary.getDerivedStateFromProps(
        { resetKey: '/habits' },
        errorState,
      ),
    ).toEqual({
      hasError: false,
      error: null,
      prevResetKey: '/habits',
    })
  })
})
