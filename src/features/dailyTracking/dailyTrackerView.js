import { addDaysToDateKey, parseDateKey } from '../../utils/date.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'

/**
 * Compute valid inclusive [min, max] YYYY-MM-DD bounds for Daily Tracker navigation.
 * min is the earliest startDate among active habits, clamped to at most todayKey.
 * max is always todayKey + 30 days.
 */
export function getDateNavLimits({ habits, todayKey } = {}) {
  parseDateKey(todayKey)
  if (!Array.isArray(habits)) {
    throw new Error('getDateNavLimits requires a habits array.')
  }

  let earliestStart = null
  for (const habit of habits) {
    if (!habit || habit.status !== HABIT_STATUSES.ACTIVE) {
      continue
    }
    parseDateKey(habit.startDate)
    if (earliestStart === null || habit.startDate < earliestStart) {
      earliestStart = habit.startDate
    }
  }

  const min =
    earliestStart !== null && earliestStart < todayKey ? earliestStart : todayKey
  const max = addDaysToDateKey(todayKey, 30)

  return { min, max }
}

/**
 * Format the header line summarizing scheduled or completed counts for dateKey.
 */
export function formatDailyTrackerHeader({ summary, dateKey, todayKey } = {}) {
  parseDateKey(dateKey)
  parseDateKey(todayKey)

  const scheduledCount = summary?.scheduledCount ?? 0
  const completedCount = summary?.completedCount ?? 0

  if (scheduledCount === 0) {
    return 'No habits are scheduled for this date.'
  }

  if (dateKey > todayKey) {
    return scheduledCount === 1
      ? '1 habit scheduled'
      : `${scheduledCount} habits scheduled`
  }

  return `${completedCount} of ${scheduledCount} completed`
}

/**
 * Format user-visible progress text for a Daily Tracker row.
 */
export function formatLogProgress(entry) {
  if (!entry || !entry.version) {
    return 'Not started'
  }

  const { version, log } = entry

  if (version.targetType === 'numeric') {
    if (log && log.value !== null && log.value !== undefined) {
      const unitSuffix = version.targetUnit ? ` ${version.targetUnit}` : ''
      return `${log.value} of ${version.targetValue}${unitSuffix}`
    }
    if (log && log.completed === true) {
      return 'Completed'
    }
    return 'Not started'
  }

  return log && log.completed === true ? 'Completed' : 'Not started'
}

/**
 * Build a concise screen-reader announcement after a saveLog call succeeds.
 */
export function buildSaveAnnouncement({ habit, version, log, changed = true }) {
  if (changed === false) {
    return `${habit.name} is already saved`
  }

  if (version.targetType === 'numeric') {
    const unitSuffix = version.targetUnit ? ` ${version.targetUnit}` : ''
    return `${habit.name} saved: ${log.value} of ${version.targetValue}${unitSuffix}`
  }

  return log.completed
    ? `${habit.name} marked as completed`
    : `${habit.name} marked as not completed`
}

/**
 * Format a persistent, non-leaking notice for malformed stored dailyLog documents.
 * Lists document IDs only, never log content.
 */
export function getInvalidLogsNotice(invalid) {
  if (!Array.isArray(invalid) || invalid.length === 0) {
    return null
  }

  const count = invalid.length
  const summary =
    count === 1
      ? "1 saved daily log couldn't be read and is hidden."
      : `${count} saved daily logs couldn't be read and are hidden.`

  const ids = invalid
    .map((entry) => (typeof entry?.id === 'string' ? entry.id : ''))
    .filter(Boolean)

  return {
    summary,
    idsLine: ids.length > 0 ? `Document IDs: ${ids.join(', ')}` : '',
  }
}
