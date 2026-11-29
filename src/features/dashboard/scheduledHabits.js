import { parseDateKey } from '../../utils/date.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import { isHabitScheduledOn } from '../habits/habitSchedule.js'

/**
 * Return active habits scheduled on `dateKey`, preserving store order.
 * Does not mutate the input array or habit objects.
 */
export function getHabitsScheduledOn(habits, dateKey) {
  parseDateKey(dateKey)

  if (!Array.isArray(habits)) {
    return []
  }

  return habits.filter(
    (habit) =>
      habit &&
      habit.status === HABIT_STATUSES.ACTIVE &&
      isHabitScheduledOn(habit, dateKey),
  )
}

/**
 * Determine which ready-state content variant the Dashboard should display.
 */
export function getDashboardContentState(habits, scheduledToday) {
  if (!Array.isArray(habits) || habits.length === 0) {
    return 'noHabits'
  }

  const hasActiveHabit = habits.some(
    (habit) => habit && habit.status === HABIT_STATUSES.ACTIVE,
  )
  if (!hasActiveHabit) {
    return 'noActiveHabits'
  }

  if (!Array.isArray(scheduledToday) || scheduledToday.length === 0) {
    return 'noneScheduledToday'
  }

  return 'list'
}
