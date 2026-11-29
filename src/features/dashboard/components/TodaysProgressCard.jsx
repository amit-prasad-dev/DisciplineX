import { CheckSquare, RotateCw } from 'lucide-react'
import { formatTodayProgress } from '../todayProgress.js'

/**
 * Read-only Dashboard card displaying today's scheduled completion count.
 */
export default function TodaysProgressCard({
  summary,
  logsStatus,
  slowLoad = false,
  loadError = null,
  onRetry,
}) {
  const model = formatTodayProgress({ summary, logsStatus })

  return (
    <section
      aria-labelledby="dashboard-progress-title"
      className="rounded-lg border border-border bg-surface p-5 flex flex-col justify-between gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="dashboard-progress-title"
          className="text-base font-semibold text-text"
        >
          Today&apos;s progress
        </h2>
        <CheckSquare
          size={18}
          strokeWidth={2}
          aria-hidden="true"
          className="shrink-0 text-text-muted"
        />
      </div>

      {model.status === 'loading' ? (
        <div className="space-y-1.5">
          <p role="status" className="text-sm font-medium text-text-muted">
            {model.primaryText}
          </p>
          {slowLoad ? (
            <p role="status" className="text-xs text-text-muted">
              Still loading… check your connection.
            </p>
          ) : null}
        </div>
      ) : model.status === 'loadError' ? (
        <div className="space-y-2.5">
          <p className="text-2xl font-bold text-text">
            <span aria-hidden="true">{model.primaryText}</span>
            <span className="sr-only">Unavailable</span>
          </p>
          <p className="text-xs text-text-muted">
            {loadError ?? "Couldn't load today's progress. Please try again."}
          </p>
          {model.showRetry && onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface-subtle px-3.5 py-2 text-sm font-medium text-text transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              <RotateCw size={15} strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div>
          <p className="text-lg font-semibold text-text">
            {model.primaryText}
          </p>
          {model.showInProgressNote ? (
            <p className="mt-1 text-xs text-text-muted">
              {model.inProgressNote}
            </p>
          ) : null}
        </div>
      )}
    </section>
  )
}
