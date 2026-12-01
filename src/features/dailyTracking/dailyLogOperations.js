import { compareDateKeys, parseDateKey } from '../../utils/date.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import {
  getEffectiveVersion,
  isHabitEligibleOn,
  isHabitScheduledOn,
  isInArchivePeriod,
} from '../habits/habitSchedule.js'
import { HABIT_ID_PATTERN, MAX_NUMERIC_VALUE } from './dailyConstants.js'
import { deriveHabitDailyState } from './dailyState.js'

export const LOG_EDITABILITY_REASONS = Object.freeze({
  ARCHIVED: 'archived',
  BEFORE_START: 'before-start',
  AFTER_END: 'after-end',
  FUTURE: 'future',
  ARCHIVE_PERIOD: 'archive-period',
  NOT_SCHEDULED: 'not-scheduled',
})

export const LOG_EDITABILITY_MESSAGES = Object.freeze({
  [LOG_EDITABILITY_REASONS.ARCHIVED]:
    'Restore this habit before logging or editing records.',
  [LOG_EDITABILITY_REASONS.BEFORE_START]:
    'This habit had not started yet on the selected date.',
  [LOG_EDITABILITY_REASONS.AFTER_END]:
    'This habit had already ended before the selected date.',
  [LOG_EDITABILITY_REASONS.FUTURE]: 'Future dates cannot be logged yet.',
  [LOG_EDITABILITY_REASONS.ARCHIVE_PERIOD]:
    'This habit was archived on the selected date.',
  [LOG_EDITABILITY_REASONS.NOT_SCHEDULED]:
    'This habit is not scheduled on the selected date.',
})

const INVALID_NUMERIC_VALUE_ERROR = 'Enter a number between 0 and 100,000.'
const STRICT_DECIMAL_STRING_PATTERN = /^(\d+(\.\d*)?|\.\d+)$/

function assertValidHabitObject(habit) {
  if (
    !habit ||
    typeof habit !== 'object' ||
    Array.isArray(habit) ||
    typeof habit.id !== 'string' ||
    habit.id.length === 0
  ) {
    throw new Error('Invalid habit: expected a habit object with a non-empty id.')
  }
  parseDateKey(habit.startDate)
  if (habit.endDate != null) {
    parseDateKey(habit.endDate)
  }
}

function roundDecimalStringToTwo(decimalStr) {
  const [rawInt = '0', rawFrac = ''] = decimalStr.split('.')
  const intDigits = rawInt.length === 0 ? '0' : rawInt

  if (rawFrac.length <= 2) {
    const exact = Number(decimalStr)
    return { ok: true, value: exact === 0 ? 0 : exact }
  }

  // Round using exact integer arithmetic at 10^-2 scale so values like "1.005" become 1.01 cleanly.
  const scaled = Number(intDigits) * 100 + Number(rawFrac.slice(0, 2))
  const carry = Number(rawFrac[2]) >= 5 ? 1 : 0
  const rounded = (scaled + carry) / 100
  return { ok: true, value: rounded === 0 ? 0 : rounded }
}

/**
 * Build the deterministic Firestore document ID `{dateKey}_{habitId}`.
 */
export function buildDailyLogId(dateKey, habitId) {
  parseDateKey(dateKey)
  if (typeof habitId !== 'string' || !HABIT_ID_PATTERN.test(habitId)) {
    throw new Error(
      'Invalid habitId: expected 1..128 alphanumeric characters with no underscores.',
    )
  }
  return `${dateKey}_${habitId}`
}

/**
 * Check whether a habit log for dateKey may be created or edited relative to todayKey.
 * Checks follow a fixed priority: archived -> before-start -> after-end -> future -> not-scheduled.
 */
export function getLogEditability({ habit, dateKey, todayKey } = {}) {
  assertValidHabitObject(habit)
  const dayComparison = compareDateKeys(dateKey, todayKey)

  if (habit.status !== HABIT_STATUSES.ACTIVE) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVED }
  }

  if (dateKey < habit.startDate) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.BEFORE_START }
  }

  if (habit.endDate != null && dateKey > habit.endDate) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.AFTER_END }
  }

  if (dayComparison > 0) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.FUTURE }
  }

  if (isInArchivePeriod(habit, dateKey)) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVE_PERIOD }
  }

  if (!isHabitScheduledOn(habit, dateKey)) {
    return { editable: false, reason: LOG_EDITABILITY_REASONS.NOT_SCHEDULED }
  }

  return { editable: true }
}

/**
 * Validate and normalize a numeric log value within 0..100000, rounding to 2 decimal places.
 */
export function normalizeLogValue(raw) {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!STRICT_DECIMAL_STRING_PATTERN.test(trimmed)) {
      return { ok: false, error: INVALID_NUMERIC_VALUE_ERROR }
    }

    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_NUMERIC_VALUE) {
      return { ok: false, error: INVALID_NUMERIC_VALUE_ERROR }
    }

    return roundDecimalStringToTwo(trimmed)
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || raw > MAX_NUMERIC_VALUE) {
      return { ok: false, error: INVALID_NUMERIC_VALUE_ERROR }
    }

    const normalizedZero = raw === 0 ? 0 : raw
    const str = String(normalizedZero)
    if (str.includes('e') || str.includes('E')) {
      const rounded = Math.round(normalizedZero * 100) / 100
      return { ok: true, value: rounded === 0 ? 0 : rounded }
    }

    return roundDecimalStringToTwo(str)
  }

  return { ok: false, error: INVALID_NUMERIC_VALUE_ERROR }
}

function assertValidExistingLog(existingLog, habitId, dateKey) {
  if (existingLog === undefined || existingLog === null) {
    return
  }
  if (typeof existingLog !== 'object' || Array.isArray(existingLog)) {
    throw new Error('Invalid existingLog: expected a daily log object or null.')
  }
  if (existingLog.habitId !== habitId || existingLog.date !== dateKey) {
    throw new Error(
      'existingLog mismatch: habitId and date must match the habit and dateKey.',
    )
  }
  if (
    typeof existingLog.createdAt !== 'string' ||
    existingLog.createdAt.length === 0 ||
    typeof existingLog.updatedAt !== 'string' ||
    existingLog.updatedAt.length === 0 ||
    typeof existingLog.nameSnapshot !== 'string' ||
    existingLog.nameSnapshot.length === 0
  ) {
    throw new Error(
      'Invalid existingLog: createdAt, updatedAt, and nameSnapshot must be non-empty strings.',
    )
  }
}

/**
 * Validate and produce the next immutable domain log for a habit and dateKey without mutating inputs.
 */
export function saveDailyLog(
  { habit, dateKey, existingLog = null, input } = {},
  { todayKey, now } = {},
) {
  assertValidHabitObject(habit)
  compareDateKeys(dateKey, todayKey)
  if (typeof now !== 'string' || now.trim().length === 0) {
    throw new Error('saveDailyLog requires a non-empty ISO timestamp string `now`.')
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('saveDailyLog requires an input object.')
  }
  assertValidExistingLog(existingLog, habit.id, dateKey)

  const editability = getLogEditability({ habit, dateKey, todayKey })
  if (!editability.editable) {
    return {
      ok: false,
      errors: { form: LOG_EDITABILITY_MESSAGES[editability.reason] },
    }
  }

  const effectiveVersion = getEffectiveVersion(habit, dateKey)
  if (!effectiveVersion) {
    throw new Error('Unable to resolve an effective version for an editable date.')
  }

  let completed
  let value

  if (effectiveVersion.targetType === 'boolean') {
    if (
      typeof input.completed !== 'boolean' ||
      (Object.hasOwn(input, 'value') && input.value !== undefined)
    ) {
      throw new Error(
        'Boolean habit target requires { completed: boolean } input without value.',
      )
    }
    completed = input.completed
    value = null
  } else if (effectiveVersion.targetType === 'numeric') {
    if (
      !Object.hasOwn(input, 'value') ||
      (Object.hasOwn(input, 'completed') && input.completed !== undefined)
    ) {
      throw new Error('Numeric habit target requires { value } input.')
    }
    const normalized = normalizeLogValue(input.value)
    if (!normalized.ok) {
      return { ok: false, errors: { value: normalized.error } }
    }
    value = normalized.value
    completed = value >= effectiveVersion.targetValue
  } else {
    throw new Error(
      `Unsupported targetType: "${String(effectiveVersion.targetType)}"`,
    )
  }

  const targetTypeSnapshot = effectiveVersion.targetType
  const targetValueSnapshot =
    targetTypeSnapshot === 'numeric' ? effectiveVersion.targetValue : null
  const targetUnitSnapshot =
    targetTypeSnapshot === 'numeric' ? (effectiveVersion.targetUnit ?? null) : null
  const nameSnapshot = existingLog ? existingLog.nameSnapshot : habit.name

  const unchanged =
    existingLog !== null &&
    existingLog.habitId === habit.id &&
    existingLog.date === dateKey &&
    existingLog.completed === completed &&
    existingLog.value === value &&
    existingLog.nameSnapshot === nameSnapshot &&
    existingLog.targetTypeSnapshot === targetTypeSnapshot &&
    existingLog.targetValueSnapshot === targetValueSnapshot &&
    existingLog.targetUnitSnapshot === targetUnitSnapshot

  if (unchanged) {
    return { ok: true, log: existingLog, changed: false }
  }

  const createdAt = existingLog ? existingLog.createdAt : now
  const updatedAt = existingLog
    ? existingLog.updatedAt > now
      ? existingLog.updatedAt
      : now
    : now

  return {
    ok: true,
    changed: true,
    log: {
      habitId: habit.id,
      date: dateKey,
      completed,
      value,
      nameSnapshot,
      targetTypeSnapshot,
      targetValueSnapshot,
      targetUnitSnapshot,
      createdAt,
      updatedAt,
    },
  }
}

/**
 * Build Daily Tracker entries for active habits scheduled on dateKey in their existing order.
 */
export function getTrackerEntries({
  habits,
  logsByHabitId = {},
  dateKey,
  todayKey,
} = {}) {
  if (!Array.isArray(habits)) {
    throw new Error('getTrackerEntries requires a habits array.')
  }
  if (
    !logsByHabitId ||
    typeof logsByHabitId !== 'object' ||
    Array.isArray(logsByHabitId)
  ) {
    throw new Error('getTrackerEntries requires logsByHabitId as a plain object.')
  }

  compareDateKeys(dateKey, todayKey)

  const entries = []
  for (const habit of habits) {
    assertValidHabitObject(habit)
    if (habit.status !== HABIT_STATUSES.ACTIVE) {
      continue
    }
    if (!isHabitEligibleOn(habit, dateKey)) {
      continue
    }

    const version = getEffectiveVersion(habit, dateKey)
    const log = Object.hasOwn(logsByHabitId, habit.id)
      ? (logsByHabitId[habit.id] ?? null)
      : null
    const state = deriveHabitDailyState({ habit, dateKey, todayKey, log })
    const editability = getLogEditability({ habit, dateKey, todayKey })

    entries.push({
      habit,
      version,
      log,
      state,
      editability,
    })
  }

  return entries
}
