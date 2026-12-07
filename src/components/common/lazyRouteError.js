export const LAZY_ROUTE_ERROR_TITLE = 'Page unavailable'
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

/**
 * Resolve display props for `LazyRouteBoundary`, preserving the Step 8.2 route
 * defaults while allowing embedded boundaries (such as charts) to override text
 * and hide the full-page reload button.
 */
export function resolveLazyBoundaryDisplay({
  title,
  message,
  showReload,
  error,
} = {}) {
  return {
    title:
      typeof title === 'string' && title.length > 0
        ? title
        : LAZY_ROUTE_ERROR_TITLE,
    message:
      typeof message === 'string' && message.length > 0
        ? message
        : getLazyRouteErrorMessage(error),
    showReload: showReload !== false,
  }
}
