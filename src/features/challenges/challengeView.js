import { addDaysToDateKey, parseDateKey } from '../../utils/date.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import { formatDateKeyForDisplay } from '../habits/habitDisplay.js'
import { isPlainObject } from '../habits/habitValidation.js'
import { formatCompletionRate } from '../stats/habitStats.js'
import {
  CHALLENGE_LIFECYCLE_STATES,
  CHALLENGE_STATUSES,
  MAX_TOTAL_DURATION,
  SUCCESS_RULE_TYPES,
} from './challengeConstants.js'

const VALID_CHALLENGE_STATUSES = new Set(Object.values(CHALLENGE_STATUSES))
const VALID_LIFECYCLE_STATES = new Set(Object.values(CHALLENGE_LIFECYCLE_STATES))
const FINISHED_ACTIVE_LIFECYCLES = new Set([
  CHALLENGE_LIFECYCLE_STATES.SUCCEEDED,
  CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED,
  CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS,
])

function assertChallengeLifecycleInputs({ challenge, lifecycle } = {}, fnName) {
  if (!isPlainObject(challenge) || !VALID_CHALLENGE_STATUSES.has(challenge.status)) {
    throw new Error(`${fnName} requires a challenge with a valid status.`)
  }
  if (!VALID_LIFECYCLE_STATES.has(lifecycle)) {
    throw new Error(`${fnName} requires a valid challenge lifecycle state.`)
  }
  if (
    challenge.status === CHALLENGE_STATUSES.ACTIVE &&
    lifecycle === CHALLENGE_LIFECYCLE_STATES.ABANDONED
  ) {
    throw new Error(
      `${fnName} received an inconsistent active challenge with abandoned lifecycle.`,
    )
  }
}

export const LIFECYCLE_LABELS = Object.freeze({
  [CHALLENGE_LIFECYCLE_STATES.UPCOMING]: 'Upcoming',
  [CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS]: 'In progress',
  [CHALLENGE_LIFECYCLE_STATES.SUCCEEDED]: 'Succeeded',
  [CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED]: 'Not succeeded',
  [CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS]: 'No eligible days',
  [CHALLENGE_LIFECYCLE_STATES.ABANDONED]: 'Abandoned',
})

export const LIFECYCLE_ICON_KEYS = Object.freeze({
  [CHALLENGE_LIFECYCLE_STATES.UPCOMING]: 'clock',
  [CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS]: 'flame',
  [CHALLENGE_LIFECYCLE_STATES.SUCCEEDED]: 'check',
  [CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED]: 'minus',
  [CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS]: 'calendar-off',
  [CHALLENGE_LIFECYCLE_STATES.ABANDONED]: 'ban',
})

function parseNumericInput(raw) {
  if (typeof raw === 'number') {
    return raw
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.length === 0) {
      return Number.NaN
    }
    return Number(trimmed)
  }
  return Number.NaN
}

/**
 * Format a challenge's success rule into human-readable copy.
 */
export function formatSuccessRule(rule) {
  if (!isPlainObject(rule)) {
    throw new Error('formatSuccessRule requires a successRule object.')
  }
  if (rule.type === SUCCESS_RULE_TYPES.ALL_DAYS) {
    return 'Every day, every linked habit completed'
  }
  if (rule.type === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    return `At least ${rule.percent}% completed`
  }
  throw new Error(`Unsupported successRule type: "${String(rule.type)}"`)
}

/**
 * Format the primary lifecycle/date line for a challenge card without `Intl`.
 */
export function formatProgressLine({ challenge, progress } = {}) {
  if (!isPlainObject(challenge) || !isPlainObject(progress)) {
    throw new Error('formatProgressLine requires challenge and progress objects.')
  }
  parseDateKey(challenge.startDate)
  parseDateKey(challenge.endDate)

  if (progress.lifecycle === CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS) {
    return `Day ${progress.dayNumber} of ${progress.totalDays}`
  }
  if (progress.lifecycle === CHALLENGE_LIFECYCLE_STATES.UPCOMING) {
    return `Starts on ${formatDateKeyForDisplay(challenge.startDate)}`
  }
  return `Ended on ${formatDateKeyForDisplay(challenge.endDate)}`
}

/**
 * Format closed-day counts (and current rate for percentage challenges).
 */
export function formatProgressCounts(progress, challenge = null) {
  if (!isPlainObject(progress)) {
    throw new Error('formatProgressCounts requires a progress object.')
  }

  if (progress.eligibleHabitDays === 0) {
    return 'No eligible days yet'
  }

  const daysText =
    progress.daysCompleted === 1
      ? '1 day completed'
      : `${progress.daysCompleted} days completed`

  const isMinPercent =
    challenge?.successRule?.type === SUCCESS_RULE_TYPES.MIN_PERCENT
  if (isMinPercent && progress.ratePercent !== null) {
    return `${daysText} · Current rate ${formatCompletionRate(progress.ratePercent)}`
  }

  return daysText
}

/**
 * Resolve linked habit IDs in challenge order to display descriptors,
 * marking missing habits as "Habit unavailable" and preserving archived flags.
 */
export function getLinkedHabitNames({ challenge, habits } = {}) {
  if (!isPlainObject(challenge) || !Array.isArray(challenge.linkedHabitIds)) {
    throw new Error('getLinkedHabitNames requires a challenge with linkedHabitIds.')
  }
  if (!Array.isArray(habits)) {
    throw new Error('getLinkedHabitNames requires a habits array.')
  }

  const habitsById = new Map()
  for (const habit of habits) {
    if (isPlainObject(habit) && typeof habit.id === 'string') {
      habitsById.set(habit.id, habit)
    }
  }

  return challenge.linkedHabitIds.map((habitId) => {
    const habit = habitsById.get(habitId)
    if (!habit) {
      return {
        habitId,
        name: 'Habit unavailable',
        isUnavailable: true,
        isArchived: false,
      }
    }
    return {
      habitId,
      name: habit.name,
      isUnavailable: false,
      isArchived: habit.status === HABIT_STATUSES.ARCHIVED,
    }
  })
}

/**
 * Convert ChallengeForm values to createChallenge input without duplicating
 * domain validation rules (`''` and bad numbers become `NaN`, never `0`).
 */
export function toCreateChallengeInput(formValues) {
  const source = isPlainObject(formValues) ? formValues : {}

  const title = typeof source.title === 'string' ? source.title : ''

  let description = null
  if (typeof source.description === 'string') {
    const trimmed = source.description.trim()
    description = trimmed.length === 0 ? null : trimmed
  }

  const startDate = typeof source.startDate === 'string' ? source.startDate : ''

  const durationDays =
    source.durationPreset === 'custom'
      ? parseNumericInput(source.customDurationDays)
      : parseNumericInput(source.durationPreset)

  let successRule
  if (source.ruleType === SUCCESS_RULE_TYPES.ALL_DAYS) {
    successRule = { type: SUCCESS_RULE_TYPES.ALL_DAYS }
  } else if (source.ruleType === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    successRule = {
      type: SUCCESS_RULE_TYPES.MIN_PERCENT,
      percent: parseNumericInput(source.percent),
    }
  } else {
    successRule = { type: source.ruleType }
  }

  const linkedHabitIds = Array.isArray(source.linkedHabitIds)
    ? [...source.linkedHabitIds]
    : []

  return {
    title,
    description,
    startDate,
    durationDays,
    successRule,
    linkedHabitIds,
  }
}

/**
 * Compute inclusive `{ min, max, canExtend }` extension bounds for a challenge,
 * where `canExtend` is false once `endDate` reaches the 730-day total cap.
 */
export function getExtensionLimits(challenge) {
  if (!isPlainObject(challenge)) {
    throw new Error('getExtensionLimits requires a challenge object.')
  }
  parseDateKey(challenge.startDate)
  parseDateKey(challenge.endDate)

  const min = addDaysToDateKey(challenge.endDate, 1)
  const max = addDaysToDateKey(challenge.startDate, MAX_TOTAL_DURATION - 1)
  const canExtend = min <= max

  return { min, max, canExtend }
}

/**
 * Summarize extension count and the latest date range change for a challenge,
 * or return `null` when never extended.
 */
export function summarizeExtensions(challenge) {
  if (!isPlainObject(challenge) || !Array.isArray(challenge.extensionHistory)) {
    throw new Error('summarizeExtensions requires a challenge with extensionHistory.')
  }

  const count = challenge.extensionHistory.length
  if (count === 0) {
    return null
  }

  const last = challenge.extensionHistory[count - 1]
  const countText = count === 1 ? 'Extended 1 time' : `Extended ${count} times`
  return `${countText} · Last extended ${formatDateKeyForDisplay(last.previousEndDate)} → ${formatDateKeyForDisplay(last.newEndDate)}`
}

/**
 * Determine card-level Extend and Abandon permissions from authoritative
 * stored status plus derived lifecycle state.
 */
export function getChallengeActions({ challenge, lifecycle } = {}) {
  assertChallengeLifecycleInputs({ challenge, lifecycle }, 'getChallengeActions')

  if (challenge.status === CHALLENGE_STATUSES.ABANDONED) {
    return { canExtend: false, canAbandon: false }
  }

  return {
    canExtend: true,
    canAbandon:
      lifecycle === CHALLENGE_LIFECYCLE_STATES.UPCOMING ||
      lifecycle === CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS,
  }
}

/**
 * Report whether extending an active challenge will re-evaluate an already
 * finished lifecycle outcome over the longer window.
 */
export function shouldWarnAboutReevaluation({ challenge, lifecycle } = {}) {
  assertChallengeLifecycleInputs(
    { challenge, lifecycle },
    'shouldWarnAboutReevaluation',
  )

  return (
    challenge.status === CHALLENGE_STATUSES.ACTIVE &&
    FINISHED_ACTIVE_LIFECYCLES.has(lifecycle)
  )
}
