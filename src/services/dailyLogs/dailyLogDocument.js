import {
  HABIT_ID_PATTERN,
  MAX_NUMERIC_VALUE,
} from '../../features/dailyTracking/dailyConstants.js'
import {
  buildDailyLogId,
  normalizeLogValue,
} from '../../features/dailyTracking/dailyLogOperations.js'
import { HABIT_FIELD_LIMITS, TARGET_TYPES } from '../../features/habits/habitConstants.js'
import {
  hasExactKeys,
  isCanonicalOptionalString,
  isPlainObject,
  isStrictIsoUtcTimestamp,
  isValidDateKey,
} from '../../features/habits/habitValidation.js'

const DAILY_LOG_KEYS = Object.freeze([
  'schemaVersion',
  'habitId',
  'date',
  'completed',
  'value',
  'nameSnapshot',
  'targetTypeSnapshot',
  'targetValueSnapshot',
  'targetUnitSnapshot',
  'createdAt',
  'updatedAt',
])
const DAILY_LOG_KEY_SET = new Set(DAILY_LOG_KEYS)

/**
 * Map a domain daily log object into a plain, deep-copied Firestore payload
 * containing schemaVersion: 1, no id field, and no undefined values.
 */
export function dailyLogToDocument(log) {
  if (!isPlainObject(log)) {
    throw new TypeError('Invalid daily log: expected a log object.')
  }

  return {
    schemaVersion: 1,
    habitId: log.habitId,
    date: log.date,
    completed: log.completed,
    value: log.value ?? null,
    nameSnapshot: log.nameSnapshot,
    targetTypeSnapshot: log.targetTypeSnapshot,
    targetValueSnapshot: log.targetValueSnapshot ?? null,
    targetUnitSnapshot: log.targetUnitSnapshot ?? null,
    createdAt: log.createdAt,
    updatedAt: log.updatedAt,
  }
}

/**
 * Strictly validate a canonical stored Firestore daily log document into
 * { ok: true, log } or { ok: false, reason } without leaking document content.
 */
export function documentToDailyLog(id, data) {
  if (!isPlainObject(data)) {
    return { ok: false, reason: 'not-an-object' }
  }

  const keysCheck = hasExactKeys(data, DAILY_LOG_KEYS, DAILY_LOG_KEY_SET)
  if (!keysCheck.ok) {
    return keysCheck
  }

  if (data.schemaVersion !== 1) {
    return { ok: false, reason: 'invalid-schema-version' }
  }

  if (typeof data.habitId !== 'string' || !HABIT_ID_PATTERN.test(data.habitId)) {
    return { ok: false, reason: 'invalid-habit-id' }
  }

  if (!isValidDateKey(data.date)) {
    return { ok: false, reason: 'invalid-date' }
  }

  const expectedId = buildDailyLogId(data.date, data.habitId)
  if (typeof id !== 'string' || id !== expectedId) {
    return { ok: false, reason: 'id-mismatch' }
  }

  if (typeof data.completed !== 'boolean') {
    return { ok: false, reason: 'invalid-completed' }
  }

  if (
    typeof data.nameSnapshot !== 'string' ||
    data.nameSnapshot.length === 0 ||
    data.nameSnapshot.trim() !== data.nameSnapshot ||
    data.nameSnapshot.length > HABIT_FIELD_LIMITS.nameMaxLength
  ) {
    return { ok: false, reason: 'invalid-name-snapshot' }
  }

  if (!TARGET_TYPES.includes(data.targetTypeSnapshot)) {
    return { ok: false, reason: 'invalid-target-type-snapshot' }
  }

  if (data.targetTypeSnapshot === 'boolean') {
    if (data.value !== null) {
      return { ok: false, reason: 'invalid-value' }
    }
    if (data.targetValueSnapshot !== null) {
      return { ok: false, reason: 'invalid-target-value-snapshot' }
    }
    if (data.targetUnitSnapshot !== null) {
      return { ok: false, reason: 'invalid-target-unit-snapshot' }
    }
  } else {
    if (typeof data.value !== 'number') {
      return { ok: false, reason: 'invalid-value' }
    }
    const normalizedValue = normalizeLogValue(data.value)
    if (!normalizedValue.ok || !Object.is(normalizedValue.value, data.value)) {
      return { ok: false, reason: 'invalid-value' }
    }

    if (
      typeof data.targetValueSnapshot !== 'number' ||
      !Number.isFinite(data.targetValueSnapshot) ||
      data.targetValueSnapshot <= 0 ||
      data.targetValueSnapshot > MAX_NUMERIC_VALUE
    ) {
      return { ok: false, reason: 'invalid-target-value-snapshot' }
    }

    if (
      !isCanonicalOptionalString(
        data.targetUnitSnapshot,
        HABIT_FIELD_LIMITS.targetUnitMaxLength,
      )
    ) {
      return { ok: false, reason: 'invalid-target-unit-snapshot' }
    }

    if (data.completed !== (data.value >= data.targetValueSnapshot)) {
      return { ok: false, reason: 'inconsistent-completed' }
    }
  }

  if (!isStrictIsoUtcTimestamp(data.createdAt)) {
    return { ok: false, reason: 'invalid-created-at' }
  }

  if (
    !isStrictIsoUtcTimestamp(data.updatedAt) ||
    data.updatedAt < data.createdAt
  ) {
    return { ok: false, reason: 'invalid-updated-at' }
  }

  return {
    ok: true,
    log: {
      habitId: data.habitId,
      date: data.date,
      completed: data.completed,
      value: data.value,
      nameSnapshot: data.nameSnapshot,
      targetTypeSnapshot: data.targetTypeSnapshot,
      targetValueSnapshot: data.targetValueSnapshot,
      targetUnitSnapshot: data.targetUnitSnapshot,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    },
  }
}
