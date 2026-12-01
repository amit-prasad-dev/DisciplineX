import { getWeekdayKeyFromDateKey, parseDateKey } from '../../utils/date.js'
import { DAILY_STATE_LABELS } from '../dailyTracking/dailyConstants.js'
import { formatLogProgress } from '../dailyTracking/dailyTrackerView.js'
import { getEffectiveVersion } from '../habits/habitSchedule.js'
import { DAY_AGGREGATE_LABELS, DAY_AGGREGATE_STATES, getDayAggregate } from '../stats/dayAggregate.js'
import {
  WEEKDAY_HEADERS,
  addMonthsToMonthKey,
  getMonthGrid,
  getMonthKeyFromDateKey,
} from './calendarModel.js'

const MONTH_NAMES = Object.freeze([
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
])

const WEEKDAY_FULL_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_HEADERS.map((day) => [day.key, day.fullLabel])),
)

function formatHabitCount(count) {
  return count === 1 ? '1 habit' : `${count} habits`
}

/**
 * Build a month grid of 7-cell rows decorated with `dayNumber`, `isToday`,
 * and (for `inMonth` cells only) `aggregate` from `getDayAggregate`.
 */
export function buildMonthView({ habits, logsByDate, monthKey, todayKey } = {}) {
  parseDateKey(todayKey)
  const weeks = getMonthGrid(monthKey)

  return weeks.map((row) =>
    row.map((cell) => {
      const { day } = parseDateKey(cell.dateKey)
      return {
        dateKey: cell.dateKey,
        inMonth: cell.inMonth,
        dayNumber: day,
        isToday: cell.dateKey === todayKey,
        aggregate: cell.inMonth
          ? getDayAggregate({
              habits,
              logsByDate,
              dateKey: cell.dateKey,
              todayKey,
            })
          : null,
      }
    }),
  )
}

/**
 * Format a `YYYY-MM-DD` date key as `"Weekday DD Month YYYY"` using fixed
 * lookup arrays (never `Intl`).
 */
export function formatDayHeading(dateKey) {
  const { year, month, day } = parseDateKey(dateKey)
  const weekdayKey = getWeekdayKeyFromDateKey(dateKey)
  return `${WEEKDAY_FULL_BY_KEY[weekdayKey]} ${day} ${MONTH_NAMES[month - 1]} ${year}`
}

/**
 * Build the screen-reader accessible label for an in-month calendar cell button.
 */
export function getDayCellLabel(cell) {
  if (!cell || !cell.inMonth || !cell.aggregate) {
    throw new Error(
      'getDayCellLabel requires an in-month calendar cell with an aggregate.',
    )
  }

  const heading = formatDayHeading(cell.dateKey)
  const prefix = cell.isToday ? `${heading}, Today` : heading
  const { state, completedCount, scheduledCount } = cell.aggregate

  switch (state) {
    case DAY_AGGREGATE_STATES.NONE_SCHEDULED:
      return `${prefix}: ${DAY_AGGREGATE_LABELS[state]}`
    case DAY_AGGREGATE_STATES.UPCOMING:
      return `${prefix}: ${formatHabitCount(scheduledCount)} scheduled`
    case DAY_AGGREGATE_STATES.PENDING:
      return `${prefix}: ${DAY_AGGREGATE_LABELS[state]}, 0 of ${scheduledCount} completed so far`
    case DAY_AGGREGATE_STATES.ALL_COMPLETED:
    case DAY_AGGREGATE_STATES.SOME_COMPLETED:
    case DAY_AGGREGATE_STATES.NONE_COMPLETED:
      return `${prefix}: ${DAY_AGGREGATE_LABELS[state]}, ${completedCount} of ${scheduledCount} ${scheduledCount === 1 ? 'habit' : 'habits'}`
    default:
      throw new Error(`Unsupported day aggregate state: "${String(state)}"`)
  }
}

/**
 * Format a summary string for the selected-day detail panel without "0 of 0".
 */
export function formatDaySummaryText(aggregate) {
  if (!aggregate || typeof aggregate !== 'object') {
    throw new Error('formatDaySummaryText requires a day aggregate object.')
  }

  const { state, completedCount, scheduledCount } = aggregate
  switch (state) {
    case DAY_AGGREGATE_STATES.NONE_SCHEDULED:
      return 'No habits scheduled.'
    case DAY_AGGREGATE_STATES.UPCOMING:
      return `${formatHabitCount(scheduledCount)} scheduled`
    case DAY_AGGREGATE_STATES.PENDING:
      return `0 of ${scheduledCount} completed so far`
    case DAY_AGGREGATE_STATES.ALL_COMPLETED:
    case DAY_AGGREGATE_STATES.SOME_COMPLETED:
    case DAY_AGGREGATE_STATES.NONE_COMPLETED:
      return `${completedCount} of ${scheduledCount} completed`
    default:
      throw new Error(`Unsupported day aggregate state: "${String(state)}"`)
  }
}

/**
 * Build the view-only list model for the Calendar selected-day detail panel.
 */
export function getDayDetail({ aggregate, dateKey } = {}) {
  if (!aggregate || typeof aggregate !== 'object' || !Array.isArray(aggregate.entries)) {
    throw new Error('getDayDetail requires an aggregate object with an entries array.')
  }
  if (dateKey !== undefined && dateKey !== null) {
    parseDateKey(dateKey)
  }

  const items = aggregate.entries.map((entry) => {
    const resolvedDateKey = dateKey ?? entry.log?.date ?? entry.habit.startDate
    const version = getEffectiveVersion(entry.habit, resolvedDateKey)
    return {
      habitId: entry.habit.id,
      habitName: entry.habit.name,
      category: entry.habit.category,
      state: entry.state,
      stateLabel: DAILY_STATE_LABELS[entry.state],
      progressText: formatLogProgress({ version, log: entry.log }),
      isArchived: Boolean(entry.isArchived),
    }
  })

  return {
    state: aggregate.state,
    stateLabel: DAY_AGGREGATE_LABELS[aggregate.state],
    summaryText: formatDaySummaryText(aggregate),
    items,
  }
}

/**
 * Validate an optional Daily Tracker `?date=` search parameter against `[limits.min, limits.max]`.
 * Returns the date key when valid and within bounds, or `null` otherwise.
 */
export function parseTrackerDateParam(value, limits) {
  if (
    !limits ||
    typeof limits !== 'object' ||
    typeof limits.min !== 'string' ||
    typeof limits.max !== 'string'
  ) {
    throw new Error('parseTrackerDateParam requires valid { min, max } limits.')
  }
  parseDateKey(limits.min)
  parseDateKey(limits.max)

  if (typeof value !== 'string' || value.length === 0) {
    return null
  }

  try {
    parseDateKey(value)
  } catch {
    return null
  }

  if (value < limits.min || value > limits.max) {
    return null
  }

  return value
}

/**
 * Decide whether the Daily Tracker's initial `?date=` search parameter should
 * update `selectedDate` once habits have finished loading.
 */
export function resolveInitialTrackerDate({
  dateParam,
  limits,
  hasUserChosenDate,
  areHabitsReady,
} = {}) {
  if (!areHabitsReady || hasUserChosenDate) {
    return null
  }
  return parseTrackerDateParam(dateParam, limits)
}

/**
 * Move to the previous month while keeping `selectedDate` intact and clamping at `limits.min`.
 */
export function goToPreviousMonth({ visibleMonth, selectedDate }, limits) {
  if (visibleMonth <= limits.min) {
    return { visibleMonth, selectedDate }
  }
  return {
    visibleMonth: addMonthsToMonthKey(visibleMonth, -1),
    selectedDate,
  }
}

/**
 * Move to the next month while keeping `selectedDate` intact and clamping at `limits.max`.
 */
export function goToNextMonth({ visibleMonth, selectedDate }, limits) {
  if (visibleMonth >= limits.max) {
    return { visibleMonth, selectedDate }
  }
  return {
    visibleMonth: addMonthsToMonthKey(visibleMonth, 1),
    selectedDate,
  }
}

/**
 * Jump both `visibleMonth` and `selectedDate` back to `todayKey`.
 */
export function goToThisMonth(todayKey) {
  parseDateKey(todayKey)
  return {
    visibleMonth: getMonthKeyFromDateKey(todayKey),
    selectedDate: todayKey,
  }
}
