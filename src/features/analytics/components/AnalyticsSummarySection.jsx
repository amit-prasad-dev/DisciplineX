import { CalendarRange, Clock, Percent } from 'lucide-react'
import {
  formatCountOfEligible,
  formatRangeSummary,
  getNotEnoughDataMessage,
} from '../../stats/analyticsView.js'
import { formatCompletionRate } from '../../stats/habitStats.js'

/**
 * Summary cards for overall closed-day completion rate, selected closed date
 * bounds, and closed calendar day count.
 */
export default function AnalyticsSummarySection({ summary, isLoadError = false }) {
  const hasSummary = !isLoadError && summary != null
  const notEnough = hasSummary ? getNotEnoughDataMessage(summary) : null
  const rateText = hasSummary
    ? formatCompletionRate(summary.completionRate)
    : '—'
  const countsText = hasSummary
    ? formatCountOfEligible(summary.completedCount, summary.eligibleCount)
    : null
  const rangeText = hasSummary ? formatRangeSummary(summary) : '—'
  const closedDaysText = hasSummary ? String(summary.closedDaysInRange) : '—'

  return (
    <section aria-labelledby="analytics-summary-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="analytics-summary-title"
          className="text-lg font-semibold text-text"
        >
          Summary
        </h2>
        <p className="text-xs text-text-muted">
          Today is not counted until it ends.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-muted">
              Overall completion rate
            </h3>
            <Percent
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-text-muted"
            />
          </div>

          {isLoadError ? (
            <p className="text-2xl font-bold text-text">
              <span aria-hidden="true">—</span>
              <span className="sr-only">Not available yet</span>
            </p>
          ) : !summary.hasEnoughData ? (
            <div className="space-y-1">
              <p className="text-base font-semibold text-text">
                {notEnough.title}
              </p>
              <p className="text-xs text-text-muted">{notEnough.detail}</p>
            </div>
          ) : (
            <div>
              <p className="text-2xl font-bold text-text">{rateText}</p>
              <p className="mt-1 text-xs text-text-muted">{countsText}</p>
            </div>
          )}
        </article>

        <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-muted">Date window</h3>
            <CalendarRange
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-text-muted"
            />
          </div>
          <p className="text-base font-semibold text-text">
            {isLoadError ? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">Not available yet</span>
              </>
            ) : (
              rangeText
            )}
          </p>
        </article>

        <article className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-text-muted">Closed days</h3>
            <Clock
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-text-muted"
            />
          </div>
          <p className="text-2xl font-bold text-text">
            {isLoadError ? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">Not available yet</span>
              </>
            ) : (
              closedDaysText
            )}
          </p>
        </article>
      </div>
    </section>
  )
}
