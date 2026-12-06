export const LAZY_ROUTE_ERROR_MESSAGE =
  "Couldn't load this page. Check your connection and reload."

/**
 * Return the neutral user-facing message for a lazy-loaded route failure
 * without exposing raw error details or stack traces.
 */
export function getLazyRouteErrorMessage(error) {
  void error
  return LAZY_ROUTE_ERROR_MESSAGE
}
