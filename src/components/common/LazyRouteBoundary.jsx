import { Component } from 'react'
import { AlertCircle, RotateCw } from 'lucide-react'
import { resolveLazyBoundaryDisplay } from './lazyRouteError.js'

/**
 * Class error boundary for lazy-loaded chunks inside AppShell.
 * Resets automatically when `resetKey` (for example `pathname`) changes.
 */
export default class LazyRouteBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      prevResetKey: props.resetKey,
    }
    this.handleReload = this.handleReload.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  static getDerivedStateFromProps(nextProps, prevState) {
    if (nextProps.resetKey !== prevState.prevResetKey) {
      return {
        hasError: false,
        error: null,
        prevResetKey: nextProps.resetKey,
      }
    }
    return null
  }

  handleReload() {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const { title, message, showReload } = resolveLazyBoundaryDisplay({
      title: this.props.title,
      message: this.props.message,
      showReload: this.props.showReload,
      error: this.state.error,
    })

    return (
      <section
        role="alert"
        className="rounded-lg border border-border bg-surface p-6 sm:p-8"
      >
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-subtle text-text">
            <AlertCircle size={20} strokeWidth={2} aria-hidden="true" />
          </div>

          <h2 className="mt-4 text-lg font-semibold text-text">{title}</h2>

          <p className="mt-2 text-sm text-text-muted">{message}</p>

          {showReload ? (
            <div className="mt-6">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-semibold text-text transition-colors duration-150 hover:bg-surface motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <RotateCw size={16} strokeWidth={2} aria-hidden="true" />
                <span>Reload page</span>
              </button>
            </div>
          ) : null}
        </div>
      </section>
    )
  }
}
