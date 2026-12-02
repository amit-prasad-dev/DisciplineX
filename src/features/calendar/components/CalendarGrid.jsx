import { DAY_AGGREGATE_LABELS } from '../../stats/dayAggregate.js'
import { AGGREGATE_STYLE_MAP } from '../../shared/dayAggregateStyles.js'
import { WEEKDAY_HEADERS, formatMonthLabel } from '../calendarModel.js'
import { getDayCellLabel } from '../calendarView.js'

/**
 * Monday-first semantic month grid table with shrink-friendly columns and
 * view-only date selection buttons.
 */
export default function CalendarGrid({
  monthKey,
  weeks,
  selectedDate,
  onSelectDate,
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-2 sm:p-4 shadow-xs">
      <table className="w-full table-fixed border-separate border-spacing-1">
        <caption className="sr-only">{formatMonthLabel(monthKey)}</caption>
        <thead>
          <tr>
            {WEEKDAY_HEADERS.map((day) => (
              <th
                key={day.key}
                scope="col"
                className="pb-2 text-center text-xs font-semibold text-text-muted"
              >
                <abbr title={day.fullLabel} className="no-underline">
                  {day.shortLabel}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((row) => (
            <tr key={row[0].dateKey}>
              {row.map((cell) => {
                if (!cell.inMonth) {
                  return (
                    <td
                      key={cell.dateKey}
                      aria-hidden="true"
                      className="p-0"
                    />
                  )
                }

                const styleInfo =
                  AGGREGATE_STYLE_MAP[cell.aggregate.state] ??
                  AGGREGATE_STYLE_MAP.noneScheduled
                const StateIcon = styleInfo.Icon
                const stateLabel = DAY_AGGREGATE_LABELS[cell.aggregate.state]
                const isSelected = cell.dateKey === selectedDate

                return (
                  <td key={cell.dateKey} className="p-0 align-top">
                    <button
                      type="button"
                      onClick={() => onSelectDate(cell.dateKey)}
                      aria-label={getDayCellLabel(cell)}
                      aria-current={cell.isToday ? 'date' : undefined}
                      aria-pressed={isSelected}
                      className={`flex min-h-14 w-full flex-col items-start justify-between gap-1 rounded-md border p-1.5 text-left transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:min-h-20 sm:p-2 ${styleInfo.cellClass} ${isSelected ? 'ring-2 ring-primary ring-offset-1 ring-offset-bg' : ''}`}
                    >
                      <div className="flex w-full flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-text sm:text-sm">
                          {cell.dayNumber}
                        </span>
                        {cell.isToday && (
                          <span
                            aria-hidden="true"
                            className="rounded bg-primary px-1 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground"
                          >
                            Today
                          </span>
                        )}
                      </div>

                      <div className="flex w-full items-center gap-1">
                        <StateIcon
                          className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4"
                          aria-hidden="true"
                        />
                        <span className="hidden truncate text-xs font-medium sm:inline">
                          {stateLabel}
                        </span>
                      </div>
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
