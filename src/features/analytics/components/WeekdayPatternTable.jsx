import { WEEKDAY_KEYS } from '../../../utils/date.js'
import { WEEKDAY_OPTIONS } from '../../habits/habitConstants.js'
import { buildWeekdayRows } from '../../stats/analyticsView.js'

const FULL_WEEKDAY_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_OPTIONS.map((day) => [day.key, day.fullLabel])),
)

/**
 * Semantic Monday-first weekday completion pattern table.
 */
export default function WeekdayPatternTable({
  weekdayPattern,
  isLoadError = false,
}) {
  const rows = !isLoadError ? buildWeekdayRows(weekdayPattern) : []

  return (
    <section aria-labelledby="analytics-weekday-title" className="space-y-3">
      <h2
        id="analytics-weekday-title"
        className="text-lg font-semibold text-text"
      >
        Weekday pattern
      </h2>

      <div
        id="analytics-weekday-table"
        tabIndex={0}
        role="region"
        aria-label="Weekday completion pattern table"
        className="overflow-x-auto rounded-lg border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <table className="w-full min-w-[24rem] border-collapse text-left text-sm">
          <caption className="sr-only">
            Monday-first completion rates across each day of the week
          </caption>
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-text-muted">
              <th scope="col" className="px-4 py-3">
                Day of week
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
            {isLoadError
              ? WEEKDAY_KEYS.map((weekdayKey) => (
                  <tr key={weekdayKey}>
                    <th scope="row" className="px-4 py-3 font-medium text-text">
                      {FULL_WEEKDAY_BY_KEY[weekdayKey]}
                    </th>
                    <td className="px-4 py-3 text-text">—</td>
                    <td className="px-4 py-3 text-text-muted">—</td>
                  </tr>
                ))
              : rows.map((row) => (
                  <tr key={row.weekdayKey}>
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
                ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
