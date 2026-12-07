import { buildPerHabitRows } from '../../stats/analyticsView.js'

/**
 * Semantic per-habit completion rate and streak table (not gated by the
 * 7-day overall chart threshold).
 */
export default function PerHabitRatesTable({
  perHabitRates,
  habits = [],
  isLoadError = false,
}) {
  const rows = !isLoadError ? buildPerHabitRows(perHabitRates) : []

  return (
    <section aria-labelledby="analytics-per-habit-title" className="space-y-3">
      <h2
        id="analytics-per-habit-title"
        className="text-lg font-semibold text-text"
      >
        Per-habit completion
      </h2>

      <div
        id="analytics-per-habit-table"
        tabIndex={0}
        role="region"
        aria-label="Per-habit completion rates table"
        className="overflow-x-auto rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <caption className="sr-only">
            Per-habit completion rates, completed habit-days, and streaks
          </caption>
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-text-muted">
              <th scope="col" className="px-4 py-3">
                Habit
              </th>
              <th scope="col" className="px-4 py-3">
                Completion rate
              </th>
              <th scope="col" className="px-4 py-3">
                Completed habit-days
              </th>
              <th scope="col" className="px-4 py-3">
                Current streak
              </th>
              <th scope="col" className="px-4 py-3">
                Longest streak
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoadError ? (
              habits.length === 0 ? (
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-text">
                    —
                  </th>
                  <td className="px-4 py-3 text-text">—</td>
                  <td className="px-4 py-3 text-text-muted">—</td>
                  <td className="px-4 py-3 text-text-muted">—</td>
                  <td className="px-4 py-3 text-text-muted">—</td>
                </tr>
              ) : (
                habits.map((habit) => (
                  <tr key={habit.id}>
                    <th scope="row" className="px-4 py-3 font-medium text-text">
                      <span>{habit.name}</span>
                      {habit.status === 'archived' ? (
                        <span className="ml-2 inline-block rounded border border-border bg-surface-subtle px-2 py-0.5 text-xs font-medium text-text-muted">
                          Archived
                        </span>
                      ) : null}
                    </th>
                    <td className="px-4 py-3 text-text">—</td>
                    <td className="px-4 py-3 text-text-muted">—</td>
                    <td className="px-4 py-3 text-text-muted">—</td>
                    <td className="px-4 py-3 text-text-muted">—</td>
                  </tr>
                ))
              )
            ) : rows.length === 0 ? (
              <tr>
                <th scope="row" className="px-4 py-3 font-medium text-text">
                  No eligible habits
                </th>
                <td className="px-4 py-3 text-text">—</td>
                <td className="px-4 py-3 text-text-muted">No eligible days</td>
                <td className="px-4 py-3 text-text-muted">—</td>
                <td className="px-4 py-3 text-text-muted">—</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.habitId}>
                  <th scope="row" className="px-4 py-3 font-medium text-text">
                    <span>{row.name}</span>
                    {row.isArchived ? (
                      <span className="ml-2 inline-block rounded border border-border bg-surface-subtle px-2 py-0.5 text-xs font-medium text-text-muted">
                        Archived
                      </span>
                    ) : null}
                  </th>
                  <td className="px-4 py-3 font-semibold text-text">
                    {row.rateText}
                  </td>
                  <td className="px-4 py-3 text-text-muted">
                    {row.countsText}
                  </td>
                  <td className="px-4 py-3 text-text-muted">
                    {row.currentStreakText}
                  </td>
                  <td className="px-4 py-3 text-text-muted">
                    {row.longestStreakText}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
