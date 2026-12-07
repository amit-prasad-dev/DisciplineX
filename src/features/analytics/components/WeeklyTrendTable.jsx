import {
  buildWeeklyRows,
  getNotEnoughDataMessage,
} from '../../stats/analyticsView.js'

/**
 * Semantic weekly completion trend table (Monday-first buckets) structured for
 * standalone use in Step 8.2 and chart pairing in Step 8.3.
 */
export default function WeeklyTrendTable({
  weeklyTrend,
  hasEnoughData = true,
  closedDaysInRange = 0,
  isLoadError = false,
}) {
  const notEnough = getNotEnoughDataMessage({ closedDaysInRange })
  const rows = !isLoadError && hasEnoughData ? buildWeeklyRows(weeklyTrend) : []

  return (
    <section aria-labelledby="analytics-weekly-title" className="space-y-3">
      <h2
        id="analytics-weekly-title"
        className="text-lg font-semibold text-text"
      >
        Weekly completion trend
      </h2>

      {!isLoadError && !hasEnoughData ? (
        <div className="rounded-lg border border-border bg-surface p-5 text-sm">
          <p className="font-semibold text-text">{notEnough.title}</p>
          <p className="mt-1 text-text-muted">{notEnough.detail}</p>
        </div>
      ) : (
        <div
          id="analytics-weekly-table"
          tabIndex={0}
          role="region"
          aria-label="Weekly completion trend table"
          className="overflow-x-auto rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              Weekly completion trend across Monday-first closed weeks
            </caption>
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-text-muted">
                <th scope="col" className="px-4 py-3">
                  Week
                </th>
                <th scope="col" className="px-4 py-3">
                  Completion rate
                </th>
                <th scope="col" className="px-4 py-3">
                  Completed habit-days
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoadError ? (
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-text">
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Not available yet</span>
                  </th>
                  <td className="px-4 py-3 text-text">—</td>
                  <td className="px-4 py-3 text-text-muted">—</td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <th scope="row" className="px-4 py-3 font-medium text-text">
                    No closed weeks
                  </th>
                  <td className="px-4 py-3 text-text">—</td>
                  <td className="px-4 py-3 text-text-muted">No eligible days</td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.weekStart}>
                    <th scope="row" className="px-4 py-3 font-medium text-text">
                      {row.label}
                    </th>
                    <td className="px-4 py-3 font-semibold text-text">
                      {row.rateText}
                    </td>
                    <td className="px-4 py-3 text-text-muted">
                      {row.countsText}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
