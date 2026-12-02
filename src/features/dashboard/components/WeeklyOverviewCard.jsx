import { CalendarDays } from 'lucide-react'
import { AGGREGATE_STYLE_MAP } from '../../shared/dayAggregateStyles.js'
import { getWeekDayDisplay } from '../dashboardCardsView.js'

/**
 * Read-only Dashboard card displaying the current Monday-to-Sunday week of
 * active habit aggregate states with icon + text (never color alone).
 */
export default function WeeklyOverviewCard({ overview, logsStatus, todayKey }) {
  return (
    <section
      aria-labelledby="dashboard-weekly-title"
      className="space-y-4 rounded-lg border border-border bg-surface p-5 lg:col-span-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="dashboard-weekly-title"
          className="text-base font-semibold text-text"
        >
          Weekly overview
        </h2>
        <CalendarDays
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
        <ol
          aria-label="Weekly overview Monday to Sunday"
          className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 md:grid-cols-7"
        >
          {overview.map((item) => {
            const display = getWeekDayDisplay(item, todayKey)
            const styleInfo =
              AGGREGATE_STYLE_MAP[display.aggregate.state] ??
              AGGREGATE_STYLE_MAP.noneScheduled
            const StateIcon = styleInfo.Icon

            return (
              <li
                key={display.dateKey}
                aria-current={display.isToday ? 'date' : undefined}
                className={`flex min-w-0 flex-col justify-between gap-2 rounded-md border p-3 ${styleInfo.cellClass}`}
              >
                <span className="sr-only">{display.accessibleLabel}</span>

                <div
                  aria-hidden="true"
                  className="flex flex-wrap items-center justify-between gap-1"
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xs font-medium text-text-muted">
                      {display.shortLabel}
                    </span>
                    <span className="text-sm font-semibold text-text">
                      {display.dayNumber}
                    </span>
                  </div>
                  {display.isToday ? (
                    <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground">
                      Today
                    </span>
                  ) : null}
                </div>

                <div
                  aria-hidden="true"
                  className="flex items-center gap-1.5 text-xs font-medium"
                >
                  <StateIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{styleInfo.label}</span>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
