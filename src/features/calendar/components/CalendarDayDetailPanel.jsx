import { CalendarClock, CheckCircle2, Circle, MinusCircle } from 'lucide-react'
import { Link } from 'react-router'
import { DAILY_STATES } from '../../dailyTracking/dailyConstants.js'
import { AGGREGATE_STYLE_MAP } from '../../shared/dayAggregateStyles.js'
import { formatDayHeading, getDayDetail } from '../calendarView.js'

const DETAIL_STATE_BADGE_MAP = {
  [DAILY_STATES.COMPLETED]: {
    Icon: CheckCircle2,
    className: 'border-primary bg-primary/10 text-text',
  },
  [DAILY_STATES.PENDING]: {
    Icon: Circle,
    className: 'border-border bg-surface text-text',
  },
  [DAILY_STATES.MISSED]: {
    Icon: MinusCircle,
    className: 'border-border bg-surface-subtle text-text-muted',
  },
  [DAILY_STATES.UPCOMING]: {
    Icon: CalendarClock,
    className: 'border-border/80 bg-surface text-text-muted',
  },
}

const NEUTRAL_FALLBACK_BADGE = {
  Icon: Circle,
  className: 'border-border bg-surface-subtle text-text-muted',
}

/**
 * View-only detail panel for the currently selected date in Calendar.
 */
export default function CalendarDayDetailPanel({ dateKey, aggregate }) {
  const detail = getDayDetail({ aggregate, dateKey })
  const aggregateStyle =
    AGGREGATE_STYLE_MAP[detail.state] ?? AGGREGATE_STYLE_MAP.noneScheduled
  const AggregateIcon = aggregateStyle.Icon

  return (
    <section
      aria-labelledby="calendar-selected-day-heading"
      className="space-y-4 rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="calendar-selected-day-heading"
              className="text-lg font-semibold text-text"
            >
              {formatDayHeading(dateKey)}
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${aggregateStyle.badgeClass}`}
            >
              <AggregateIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{detail.stateLabel}</span>
            </span>
          </div>
          <p className="text-sm text-text-muted">{detail.summaryText}</p>
        </div>

        <Link
          to={`/daily-tracker?date=${dateKey}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
        >
          Open in Daily Tracker
        </Link>
      </div>

      {detail.items.length === 0 ? (
        <p className="text-sm text-text-muted">No habits scheduled.</p>
      ) : (
        <ul aria-label="Habits for selected date" className="space-y-3">
          {detail.items.map((item) => {
            const stateBadge =
              DETAIL_STATE_BADGE_MAP[item.state] ?? NEUTRAL_FALLBACK_BADGE
            const StateIcon = stateBadge.Icon

            return (
              <li
                key={item.habitId}
                className="flex flex-col gap-2 rounded-md border border-border bg-surface-subtle/40 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text">
                      {item.habitName}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-text-muted">
                      {item.category}
                    </span>
                    {item.isArchived && (
                      <span className="inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text-muted">
                        Archived habit
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted">{item.progressText}</p>
                </div>

                <span
                  className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${stateBadge.className}`}
                >
                  <StateIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.stateLabel}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
