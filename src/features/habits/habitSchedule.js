import { getWeekdayKeyFromDateKey, parseDateKey } from '../../utils/date.js'

/**
 * Return the habit version effective on `dateKey` (the version with the
 * latest `effectiveFrom` <= `dateKey`), or `null` if `dateKey` precedes all
 * versions. Does not depend on the ordering of `habit.versions`.
 */
export function getEffectiveVersion(habit, dateKey) {
  parseDateKey(dateKey)

  if (!habit || !Array.isArray(habit.versions)) {
    throw new Error('Invalid habit: expected an object with a versions array')
  }

  let effectiveVersion = null

  for (const version of habit.versions) {
    parseDateKey(version.effectiveFrom)
    if (
      version.effectiveFrom <= dateKey &&
      (!effectiveVersion || version.effectiveFrom > effectiveVersion.effectiveFrom)
    ) {
      effectiveVersion = version
    }
  }

  return effectiveVersion
}

/**
 * Return true if `habit` is scheduled on `dateKey` (within `[startDate, endDate]`
 * and matching the effective version's frequency). Does not inspect `status`
 * (archived state is handled separately).
 */
export function isHabitScheduledOn(habit, dateKey) {
  parseDateKey(dateKey)

  if (!habit || typeof habit !== 'object') {
    throw new Error('Invalid habit: expected a habit object')
  }

  parseDateKey(habit.startDate)
  if (habit.endDate != null) {
    parseDateKey(habit.endDate)
  }

  if (dateKey < habit.startDate) {
    return false
  }

  if (habit.endDate != null && dateKey > habit.endDate) {
    return false
  }

  const version = getEffectiveVersion(habit, dateKey)
  if (!version) {
    return false
  }

  if (version.frequencyType === 'daily') {
    return true
  }

  if (version.frequencyType === 'selected_weekdays') {
    if (!Array.isArray(version.scheduledWeekdays) || version.scheduledWeekdays.length === 0) {
      return false
    }
    const weekday = getWeekdayKeyFromDateKey(dateKey)
    return version.scheduledWeekdays.includes(weekday)
  }

  throw new Error(
    `Unsupported frequencyType: "${String(version.frequencyType)}"`,
  )
}

/**
 * Return true if `dateKey` falls inside any `[from, to)` interval in `habit.archivePeriods`
 * (where `to === null` represents an open-ended period). Missing `archivePeriods` counts as `[]`.
 * Does not inspect `habit.status`.
 */
export function isInArchivePeriod(habit, dateKey) {
  parseDateKey(dateKey)

  if (!habit || typeof habit !== 'object') {
    throw new Error('Invalid habit: expected a habit object')
  }

  if (habit.archivePeriods == null) {
    return false
  }
  if (!Array.isArray(habit.archivePeriods)) {
    throw new Error('Invalid habit: expected archivePeriods to be an array')
  }

  for (const period of habit.archivePeriods) {
    if (!period || typeof period !== 'object') {
      throw new Error('Invalid archive period: expected an object')
    }
    parseDateKey(period.from)
    if (period.to !== null) {
      parseDateKey(period.to)
      if (period.to < period.from) {
        throw new Error('Invalid archive period: to cannot be earlier than from')
      }
    }
    if (period.from <= dateKey && (period.to === null || dateKey < period.to)) {
      return true
    }
  }

  return false
}

/**
 * Return true if `habit` is scheduled on `dateKey` and not excluded by `archivePeriods`.
 * Does not inspect `habit.status`.
 */
export function isHabitEligibleOn(habit, dateKey) {
  return (
    isHabitScheduledOn(habit, dateKey) && !isInArchivePeriod(habit, dateKey)
  )
}
