import { compareDateKeys } from '../../utils/date.js'
import { isHabitScheduledOn } from '../habits/habitSchedule.js'
import { DAILY_STATES } from './dailyConstants.js'

const SCHEDULED_STATE_SET = new Set([
  DAILY_STATES.COMPLETED,
  DAILY_STATES.MISSED,
  DAILY_STATES.PENDING,
  DAILY_STATES.UPCOMING,
])

const VALID_STATE_SET = new Set(Object.values(DAILY_STATES))

function assertValidHabit(habit) {
  if (
    !habit ||
    typeof habit !== 'object' ||
    Array.isArray(habit) ||
    typeof habit.id !== 'string' ||
    habit.id.length === 0
  ) {
    throw new Error('Invalid habit: expected a habit object with a non-empty id.')
  }
}

function assertValidOptionalLog(log, habitId, dateKey) {
  if (log === undefined || log === null) {
    return
  }
  if (typeof log !== 'object' || Array.isArray(log)) {
    throw new Error('Invalid log: expected a daily log object or null.')
  }
  if (log.habitId !== habitId || log.date !== dateKey) {
    throw new Error(
      'Log mismatch: log habitId and date must match the habit and dateKey.',
    )
  }
}

/**
 * Derive the daily state of a habit on a given dateKey relative to todayKey.
 * States are derived purely and never stored.
 */
export function deriveHabitDailyState({ habit, dateKey, todayKey, log = null } = {}) {
  assertValidHabit(habit)
  const dayComparison = compareDateKeys(dateKey, todayKey)
  assertValidOptionalLog(log, habit.id, dateKey)

  if (!isHabitScheduledOn(habit, dateKey)) {
    return DAILY_STATES.NOT_SCHEDULED
  }

  if (dayComparison > 0) {
    return DAILY_STATES.UPCOMING
  }

  if (log && log.completed === true) {
    return DAILY_STATES.COMPLETED
  }

  if (dayComparison < 0) {
    return DAILY_STATES.MISSED
  }

  return DAILY_STATES.PENDING
}

/**
 * Compute scheduled and completed counts from derived tracker entries
 * without mutating the input array.
 */
export function getDailySummary(entries) {
  if (!Array.isArray(entries)) {
    throw new Error('getDailySummary requires an array of entries.')
  }

  let scheduledCount = 0
  let completedCount = 0

  for (const entry of entries) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.state !== 'string' ||
      !VALID_STATE_SET.has(entry.state)
    ) {
      throw new Error('Invalid tracker entry: expected an object with a known daily state.')
    }

    if (SCHEDULED_STATE_SET.has(entry.state)) {
      scheduledCount += 1
    }
    if (entry.state === DAILY_STATES.COMPLETED) {
      completedCount += 1
    }
  }

  return { scheduledCount, completedCount }
}
