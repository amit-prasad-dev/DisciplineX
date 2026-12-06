import {
  getWeekdayKeyFromDateKey,
  parseDateKey,
  WEEKDAY_KEYS,
} from '../../utils/date.js'
import { formatStreakCount } from '../dashboard/dashboardCardsView.js'
import { HABIT_STATUSES, WEEKDAY_OPTIONS } from '../habits/habitConstants.js'
import { formatDateKeyForDisplay } from '../habits/habitDisplay.js'
import { isPlainObject } from '../habits/habitValidation.js'
import { ANALYTICS_MIN_DATA_DAYS, ANALYTICS_RANGES } from './analyticsStats.js'
import { formatCompletionRate } from './habitStats.js'

export const ANALYTICS_RANGE_OPTIONS = Object.freeze([
  Object.freeze({ value: ANALYTICS_RANGES.SEVEN_DAYS, label: 'Last 7 days' }),
  Object.freeze({ value: ANALYTICS_RANGES.THIRTY_DAYS, label: 'Last 30 days' }),
  Object.freeze({ value: ANALYTICS_RANGES.NINETY_DAYS, label: 'Last 90 days' }),
  Object.freeze({ value: ANALYTICS_RANGES.ALL_TIME, label: 'All time' }),
])

const MONTH_SHORT_NAMES = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
])

const WEEKDAY_SHORT_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_OPTIONS.map((day) => [day.key, day.shortLabel])),
)

const WEEKDAY_FULL_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_OPTIONS.map((day) => [day.key, day.fullLabel])),
)

function formatWeekdayShortDate(dateKey) {
  const { month, day } = parseDateKey(dateKey)
  const weekdayKey = getWeekdayKeyFromDateKey(dateKey)
  return `${WEEKDAY_SHORT_BY_KEY[weekdayKey]} ${day} ${MONTH_SHORT_NAMES[month - 1]}`
}

/**
 * Determine the rendered Analytics page state from habits view state,
 * history load status, and total habit count.
 * Precedence: habitsLoading -> habitsError -> noHabits -> history-loading -> historyError -> ready.
 */
export function getAnalyticsViewState({
  habitsView,
  historyStatus,
  habitsCount,
} = {}) {
  if (!Number.isInteger(habitsCount) || habitsCount < 0) {
    throw new Error(
      `Invalid habitsCount: expected a non-negative integer, got ${String(habitsCount)}.`,
    )
  }

  if (habitsView === 'loading' || !habitsView) {
    return 'habitsLoading'
  }
  if (habitsView === 'loadError') {
    return 'habitsError'
  }
  if (habitsCount === 0) {
    return 'noHabits'
  }
  if (!historyStatus || historyStatus === 'idle' || historyStatus === 'loading') {
    return 'history-loading'
  }
  if (historyStatus === 'loadError') {
    return 'historyError'
  }
  if (historyStatus === 'ready') {
    return 'ready'
  }

  return 'history-loading'
}

/**
 * Format a closed analytics window as `"D Mon YYYY to D Mon YYYY"`, or `"—"`
 * when no closed window is available.
 */
export function formatRangeSummary(bounds) {
  if (!isPlainObject(bounds)) {
    throw new Error('formatRangeSummary requires a plain bounds object.')
  }
  if (bounds.startDate == null || bounds.endDate == null || bounds.hasClosedDays === false) {
    return '—'
  }
  parseDateKey(bounds.startDate)
  parseDateKey(bounds.endDate)
  return `${formatDateKeyForDisplay(bounds.startDate)} to ${formatDateKeyForDisplay(bounds.endDate)}`
}

/**
 * Format completed vs. eligible opportunity counts, returning `"No eligible days"`
 * when `eligible === 0` (never `"0 of 0"`).
 */
export function formatCountOfEligible(completed, eligible) {
  if (!Number.isInteger(eligible) || eligible < 0) {
    throw new Error(
      `Invalid eligible count: expected a non-negative integer, got ${String(eligible)}.`,
    )
  }
  if (!Number.isInteger(completed) || completed < 0 || completed > eligible) {
    throw new Error(
      `Invalid completed count: expected an integer between 0 and ${eligible}, got ${String(completed)}.`,
    )
  }

  if (eligible === 0) {
    return 'No eligible days'
  }

  return `${completed} of ${eligible} habit-days`
}

/**
 * Convert `getWeeklyCompletionTrend()` buckets into display-ready rows without
 * mutating inputs.
 */
export function buildWeeklyRows(weeklyTrend) {
  if (!Array.isArray(weeklyTrend)) {
    throw new Error('buildWeeklyRows requires an array of weekly buckets.')
  }

  return weeklyTrend.map((bucket) => {
    if (!isPlainObject(bucket)) {
      throw new Error('Invalid weekly bucket: expected a plain object.')
    }
    const baseLabel = `${formatWeekdayShortDate(bucket.firstDate)} \u2013 ${formatWeekdayShortDate(bucket.lastDate)}`
    const label =
      bucket.isPartial && bucket.isCurrentWeek
        ? `${baseLabel} (so far)`
        : baseLabel

    return {
      weekStart: bucket.weekStart,
      label,
      rateText: formatCompletionRate(bucket.completionRate),
      countsText: formatCountOfEligible(
        bucket.completedCount,
        bucket.eligibleCount,
      ),
      isPartial: Boolean(bucket.isPartial),
      isCurrentWeek: Boolean(bucket.isCurrentWeek),
    }
  })
}

/**
 * Convert `getPerHabitCompletionRates()` output into table rows with archived
 * flags and formatted streaks (`"—"` for archived habits).
 */
export function buildPerHabitRows(perHabitRates) {
  if (!Array.isArray(perHabitRates)) {
    throw new Error('buildPerHabitRows requires an array of per-habit rows.')
  }

  return perHabitRates.map((item) => {
    if (
      !isPlainObject(item) ||
      !isPlainObject(item.habit) ||
      typeof item.habit.id !== 'string' ||
      typeof item.habit.name !== 'string'
    ) {
      throw new Error(
        'Invalid per-habit item: expected { habit: { id, name }, ... }.',
      )
    }

    const isArchived = item.habit.status === HABIT_STATUSES.ARCHIVED
    const currentStreakText =
      isArchived || item.currentStreak == null
        ? '—'
        : formatStreakCount(item.currentStreak)
    const longestStreakText =
      isArchived || item.longestStreak == null
        ? '—'
        : formatStreakCount(item.longestStreak)

    return {
      habitId: item.habit.id,
      name: item.habit.name,
      isArchived,
      rateText: formatCompletionRate(item.completionRate),
      countsText: formatCountOfEligible(
        item.completedCount,
        item.eligibleCount,
      ),
      currentStreakText,
      longestStreakText,
    }
  })
}

/**
 * Convert `getWeekdayPattern()` buckets into Monday-first weekday table rows.
 */
export function buildWeekdayRows(weekdayPattern) {
  if (!Array.isArray(weekdayPattern)) {
    throw new Error('buildWeekdayRows requires an array of weekday buckets.')
  }

  const byKey = new Map()
  for (const bucket of weekdayPattern) {
    if (!isPlainObject(bucket) || typeof bucket.weekdayKey !== 'string') {
      throw new Error('Invalid weekday bucket: expected a plain object.')
    }
    byKey.set(bucket.weekdayKey, bucket)
  }

  return WEEKDAY_KEYS.map((weekdayKey) => {
    const bucket = byKey.get(weekdayKey)
    if (!bucket) {
      throw new Error(`Missing weekday bucket for "${weekdayKey}".`)
    }

    return {
      weekdayKey,
      label: WEEKDAY_FULL_BY_KEY[weekdayKey],
      rateText: formatCompletionRate(bucket.completionRate),
      countsText: formatCountOfEligible(
        bucket.completedCount,
        bucket.eligibleCount,
      ),
    }
  })
}

/**
 * Convert `getNumericValueTrends()` output into titled per-(habit, unit)
 * data-table blocks and an optional 90-day window note.
 */
export function buildNumericSeriesRows(numericTrends) {
  if (!isPlainObject(numericTrends) || !Array.isArray(numericTrends.series)) {
    throw new Error(
      'buildNumericSeriesRows requires a numericTrends object with a series array.',
    )
  }

  const windowNote =
    numericTrends.windowLimitedTo90Days === true
      ? 'Showing up to the last 90 closed days.'
      : null

  const blocks = numericTrends.series.map((entry) => {
    if (
      !isPlainObject(entry) ||
      !isPlainObject(entry.habit) ||
      typeof entry.habit.id !== 'string' ||
      typeof entry.habit.name !== 'string' ||
      !Array.isArray(entry.points)
    ) {
      throw new Error(
        'Invalid numeric series entry: expected { habit, targetUnit, points }.',
      )
    }

    const title = entry.targetUnit
      ? `${entry.habit.name} (${entry.targetUnit})`
      : entry.habit.name

    const rows = entry.points.map((point) => {
      if (!isPlainObject(point) || typeof point.value !== 'number') {
        throw new Error('Invalid numeric trend point.')
      }
      parseDateKey(point.dateKey)
      const unitSuffix = point.targetUnit ? ` ${point.targetUnit}` : ''
      return {
        dateKey: point.dateKey,
        dateLabel: formatDateKeyForDisplay(point.dateKey),
        valueText: `${point.value}${unitSuffix}`,
        targetText:
          point.targetValue == null
            ? '—'
            : `${point.targetValue}${unitSuffix}`,
        completedText: point.completed ? 'Target met' : 'Below target',
      }
    })

    return {
      key: `${entry.habit.id}:${entry.targetUnit ?? ''}`,
      title,
      targetUnit: entry.targetUnit ?? null,
      rows,
    }
  })

  return { windowNote, blocks }
}

/**
 * Build the neutral "Not enough data yet" heading and day-count detail message.
 */
export function getNotEnoughDataMessage(report) {
  if (!isPlainObject(report)) {
    throw new Error('getNotEnoughDataMessage requires a report or summary object.')
  }

  const summary = isPlainObject(report.summary) ? report.summary : report
  const closedDays = summary.closedDaysInRange ?? 0
  if (!Number.isInteger(closedDays) || closedDays < 0) {
    throw new Error(
      `Invalid closedDaysInRange: expected a non-negative integer, got ${String(closedDays)}.`,
    )
  }

  return {
    title: 'Not enough data yet',
    detail: `Analytics need at least ${ANALYTICS_MIN_DATA_DAYS} closed days; ${closedDays} so far.`,
  }
}
