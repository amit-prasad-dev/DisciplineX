import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatMonthLabel } from '../calendarModel.js'

const NAV_BUTTON_CLASS =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none'

/**
 * Month navigation controls and polite live month heading for the Calendar page.
 */
export default function CalendarMonthNav({
  visibleMonth,
  currentMonth,
  selectedDate,
  todayKey,
  limits,
  onPrevMonth,
  onNextMonth,
  onThisMonth,
}) {
  const canGoPrev = visibleMonth > limits.min
  const canGoNext = visibleMonth < limits.max
  const isAtCurrentDayAndMonth =
    visibleMonth === currentMonth && selectedDate === todayKey

  return (
    <section
      aria-label="Month navigation"
      className="rounded-lg border border-border bg-surface p-4 shadow-xs"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite" aria-atomic="true">
          <h2 className="text-lg font-semibold text-text">
            {formatMonthLabel(visibleMonth)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrevMonth}
            disabled={!canGoPrev}
            aria-label="Previous month"
            className={NAV_BUTTON_CLASS}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onThisMonth}
            disabled={isAtCurrentDayAndMonth}
            className={NAV_BUTTON_CLASS}
          >
            This month
          </button>

          <button
            type="button"
            onClick={onNextMonth}
            disabled={!canGoNext}
            aria-label="Next month"
            className={NAV_BUTTON_CLASS}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  )
}
