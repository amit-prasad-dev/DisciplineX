import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  addDaysToDateKey,
  compareDateKeys,
  parseDateKey,
} from '../../../utils/date.js'
import { formatDateKeyForDisplay } from '../../habits/habitDisplay.js'

const NAV_BUTTON_CLASS =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none'

/**
 * Date navigation bar for the Daily Tracker page.
 */
export default function DateSelector({
  selectedDate,
  todayKey,
  limits,
  disabled = false,
  onSelectDate,
}) {
  const isToday = selectedDate === todayKey
  const canGoPrev =
    !disabled && compareDateKeys(selectedDate, limits.min) > 0
  const canGoNext =
    !disabled && compareDateKeys(selectedDate, limits.max) < 0

  function handlePrevDay() {
    if (!canGoPrev) {
      return
    }
    onSelectDate(addDaysToDateKey(selectedDate, -1))
  }

  function handleNextDay() {
    if (!canGoNext) {
      return
    }
    onSelectDate(addDaysToDateKey(selectedDate, 1))
  }

  function handleToday() {
    if (disabled || isToday) {
      return
    }
    onSelectDate(todayKey)
  }

  function handleDateInputChange(event) {
    if (disabled) {
      return
    }
    const nextValue = event.target.value
    if (!nextValue) {
      return
    }
    try {
      parseDateKey(nextValue)
    } catch {
      return
    }
    if (
      compareDateKeys(nextValue, limits.min) < 0 ||
      compareDateKeys(nextValue, limits.max) > 0
    ) {
      return
    }
    onSelectDate(nextValue)
  }

  return (
    <section
      aria-label="Date navigation"
      className="rounded-lg border border-border bg-surface p-4 shadow-xs"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-text">
            {formatDateKeyForDisplay(selectedDate)}
          </h2>
          {isToday && (
            <span className="inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text-muted">
              Today
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrevDay}
            disabled={!canGoPrev}
            aria-label="Previous day"
            className={NAV_BUTTON_CLASS}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToday}
            disabled={disabled || isToday}
            className={NAV_BUTTON_CLASS}
          >
            Today
          </button>

          <button
            type="button"
            onClick={handleNextDay}
            disabled={!canGoNext}
            aria-label="Next day"
            className={NAV_BUTTON_CLASS}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2">
            <label
              htmlFor="daily-tracker-date"
              className="text-xs font-medium text-text-muted"
            >
              Jump to date
            </label>
            <input
              id="daily-tracker-date"
              type="date"
              value={selectedDate}
              min={limits.min}
              max={limits.max}
              disabled={disabled}
              onChange={handleDateInputChange}
              className="min-h-11 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
        </div>
      </div>
    </section>
  )
}
