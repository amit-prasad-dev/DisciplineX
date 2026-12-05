import {
  addDaysToDateKey,
  compareDateKeys,
  daysBetweenDateKeys,
  getWeekdayKeyFromDateKey,
  parseDateKey,
  WEEKDAY_KEYS,
} from '../../utils/date.js'
import { DAILY_STATES } from '../dailyTracking/dailyConstants.js'
import { deriveHabitDailyState } from '../dailyTracking/dailyState.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import {
  getEffectiveVersion,
  isHabitEligibleOn,
} from '../habits/habitSchedule.js'
import { computeHabitStats, isHabitInHistory } from './habitStats.js'

export const ANALYTICS_RANGES = Object.freeze({
  SEVEN_DAYS: '7d',
  THIRTY_DAYS: '30d',
  NINETY_DAYS: '90d',
  ALL_TIME: 'all',
})

export const ANALYTICS_MIN_DATA_DAYS = 7
export const MAX_NUMERIC_TREND_DAYS = 90

const FIXED_RANGE_DAYS = Object.freeze({
  [ANALYTICS_RANGES.SEVEN_DAYS]: 7,
  [ANALYTICS_RANGES.THIRTY_DAYS]: 30,
  [ANALYTICS_RANGES.NINETY_DAYS]: 90,
})

const VALID_RANGE_SET = new Set(Object.values(ANALYTICS_RANGES))

function assertPlainObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid ${name}: expected a plain object.`)
  }
}

function validateRange(range) {
  if (typeof range !== 'string' || !VALID_RANGE_SET.has(range)) {
    throw new Error(
      `Invalid range: "${String(range)}" (expected one of 7d, 30d, 90d, all).`,
    )
  }
}

function validateHabitList(habits) {
  if (!Array.isArray(habits)) {
    throw new Error('Invalid habits: expected an array.')
  }

  for (const habit of habits) {
    isHabitInHistory(habit)
    if (typeof habit.id !== 'string' || habit.id.length === 0) {
      throw new Error('Invalid habit: expected a non-empty id.')
    }
    parseDateKey(habit.startDate)
    if (habit.endDate != null) {
      parseDateKey(habit.endDate)
    }
    if (!Array.isArray(habit.versions) || habit.versions.length === 0) {
      throw new Error('Invalid habit: expected a non-empty versions array.')
    }
    if (habit.archivePeriods != null && !Array.isArray(habit.archivePeriods)) {
      throw new Error('Invalid habit: expected archivePeriods to be an array.')
    }
  }
}

function validateCommonInputs({ habits, logsByDate, todayKey, range }) {
  validateRange(range)
  validateHabitList(habits)
  assertPlainObject(logsByDate, 'logsByDate')
  parseDateKey(todayKey)
}

function readDateLog(logsByDate, dateKey, habitId) {
  const dateMap = logsByDate[dateKey]
  if (dateMap == null) {
    return null
  }
  assertPlainObject(dateMap, `logsByDate["${dateKey}"]`)
  return Object.hasOwn(dateMap, habitId) ? (dateMap[habitId] ?? null) : null
}

function getMondayOfWeek(dateKey) {
  const weekdayIndex = WEEKDAY_KEYS.indexOf(getWeekdayKeyFromDateKey(dateKey))
  return addDaysToDateKey(dateKey, -weekdayIndex)
}

function minDateKey(a, b) {
  return compareDateKeys(a, b) <= 0 ? a : b
}

function maxDateKey(a, b) {
  return compareDateKeys(a, b) >= 0 ? a : b
}

function findEarliestEligibleClosedDate(habits, closedEndDate) {
  const inHistoryHabits = []
  let minStart = null

  for (const habit of habits) {
    if (!isHabitInHistory(habit)) {
      continue
    }
    if (compareDateKeys(habit.startDate, closedEndDate) > 0) {
      continue
    }
    if (habit.endDate != null && compareDateKeys(habit.endDate, habit.startDate) < 0) {
      continue
    }
    inHistoryHabits.push(habit)
    if (minStart === null || compareDateKeys(habit.startDate, minStart) < 0) {
      minStart = habit.startDate
    }
  }

  if (minStart === null) {
    return null
  }

  for (
    let dateKey = minStart;
    compareDateKeys(dateKey, closedEndDate) <= 0;
    dateKey = addDaysToDateKey(dateKey, 1)
  ) {
    for (const habit of inHistoryHabits) {
      if (isHabitEligibleOn(habit, dateKey)) {
        return dateKey
      }
    }
  }

  return null
}

function resolveRangeInternal({ range, habits, todayKey }) {
  const closedEndDate = addDaysToDateKey(todayKey, -1)
  const earliestEligibleDate = findEarliestEligibleClosedDate(
    habits,
    closedEndDate,
  )

  if (earliestEligibleDate === null) {
    return {
      range,
      startDate: null,
      endDate: closedEndDate,
      earliestEligibleDate: null,
      closedDaysInRange: 0,
      hasClosedDays: false,
    }
  }

  const fixedDays = FIXED_RANGE_DAYS[range]
  const requestedStart =
    fixedDays != null
      ? addDaysToDateKey(todayKey, -fixedDays)
      : earliestEligibleDate
  const startDate = maxDateKey(requestedStart, earliestEligibleDate)

  if (compareDateKeys(startDate, closedEndDate) > 0) {
    return {
      range,
      startDate: null,
      endDate: closedEndDate,
      earliestEligibleDate,
      closedDaysInRange: 0,
      hasClosedDays: false,
    }
  }

  return {
    range,
    startDate,
    endDate: closedEndDate,
    earliestEligibleDate,
    closedDaysInRange: daysBetweenDateKeys(startDate, closedEndDate) + 1,
    hasClosedDays: true,
  }
}

function collectHabitDays({ habits, logsByDate, todayKey, startDate, endDate }) {
  if (startDate == null || endDate == null) {
    return []
  }

  const yesterdayKey = addDaysToDateKey(todayKey, -1)
  const closedEnd = minDateKey(endDate, yesterdayKey)
  if (compareDateKeys(startDate, closedEnd) > 0) {
    return []
  }

  const records = []

  for (const habit of habits) {
    if (!isHabitInHistory(habit)) {
      continue
    }

    const habitStart = maxDateKey(startDate, habit.startDate)
    const habitEnd =
      habit.endDate != null ? minDateKey(closedEnd, habit.endDate) : closedEnd

    if (compareDateKeys(habitStart, habitEnd) > 0) {
      continue
    }

    for (
      let dateKey = habitStart;
      compareDateKeys(dateKey, habitEnd) <= 0;
      dateKey = addDaysToDateKey(dateKey, 1)
    ) {
      if (!isHabitEligibleOn(habit, dateKey)) {
        continue
      }

      const log = readDateLog(logsByDate, dateKey, habit.id)
      const state = deriveHabitDailyState({ habit, dateKey, todayKey, log })
      if (state === DAILY_STATES.NOT_SCHEDULED) {
        continue
      }

      const version = getEffectiveVersion(habit, dateKey)
      records.push({
        habitId: habit.id,
        dateKey,
        state,
        completed: state === DAILY_STATES.COMPLETED,
        log,
        version,
      })
    }
  }

  return records
}

function deriveSummaryFromRecords(records, rangeBounds) {
  const eligibleCount = records.length
  let completedCount = 0

  for (const record of records) {
    if (record.completed) {
      completedCount += 1
    }
  }

  return {
    range: rangeBounds.range,
    startDate: rangeBounds.startDate,
    endDate: rangeBounds.endDate,
    completedCount,
    eligibleCount,
    completionRate: calculateCompletionRate(completedCount, eligibleCount),
    closedDaysInRange: rangeBounds.closedDaysInRange,
    hasEnoughData:
      rangeBounds.closedDaysInRange >= ANALYTICS_MIN_DATA_DAYS &&
      eligibleCount > 0,
  }
}

function deriveWeeklyTrendFromRecords(records, rangeBounds, todayKey) {
  if (!rangeBounds.hasClosedDays) {
    return []
  }

  const countsByWeek = new Map()
  for (const record of records) {
    const weekStart = getMondayOfWeek(record.dateKey)
    let entry = countsByWeek.get(weekStart)
    if (!entry) {
      entry = { completedCount: 0, eligibleCount: 0 }
      countsByWeek.set(weekStart, entry)
    }
    entry.eligibleCount += 1
    if (record.completed) {
      entry.completedCount += 1
    }
  }

  const currentWeekStart = getMondayOfWeek(todayKey)
  const firstWeekStart = getMondayOfWeek(rangeBounds.startDate)
  const buckets = []

  for (
    let weekStart = firstWeekStart;
    compareDateKeys(weekStart, rangeBounds.endDate) <= 0;
    weekStart = addDaysToDateKey(weekStart, 7)
  ) {
    const weekEnd = addDaysToDateKey(weekStart, 6)
    const firstDate = maxDateKey(weekStart, rangeBounds.startDate)
    const lastDate = minDateKey(weekEnd, rangeBounds.endDate)
    const counts = countsByWeek.get(weekStart) ?? {
      completedCount: 0,
      eligibleCount: 0,
    }

    buckets.push({
      weekStart,
      weekEnd,
      firstDate,
      lastDate,
      isCurrentWeek: weekStart === currentWeekStart,
      isPartial: firstDate !== weekStart || lastDate !== weekEnd,
      completedCount: counts.completedCount,
      eligibleCount: counts.eligibleCount,
      completionRate: calculateCompletionRate(
        counts.completedCount,
        counts.eligibleCount,
      ),
    })
  }

  return buckets
}

function derivePerHabitRatesFromRecords(records, habits, logsByDate, todayKey) {
  const countsByHabitId = new Map()

  for (const record of records) {
    let entry = countsByHabitId.get(record.habitId)
    if (!entry) {
      entry = { completedCount: 0, eligibleCount: 0 }
      countsByHabitId.set(record.habitId, entry)
    }
    entry.eligibleCount += 1
    if (record.completed) {
      entry.completedCount += 1
    }
  }

  const rows = []

  for (const habit of habits) {
    const isActive = habit.status === HABIT_STATUSES.ACTIVE
    const counts = countsByHabitId.get(habit.id) ?? {
      completedCount: 0,
      eligibleCount: 0,
    }

    if (!isActive && (!isHabitInHistory(habit) || counts.eligibleCount === 0)) {
      continue
    }

    let currentStreak = null
    let longestStreak = null
    if (isActive) {
      const stats = computeHabitStats({ habit, logsByDate, todayKey })
      currentStreak = stats.currentStreak
      longestStreak = stats.longestStreak
    }

    rows.push({
      habit,
      completedCount: counts.completedCount,
      eligibleCount: counts.eligibleCount,
      completionRate: calculateCompletionRate(
        counts.completedCount,
        counts.eligibleCount,
      ),
      currentStreak,
      longestStreak,
    })
  }

  return rows
}

function deriveWeekdayPatternFromRecords(records) {
  const countsByWeekday = new Map(
    WEEKDAY_KEYS.map((weekdayKey) => [
      weekdayKey,
      { completedCount: 0, eligibleCount: 0 },
    ]),
  )

  for (const record of records) {
    const weekdayKey = getWeekdayKeyFromDateKey(record.dateKey)
    const entry = countsByWeekday.get(weekdayKey)
    entry.eligibleCount += 1
    if (record.completed) {
      entry.completedCount += 1
    }
  }

  return WEEKDAY_KEYS.map((weekdayKey) => {
    const counts = countsByWeekday.get(weekdayKey)
    return {
      weekdayKey,
      completedCount: counts.completedCount,
      eligibleCount: counts.eligibleCount,
      completionRate: calculateCompletionRate(
        counts.completedCount,
        counts.eligibleCount,
      ),
    }
  })
}

function deriveNumericTrendsFromRecords(records, habits, rangeBounds, todayKey) {
  if (!rangeBounds.hasClosedDays) {
    return {
      startDate: null,
      endDate: rangeBounds.endDate,
      windowLimitedTo90Days: false,
      series: [],
    }
  }

  const ninetyDayFloor = addDaysToDateKey(todayKey, -MAX_NUMERIC_TREND_DAYS)
  const windowLimitedTo90Days =
    compareDateKeys(rangeBounds.startDate, ninetyDayFloor) < 0
  const effectiveStartDate = windowLimitedTo90Days
    ? ninetyDayFloor
    : rangeBounds.startDate

  const habitsById = new Map(habits.map((habit) => [habit.id, habit]))
  const seriesByKey = new Map()

  for (const record of records) {
    if (compareDateKeys(record.dateKey, effectiveStartDate) < 0) {
      continue
    }
    if (!record.version || record.version.targetType !== 'numeric') {
      continue
    }
    if (
      !record.log ||
      record.log.value == null ||
      typeof record.log.value !== 'number' ||
      !Number.isFinite(record.log.value)
    ) {
      continue
    }

    const targetUnit = record.version.targetUnit ?? null
    const seriesKey = `${record.habitId}\u0000${targetUnit ?? ''}`
    let entry = seriesByKey.get(seriesKey)
    if (!entry) {
      entry = {
        habit: habitsById.get(record.habitId),
        targetUnit,
        points: [],
      }
      seriesByKey.set(seriesKey, entry)
    }

    entry.points.push({
      dateKey: record.dateKey,
      value: record.log.value,
      targetValue: record.version.targetValue,
      targetUnit,
      completed: record.completed,
    })
  }

  return {
    startDate: effectiveStartDate,
    endDate: rangeBounds.endDate,
    windowLimitedTo90Days,
    series: Array.from(seriesByKey.values()),
  }
}

/**
 * Compute a completion rate percentage rounded to 1 decimal place using integer
 * scaling (`null` when `eligibleCount === 0`, never `0`).
 */
export function calculateCompletionRate(completedCount, eligibleCount) {
  if (!Number.isInteger(eligibleCount) || eligibleCount < 0) {
    throw new Error(
      `Invalid eligibleCount: expected a non-negative integer, got ${String(eligibleCount)}.`,
    )
  }
  if (
    !Number.isInteger(completedCount) ||
    completedCount < 0 ||
    completedCount > eligibleCount
  ) {
    throw new Error(
      `Invalid completedCount: expected an integer between 0 and ${eligibleCount}, got ${String(completedCount)}.`,
    )
  }

  if (eligibleCount === 0) {
    return null
  }

  return Math.round((completedCount * 1000) / eligibleCount) / 10
}

/**
 * Resolve the clamped closed date bounds `[startDate, yesterday]` and closed
 * calendar day count for an analytics reporting range.
 */
export function resolveAnalyticsDateRange({
  range = ANALYTICS_RANGES.THIRTY_DAYS,
  habits,
  todayKey,
} = {}) {
  validateRange(range)
  validateHabitList(habits)
  parseDateKey(todayKey)
  return resolveRangeInternal({ range, habits, todayKey })
}

function runAnalyticsPass({ habits, logsByDate, todayKey, range }) {
  validateCommonInputs({ habits, logsByDate, todayKey, range })
  const rangeBounds = resolveRangeInternal({ range, habits, todayKey })
  const records = collectHabitDays({
    habits,
    logsByDate,
    todayKey,
    startDate: rangeBounds.startDate,
    endDate: rangeBounds.endDate,
  })
  return { rangeBounds, records }
}

/**
 * Compute overall closed-day completion counts, rate, day count, and the
 * 7-day data sufficiency flag across the clamped reporting window.
 */
export function getOverallCompletionSummary({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { rangeBounds, records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })
  return deriveSummaryFromRecords(records, rangeBounds)
}

/**
 * Compute Monday-first weekly completion buckets over the clamped closed window,
 * marking partial left-edge and current-week buckets.
 */
export function getWeeklyCompletionTrend({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { rangeBounds, records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })
  return deriveWeeklyTrendFromRecords(records, rangeBounds, todayKey)
}

/**
 * Compute per-habit completion counts, rate, and (for active habits only)
 * streaks from `computeHabitStats`, including archived habits with eligible
 * closed days in the range.
 */
export function getPerHabitCompletionRates({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })
  return derivePerHabitRatesFromRecords(records, habits, logsByDate, todayKey)
}

/**
 * Compute closed-day completion counts and rates grouped by Monday-first weekday
 * across all eligible habit opportunities in the clamped reporting window.
 */
export function getWeekdayPattern({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })
  return deriveWeekdayPatternFromRecords(records)
}

/**
 * Extract daily numeric log trend series per habit and `targetUnit` over at
 * most the last 90 closed days, omitting missing or null-value logs.
 */
export function getNumericValueTrends({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { rangeBounds, records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })
  return deriveNumericTrendsFromRecords(records, habits, rangeBounds, todayKey)
}

/**
 * Compute all MVP analytics summary counts and chart series in one history
 * pass over the clamped closed window.
 */
export function computeAnalyticsReport({
  habits,
  logsByDate,
  todayKey,
  range = ANALYTICS_RANGES.THIRTY_DAYS,
} = {}) {
  const { rangeBounds, records } = runAnalyticsPass({
    habits,
    logsByDate,
    todayKey,
    range,
  })

  return {
    summary: deriveSummaryFromRecords(records, rangeBounds),
    weeklyTrend: deriveWeeklyTrendFromRecords(records, rangeBounds, todayKey),
    perHabitRates: derivePerHabitRatesFromRecords(
      records,
      habits,
      logsByDate,
      todayKey,
    ),
    weekdayPattern: deriveWeekdayPatternFromRecords(records),
    numericTrends: deriveNumericTrendsFromRecords(
      records,
      habits,
      rangeBounds,
      todayKey,
    ),
  }
}
