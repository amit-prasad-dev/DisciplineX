import { compareDateKeys } from '../../utils/date.js'
import {
  deriveHabitDailyState,
  getDailySummary,
} from '../dailyTracking/dailyState.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import { isHabitEligibleOn } from '../habits/habitSchedule.js'
import { isHabitInHistory } from './habitStats.js'

export const DAY_AGGREGATE_STATES = Object.freeze({
  ALL_COMPLETED: 'allCompleted',
  SOME_COMPLETED: 'someCompleted',
  NONE_COMPLETED: 'noneCompleted',
  PENDING: 'pending',
  UPCOMING: 'upcoming',
  NONE_SCHEDULED: 'noneScheduled',
})

export const DAY_AGGREGATE_LABELS = Object.freeze({
  [DAY_AGGREGATE_STATES.ALL_COMPLETED]: 'All completed',
  [DAY_AGGREGATE_STATES.SOME_COMPLETED]: 'Some completed',
  [DAY_AGGREGATE_STATES.NONE_COMPLETED]: 'None completed',
  [DAY_AGGREGATE_STATES.PENDING]: 'Pending',
  [DAY_AGGREGATE_STATES.UPCOMING]: 'Upcoming',
  [DAY_AGGREGATE_STATES.NONE_SCHEDULED]: 'No habits scheduled',
})

/**
 * Derive the aggregate completion state and eligible habit entries for a
 * single `dateKey` relative to `todayKey`, including archived habits for dates
 * they were eligible.
 */
export function getDayAggregate({
  habits,
  logsByDate,
  dateKey,
  todayKey,
} = {}) {
  if (!Array.isArray(habits)) {
    throw new Error('getDayAggregate requires a habits array.')
  }
  if (!logsByDate || typeof logsByDate !== 'object' || Array.isArray(logsByDate)) {
    throw new Error('Invalid logsByDate: expected a plain object.')
  }

  const dayComparison = compareDateKeys(dateKey, todayKey)
  const dateMap = logsByDate[dateKey]
  if (
    dateMap != null &&
    (typeof dateMap !== 'object' || Array.isArray(dateMap))
  ) {
    throw new Error(`Invalid logsByDate["${dateKey}"]: expected a plain object.`)
  }

  const entries = []
  for (const habit of habits) {
    if (!isHabitInHistory(habit) || !isHabitEligibleOn(habit, dateKey)) {
      continue
    }

    const log =
      dateMap && Object.hasOwn(dateMap, habit.id)
        ? (dateMap[habit.id] ?? null)
        : null
    const state = deriveHabitDailyState({ habit, dateKey, todayKey, log })

    entries.push({
      habit,
      state,
      log,
      isArchived: habit.status === HABIT_STATUSES.ARCHIVED,
    })
  }

  const { scheduledCount, completedCount } = getDailySummary(entries)

  let aggregateState
  if (scheduledCount === 0) {
    aggregateState = DAY_AGGREGATE_STATES.NONE_SCHEDULED
  } else if (dayComparison > 0) {
    aggregateState = DAY_AGGREGATE_STATES.UPCOMING
  } else if (completedCount === scheduledCount) {
    aggregateState = DAY_AGGREGATE_STATES.ALL_COMPLETED
  } else if (completedCount > 0) {
    aggregateState = DAY_AGGREGATE_STATES.SOME_COMPLETED
  } else if (dayComparison < 0) {
    aggregateState = DAY_AGGREGATE_STATES.NONE_COMPLETED
  } else {
    aggregateState = DAY_AGGREGATE_STATES.PENDING
  }

  return {
    state: aggregateState,
    completedCount,
    scheduledCount,
    entries,
  }
}
