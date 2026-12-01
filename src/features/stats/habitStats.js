import {
  addDaysToDateKey,
  compareDateKeys,
  parseDateKey,
} from '../../utils/date.js'
import { DAILY_STATES } from '../dailyTracking/dailyConstants.js'
import { deriveHabitDailyState } from '../dailyTracking/dailyState.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'

function assertPlainObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid ${name}: expected a plain object.`)
  }
}

function readDateLog(logsByDate, dateKey, habitId) {
  const dateMap = logsByDate[dateKey]
  if (dateMap == null) {
    return null
  }
  assertPlainObject(dateMap, `logsByDate["${dateKey}"]`)
  return Object.hasOwn(dateMap, habitId) ? (dateMap[habitId] ?? null) : null
}

/**
 * Return true if `habit` belongs in historical statistics and Calendar views.
 * Excludes only legacy archived habits (status `'archived'` with no archive
 * periods or whose latest period is already closed).
 */
export function isHabitInHistory(habit) {
  assertPlainObject(habit, 'habit')
  if (typeof habit.status !== 'string' || habit.status.length === 0) {
    throw new Error('Invalid habit: expected a non-empty status string.')
  }

  if (habit.status !== HABIT_STATUSES.ARCHIVED) {
    return true
  }

  const periods = habit.archivePeriods ?? []
  if (!Array.isArray(periods) || periods.length === 0) {
    return false
  }

  const lastPeriod = periods[periods.length - 1]
  return Boolean(
    lastPeriod &&
      typeof lastPeriod === 'object' &&
      !Array.isArray(lastPeriod) &&
      lastPeriod.to === null,
  )
}

/**
 * Walk a habit's scheduled history from `habit.startDate` through
 * `min(habit.endDate ?? todayKey, todayKey)` to compute streaks, closed-day
 * completion counts and rate, and today's derived state.
 */
export function computeHabitStats({ habit, logsByDate, todayKey } = {}) {
  const inHistory = isHabitInHistory(habit)
  if (typeof habit.id !== 'string' || habit.id.length === 0) {
    throw new Error('Invalid habit: expected a non-empty id.')
  }
  parseDateKey(habit.startDate)
  if (habit.endDate != null) {
    parseDateKey(habit.endDate)
  }
  assertPlainObject(logsByDate, 'logsByDate')
  parseDateKey(todayKey)

  if (!inHistory) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: DAILY_STATES.NOT_SCHEDULED,
    }
  }

  const last =
    habit.endDate != null && compareDateKeys(habit.endDate, todayKey) < 0
      ? habit.endDate
      : todayKey

  let currentStreak = 0
  let longestStreak = 0
  let eligibleClosedDays = 0
  let completedClosedDays = 0
  let todayState = null

  for (
    let date = habit.startDate;
    compareDateKeys(date, last) <= 0;
    date = addDaysToDateKey(date, 1)
  ) {
    const log = readDateLog(logsByDate, date, habit.id)
    const state = deriveHabitDailyState({ habit, dateKey: date, todayKey, log })

    if (date === todayKey) {
      todayState = state
    }

    if (state === DAILY_STATES.NOT_SCHEDULED) {
      continue
    }

    if (state === DAILY_STATES.COMPLETED) {
      currentStreak += 1
      if (currentStreak > longestStreak) {
        longestStreak = currentStreak
      }
      if (compareDateKeys(date, todayKey) < 0) {
        eligibleClosedDays += 1
        completedClosedDays += 1
      }
      continue
    }

    if (state === DAILY_STATES.MISSED) {
      currentStreak = 0
      eligibleClosedDays += 1
      continue
    }

    if (state !== DAILY_STATES.PENDING) {
      throw new Error(`Unexpected daily state in history walk: "${state}"`)
    }
  }

  if (todayState === null) {
    const todayLog = readDateLog(logsByDate, todayKey, habit.id)
    todayState = deriveHabitDailyState({
      habit,
      dateKey: todayKey,
      todayKey,
      log: todayLog,
    })
  }

  const completionRate =
    eligibleClosedDays === 0
      ? null
      : Math.round((completedClosedDays * 1000) / eligibleClosedDays) / 10

  return {
    currentStreak,
    longestStreak,
    eligibleClosedDays,
    completedClosedDays,
    completionRate,
    todayState,
  }
}

/**
 * Compute streak and completion rate summaries for all active habits,
 * preserving their input order and excluding archived habits.
 */
export function getActiveHabitStreaks({ habits, logsByDate, todayKey } = {}) {
  if (!Array.isArray(habits)) {
    throw new Error('getActiveHabitStreaks requires a habits array.')
  }
  assertPlainObject(logsByDate, 'logsByDate')
  parseDateKey(todayKey)

  const results = []
  for (const habit of habits) {
    isHabitInHistory(habit)
    if (habit.status !== HABIT_STATUSES.ACTIVE) {
      continue
    }
    const stats = computeHabitStats({ habit, logsByDate, todayKey })
    results.push({
      habit,
      currentStreak: stats.currentStreak,
      longestStreak: stats.longestStreak,
      completionRate: stats.completionRate,
    })
  }

  return results
}

/**
 * Format a completion rate percentage (`null` or finite `0..100`) rounded to
 * one decimal place without a trailing `.0`, or `'—'` when `null`.
 */
export function formatCompletionRate(rate) {
  if (rate === null) {
    return '—'
  }
  if (
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 100
  ) {
    throw new Error(
      'Invalid completion rate: expected null or a finite number between 0 and 100.',
    )
  }

  // Shift in base-10 string form so exact decimal halves like 33.35 round up consistently.
  const rateStr = rate.toString()
  const tenths =
    rateStr.includes('e') || rateStr.includes('E')
      ? Math.round(rate * 10)
      : Math.round(Number(`${rateStr}e1`))
  const rounded = tenths === 0 ? 0 : tenths / 10
  return `${rounded}%`
}
