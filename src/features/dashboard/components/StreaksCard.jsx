import { Flame } from 'lucide-react'
import { getStreakRows } from '../dashboardCardsView.js'

/**
 * Read-only Dashboard card listing current and longest scheduled-day streaks
 * for every active habit in store order.
 */
export default function StreaksCard({ streaks, logsStatus }) {
  return (
    <section
      aria-labelledby="dashboard-streaks-title"
      className="space-y-4 rounded-lg border border-border bg-surface p-5 lg:col-span-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="dashboard-streaks-title"
            className="text-base font-semibold text-text"
          >
            Streaks
          </h2>
          {logsStatus === 'ready' ? (
            <p className="mt-0.5 text-xs text-text-muted">
              Streaks count scheduled days only.
            </p>
          ) : null}
        </div>
        <Flame
          size={18}
          strokeWidth={2}
          aria-hidden="true"
          className="shrink-0 text-text-muted"
        />
      </div>

      {logsStatus === 'loading' ? (
        <p role="status" className="text-sm font-medium text-text-muted">
          Loading…
        </p>
      ) : logsStatus === 'loadError' ? (
        <p className="text-2xl font-bold text-text">
          <span aria-hidden="true">—</span>
          <span className="sr-only">Not available yet</span>
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-border p-0">
          {getStreakRows(streaks).map((row) => (
            <li
              key={row.habitId}
              className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <span className="text-sm font-semibold text-text">
                {row.habitName}
              </span>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                <span>{row.currentText}</span>
                <span>{row.longestText}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
