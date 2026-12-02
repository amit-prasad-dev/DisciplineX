import { CheckSquare } from 'lucide-react'
import { formatTodayProgress } from '../todayProgress.js'

/**
 * Read-only Dashboard card displaying today's scheduled completion count.
 */
export default function TodaysProgressCard({ summary, logsStatus }) {
  const model = formatTodayProgress({ summary, logsStatus })

  return (
    <section
      aria-labelledby="dashboard-progress-title"
      className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-5"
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
        <p role="status" className="text-sm font-medium text-text-muted">
          {model.primaryText}
        </p>
      ) : model.status === 'loadError' ? (
        <p className="text-2xl font-bold text-text">
          <span aria-hidden="true">{model.primaryText}</span>
          <span className="sr-only">Not available yet</span>
        </p>
      ) : (
        <div>
          <p className="text-lg font-semibold text-text">{model.primaryText}</p>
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
