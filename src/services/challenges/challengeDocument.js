import {
  CHALLENGE_FIELD_LIMITS,
  CHALLENGE_STATUSES,
  MAX_CREATE_DURATION,
  MAX_EXTENSIONS,
  MAX_LINKED_HABITS,
  MAX_PERCENT_VALUE,
  MAX_TOTAL_DURATION,
  MIN_PERCENT_VALUE,
  SUCCESS_RULE_TYPES,
} from '../../features/challenges/challengeConstants.js'
import { HABIT_ID_PATTERN } from '../../features/dailyTracking/dailyConstants.js'
import {
  hasExactKeys,
  isCanonicalOptionalString,
  isPlainObject,
  isStrictIsoUtcTimestamp,
  isValidDateKey,
} from '../../features/habits/habitValidation.js'
import { daysBetweenDateKeys } from '../../utils/date.js'

const CHALLENGE_KEYS = Object.freeze([
  'schemaVersion',
  'title',
  'description',
  'startDate',
  'durationDays',
  'endDate',
  'status',
  'successRule',
  'linkedHabitIds',
  'extensionHistory',
  'createdAt',
  'updatedAt',
])
const CHALLENGE_KEY_SET = new Set(CHALLENGE_KEYS)

const ALL_DAYS_KEYS = Object.freeze(['type'])
const ALL_DAYS_KEY_SET = new Set(ALL_DAYS_KEYS)
const MIN_PERCENT_KEYS = Object.freeze(['type', 'percent'])
const MIN_PERCENT_KEY_SET = new Set(MIN_PERCENT_KEYS)

const EXTENSION_KEYS = Object.freeze([
  'previousEndDate',
  'newEndDate',
  'extendedAt',
])
const EXTENSION_KEY_SET = new Set(EXTENSION_KEYS)

const VALID_STATUS_SET = new Set(Object.values(CHALLENGE_STATUSES))

function cloneSuccessRule(rule) {
  if (!isPlainObject(rule)) {
    return rule
  }
  if (rule.type === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    return { type: rule.type, percent: rule.percent }
  }
  return { ...rule }
}

function cloneExtensionEntry(entry) {
  if (!isPlainObject(entry)) {
    return entry
  }
  return {
    previousEndDate: entry.previousEndDate,
    newEndDate: entry.newEndDate,
    extendedAt: entry.extendedAt,
  }
}

/**
 * Map a domain challenge object into a plain, deep-copied Firestore document
 * payload with `schemaVersion: 1`, no `id` field, and no `undefined` values.
 */
export function challengeToDocument(challenge) {
  if (!isPlainObject(challenge)) {
    throw new TypeError('Invalid challenge: expected a challenge object.')
  }

  return {
    schemaVersion: 1,
    title: challenge.title,
    description: challenge.description ?? null,
    startDate: challenge.startDate,
    durationDays: challenge.durationDays,
    endDate: challenge.endDate,
    status: challenge.status,
    successRule: cloneSuccessRule(challenge.successRule),
    linkedHabitIds: Array.isArray(challenge.linkedHabitIds)
      ? [...challenge.linkedHabitIds]
      : challenge.linkedHabitIds,
    extensionHistory: Array.isArray(challenge.extensionHistory)
      ? challenge.extensionHistory.map(cloneExtensionEntry)
      : challenge.extensionHistory,
    createdAt: challenge.createdAt,
    updatedAt: challenge.updatedAt,
  }
}

function validateSuccessRule(rule) {
  if (!isPlainObject(rule)) {
    return { ok: false }
  }
  if (rule.type === SUCCESS_RULE_TYPES.ALL_DAYS) {
    const keysCheck = hasExactKeys(rule, ALL_DAYS_KEYS, ALL_DAYS_KEY_SET)
    if (!keysCheck.ok) {
      return { ok: false }
    }
    return { ok: true, rule: { type: SUCCESS_RULE_TYPES.ALL_DAYS } }
  }
  if (rule.type === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    const keysCheck = hasExactKeys(rule, MIN_PERCENT_KEYS, MIN_PERCENT_KEY_SET)
    if (
      !keysCheck.ok ||
      !Number.isInteger(rule.percent) ||
      rule.percent < MIN_PERCENT_VALUE ||
      rule.percent > MAX_PERCENT_VALUE
    ) {
      return { ok: false }
    }
    return {
      ok: true,
      rule: { type: SUCCESS_RULE_TYPES.MIN_PERCENT, percent: rule.percent },
    }
  }
  return { ok: false }
}

/**
 * Strictly validate a raw Firestore challenge document snapshot into
 * `{ ok: true, challenge }` or `{ ok: false, reason }` without leaking content.
 */
export function documentToChallenge(id, data) {
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    id.includes('/') ||
    /\s/.test(id)
  ) {
    return { ok: false, reason: 'invalid-id' }
  }

  if (!isPlainObject(data)) {
    return { ok: false, reason: 'not-an-object' }
  }

  const keysCheck = hasExactKeys(data, CHALLENGE_KEYS, CHALLENGE_KEY_SET)
  if (!keysCheck.ok) {
    return keysCheck
  }

  if (data.schemaVersion !== 1) {
    return { ok: false, reason: 'invalid-schema-version' }
  }

  if (
    typeof data.title !== 'string' ||
    data.title.length === 0 ||
    data.title.trim() !== data.title ||
    data.title.length > CHALLENGE_FIELD_LIMITS.titleMaxLength
  ) {
    return { ok: false, reason: 'invalid-title' }
  }

  if (
    !isCanonicalOptionalString(
      data.description,
      CHALLENGE_FIELD_LIMITS.descriptionMaxLength,
    )
  ) {
    return { ok: false, reason: 'invalid-description' }
  }

  if (!isValidDateKey(data.startDate)) {
    return { ok: false, reason: 'invalid-start-date' }
  }

  if (
    !Number.isInteger(data.durationDays) ||
    data.durationDays < 1 ||
    data.durationDays > MAX_TOTAL_DURATION
  ) {
    return { ok: false, reason: 'invalid-duration-days' }
  }

  if (!isValidDateKey(data.endDate) || data.endDate < data.startDate) {
    return { ok: false, reason: 'invalid-end-date' }
  }

  if (daysBetweenDateKeys(data.startDate, data.endDate) + 1 !== data.durationDays) {
    return { ok: false, reason: 'invalid-end-date' }
  }

  if (!VALID_STATUS_SET.has(data.status)) {
    return { ok: false, reason: 'invalid-status' }
  }

  const ruleCheck = validateSuccessRule(data.successRule)
  if (!ruleCheck.ok) {
    return { ok: false, reason: 'invalid-success-rule' }
  }

  if (
    !Array.isArray(data.linkedHabitIds) ||
    data.linkedHabitIds.length === 0 ||
    data.linkedHabitIds.length > MAX_LINKED_HABITS
  ) {
    return { ok: false, reason: 'invalid-linked-habit-ids' }
  }

  const seenHabits = new Set()
  const linkedHabitIds = []
  for (const habitId of data.linkedHabitIds) {
    if (
      typeof habitId !== 'string' ||
      !HABIT_ID_PATTERN.test(habitId) ||
      seenHabits.has(habitId)
    ) {
      return { ok: false, reason: 'invalid-linked-habit-ids' }
    }
    seenHabits.add(habitId)
    linkedHabitIds.push(habitId)
  }

  if (
    !Array.isArray(data.extensionHistory) ||
    data.extensionHistory.length > MAX_EXTENSIONS
  ) {
    return { ok: false, reason: 'invalid-extension-history' }
  }

  if (
    data.extensionHistory.length === 0 &&
    data.durationDays > MAX_CREATE_DURATION
  ) {
    return { ok: false, reason: 'invalid-duration-days' }
  }

  const extensionHistory = []
  let prevNewEndDate = null
  for (let i = 0; i < data.extensionHistory.length; i += 1) {
    const entry = data.extensionHistory[i]
    if (!isPlainObject(entry)) {
      return { ok: false, reason: 'invalid-extension-history' }
    }
    const extKeysCheck = hasExactKeys(
      entry,
      EXTENSION_KEYS,
      EXTENSION_KEY_SET,
    )
    if (!extKeysCheck.ok) {
      return { ok: false, reason: 'invalid-extension-history' }
    }
    if (
      !isValidDateKey(entry.previousEndDate) ||
      !isValidDateKey(entry.newEndDate) ||
      entry.newEndDate <= entry.previousEndDate ||
      !isStrictIsoUtcTimestamp(entry.extendedAt)
    ) {
      return { ok: false, reason: 'invalid-extension-history' }
    }
    if (i === 0 && entry.previousEndDate < data.startDate) {
      return { ok: false, reason: 'invalid-extension-history' }
    }
    if (prevNewEndDate !== null && entry.previousEndDate !== prevNewEndDate) {
      return { ok: false, reason: 'invalid-extension-history' }
    }
    prevNewEndDate = entry.newEndDate
    extensionHistory.push({
      previousEndDate: entry.previousEndDate,
      newEndDate: entry.newEndDate,
      extendedAt: entry.extendedAt,
    })
  }

  if (
    extensionHistory.length > 0 &&
    extensionHistory[extensionHistory.length - 1].newEndDate !== data.endDate
  ) {
    return { ok: false, reason: 'invalid-extension-history' }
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
    challenge: {
      id,
      schemaVersion: 1,
      title: data.title,
      description: data.description,
      startDate: data.startDate,
      durationDays: data.durationDays,
      endDate: data.endDate,
      status: data.status,
      successRule: ruleCheck.rule,
      linkedHabitIds,
      extensionHistory,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    },
  }
}
