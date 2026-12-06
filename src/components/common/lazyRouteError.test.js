import { describe, expect, it } from 'vitest'
import {
  getLazyRouteErrorMessage,
  LAZY_ROUTE_ERROR_MESSAGE,
} from './lazyRouteError.js'

describe('lazyRouteError', () => {
  it('returns the neutral reload message regardless of the error payload', () => {
    expect(getLazyRouteErrorMessage()).toBe(LAZY_ROUTE_ERROR_MESSAGE)
    expect(
      getLazyRouteErrorMessage(new Error('Failed to fetch dynamically imported module: https://secret.example/chunk.js')),
    ).toBe("Couldn't load this page. Check your connection and reload.")
    expect(getLazyRouteErrorMessage(null)).toBe(LAZY_ROUTE_ERROR_MESSAGE)
  })
})
