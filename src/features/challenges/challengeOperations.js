import {
  addDaysToDateKey,
  compareDateKeys,
  daysBetweenDateKeys,
  parseDateKey,
} from '../../utils/date.js'
import { DAILY_STATES, HABIT_ID_PATTERN } from '../dailyTracking/dailyConstants.js'
import { deriveHabitDailyState } from '../dailyTracking/dailyState.js'
import { HABIT_STATUSES } from '../habits/habitConstants.js'
import { isHabitEligibleOn } from '../habits/habitSchedule.js'
import { hasExactKeys, isPlainObject, isValidDateKey } from '../habits/habitValidation.js'
import { isHabitInHistory } from '../stats/habitStats.js'
import {
  CHALLENGE_FIELD_LIMITS,
  CHALLENGE_LIFECYCLE_STATES,
  CHALLENGE_STATUSES,
  MAX_CHALLENGES,
  MAX_CREATE_DURATION,
  MAX_EXTENSIONS,
  MAX_LINKED_HABITS,
  MAX_PERCENT_VALUE,
  MAX_START_AHEAD_DAYS,
  MAX_TOTAL_DURATION,
  MIN_PERCENT_VALUE,
  SUCCESS_RULE_TYPES,
} from './challengeConstants.js'

const ALL_DAYS_KEYS = Object.freeze(['type'])
const ALL_DAYS_KEY_SET = new Set(ALL_DAYS_KEYS)
const MIN_PERCENT_KEYS = Object.freeze(['type', 'percent'])
const MIN_PERCENT_KEY_SET = new Set(MIN_PERCENT_KEYS)

function assertNonEmptyString(value, name) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${name}: expected a non-empty string.`)
  }
}

function assertValidChallengeObject(challenge) {
  if (!isPlainObject(challenge)) {
    throw new Error('Invalid challenge: expected a plain object.')
  }
  parseDateKey(challenge.startDate)
  parseDateKey(challenge.endDate)
  if (
    !Number.isInteger(challenge.durationDays) ||
    challenge.durationDays < 1
  ) {
    throw new Error('Invalid challenge: durationDays must be a positive integer.')
  }
  if (
    challenge.status !== CHALLENGE_STATUSES.ACTIVE &&
    challenge.status !== CHALLENGE_STATUSES.ABANDONED
  ) {
    throw new Error('Invalid challenge: unsupported status.')
  }
  if (!Array.isArray(challenge.extensionHistory)) {
    throw new Error('Invalid challenge: extensionHistory must be an array.')
  }
  if (!Array.isArray(challenge.linkedHabitIds)) {
    throw new Error('Invalid challenge: linkedHabitIds must be an array.')
  }
  assertNonEmptyString(challenge.updatedAt, 'challenge.updatedAt')
}

function cloneSuccessRule(rule) {
  if (rule.type === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    return { type: SUCCESS_RULE_TYPES.MIN_PERCENT, percent: rule.percent }
  }
  return { type: SUCCESS_RULE_TYPES.ALL_DAYS }
}

function cloneChallenge(challenge) {
  return {
    ...challenge,
    successRule: cloneSuccessRule(challenge.successRule),
    linkedHabitIds: [...challenge.linkedHabitIds],
    extensionHistory: challenge.extensionHistory.map((item) => ({
      previousEndDate: item.previousEndDate,
      newEndDate: item.newEndDate,
      extendedAt: item.extendedAt,
    })),
  }
}

/**
 * Validate and normalize creation fields for a new challenge without mutating inputs.
 */
export function validateChallengeInput(input, { todayKey, habits } = {}) {
  parseDateKey(todayKey)
  if (!Array.isArray(habits)) {
    throw new Error('validateChallengeInput requires a habits array.')
  }

  const source = isPlainObject(input) ? input : {}
  const errors = {}

  let title = ''
  if (typeof source.title !== 'string') {
    errors.title = 'Enter a challenge title.'
  } else {
    title = source.title.trim()
    if (title.length === 0) {
      errors.title = 'Enter a challenge title.'
    } else if (title.length > CHALLENGE_FIELD_LIMITS.titleMaxLength) {
      errors.title = `Title must be ${CHALLENGE_FIELD_LIMITS.titleMaxLength} characters or fewer.`
    }
  }

  let description = null
  if (source.description !== undefined && source.description !== null) {
    if (typeof source.description !== 'string') {
      errors.description = 'Description must be text.'
    } else {
      const trimmedDesc = source.description.trim()
      if (trimmedDesc.length > CHALLENGE_FIELD_LIMITS.descriptionMaxLength) {
        errors.description = `Description must be ${CHALLENGE_FIELD_LIMITS.descriptionMaxLength} characters or fewer.`
      }
      description = trimmedDesc.length === 0 ? null : trimmedDesc
    }
  }

  let startDate = ''
  if (!isValidDateKey(source.startDate)) {
    errors.startDate = 'Enter a valid start date (YYYY-MM-DD).'
  } else {
    startDate = source.startDate
    const offset = daysBetweenDateKeys(todayKey, startDate)
    if (offset < 0) {
      errors.startDate = 'Start date cannot be earlier than today.'
    } else if (offset > MAX_START_AHEAD_DAYS) {
      errors.startDate = `Start date must be within ${MAX_START_AHEAD_DAYS} days of today.`
    }
  }

  const durationDays = source.durationDays
  if (
    !Number.isInteger(durationDays) ||
    durationDays < 1 ||
    durationDays > MAX_CREATE_DURATION
  ) {
    errors.durationDays = `Duration must be a whole number from 1 to ${MAX_CREATE_DURATION} days.`
  }

  let successRule = null
  if (!isPlainObject(source.successRule)) {
    errors.successRule = 'Choose a valid success rule.'
  } else if (source.successRule.type === SUCCESS_RULE_TYPES.ALL_DAYS) {
    const keysCheck = hasExactKeys(
      source.successRule,
      ALL_DAYS_KEYS,
      ALL_DAYS_KEY_SET,
    )
    if (!keysCheck.ok) {
      errors.successRule = 'Choose a valid success rule.'
    } else {
      successRule = { type: SUCCESS_RULE_TYPES.ALL_DAYS }
    }
  } else if (source.successRule.type === SUCCESS_RULE_TYPES.MIN_PERCENT) {
    const keysCheck = hasExactKeys(
      source.successRule,
      MIN_PERCENT_KEYS,
      MIN_PERCENT_KEY_SET,
    )
    if (
      !keysCheck.ok ||
      !Number.isInteger(source.successRule.percent) ||
      source.successRule.percent < MIN_PERCENT_VALUE ||
      source.successRule.percent > MAX_PERCENT_VALUE
    ) {
      errors.successRule = `Target percentage must be a whole number from ${MIN_PERCENT_VALUE} to ${MAX_PERCENT_VALUE}.`
    } else {
      successRule = {
        type: SUCCESS_RULE_TYPES.MIN_PERCENT,
        percent: source.successRule.percent,
      }
    }
  } else {
    errors.successRule = 'Choose a valid success rule.'
  }

  const activeHabitIds = new Set()
  for (const habit of habits) {
    if (
      isPlainObject(habit) &&
      typeof habit.id === 'string' &&
      habit.status === HABIT_STATUSES.ACTIVE
    ) {
      activeHabitIds.add(habit.id)
    }
  }

  let linkedHabitIds = []
  if (!Array.isArray(source.linkedHabitIds) || source.linkedHabitIds.length === 0) {
    errors.linkedHabitIds = 'Select at least one active habit.'
  } else if (source.linkedHabitIds.length > MAX_LINKED_HABITS) {
    errors.linkedHabitIds = `Select at most ${MAX_LINKED_HABITS} habits.`
  } else {
    const seen = new Set()
    const nextIds = []
    for (const habitId of source.linkedHabitIds) {
      if (
        typeof habitId !== 'string' ||
        !HABIT_ID_PATTERN.test(habitId) ||
        !activeHabitIds.has(habitId)
      ) {
        errors.linkedHabitIds = 'Selected habits must be active habits.'
        break
      }
      if (seen.has(habitId)) {
        errors.linkedHabitIds = 'Selected habits must be unique.'
        break
      }
      seen.add(habitId)
      nextIds.push(habitId)
    }
    if (!errors.linkedHabitIds) {
      linkedHabitIds = nextIds
    }
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    normalized: {
      title,
      description,
      startDate,
      durationDays,
      successRule,
      linkedHabitIds,
    },
  }
}

/**
 * Create a new immutable challenge domain object after validating inputs.
 */
export function createChallenge(input, { id, now, todayKey, habits } = {}) {
  assertNonEmptyString(id, 'id')
  assertNonEmptyString(now, 'now')

  const validation = validateChallengeInput(input, { todayKey, habits })
  if (!validation.ok) {
    return { ok: false, errors: validation.errors }
  }

  const { normalized } = validation
  const endDate = addDaysToDateKey(
    normalized.startDate,
    normalized.durationDays - 1,
  )

  return {
    ok: true,
    challenge: {
      id,
      schemaVersion: 1,
      title: normalized.title,
      description: normalized.description,
      startDate: normalized.startDate,
      durationDays: normalized.durationDays,
      endDate,
      status: CHALLENGE_STATUSES.ACTIVE,
      successRule: normalized.successRule,
      linkedHabitIds: normalized.linkedHabitIds,
      extensionHistory: [],
      createdAt: now,
      updatedAt: now,
    },
  }
}

/**
 * Enforce the maximum total challenge count (including malformed docs) before creating.
 */
export function createChallengeInList(challenges, input, deps = {}) {
  if (!Array.isArray(challenges)) {
    throw new Error('createChallengeInList requires a challenges array.')
  }
  const invalidCount = deps?.invalidCount ?? 0
  if (!Number.isInteger(invalidCount) || invalidCount < 0) {
    throw new Error('Invalid invalidCount: expected a non-negative integer.')
  }

  if (challenges.length + invalidCount >= MAX_CHALLENGES) {
    return {
      ok: false,
      errors: { form: `You've reached the limit of ${MAX_CHALLENGES} challenges.` },
    }
  }

  return createChallenge(input, deps)
}

/**
 * Extend an active challenge to a strictly later `newEndDate` within the
 * 730-day total duration cap and 50-extension limit.
 */
export function extendChallenge(
  challenge,
  { newEndDate } = {},
  { now, todayKey } = {},
) {
  assertValidChallengeObject(challenge)
  assertNonEmptyString(now, 'now')
  parseDateKey(todayKey)

  if (challenge.status === CHALLENGE_STATUSES.ABANDONED) {
    return {
      ok: false,
      errors: { form: 'Abandoned challenges cannot be extended.' },
    }
  }

  if (challenge.extensionHistory.length >= MAX_EXTENSIONS) {
    return {
      ok: false,
      errors: { form: 'This challenge has reached the maximum number of extensions.' },
    }
  }

  if (!isValidDateKey(newEndDate)) {
    return {
      ok: false,
      errors: { newEndDate: 'Enter a valid end date (YYYY-MM-DD).' },
    }
  }

  if (compareDateKeys(newEndDate, challenge.endDate) <= 0) {
    return {
      ok: false,
      errors: { newEndDate: 'New end date must be after the current end date.' },
    }
  }

  const nextDurationDays =
    daysBetweenDateKeys(challenge.startDate, newEndDate) + 1
  if (nextDurationDays > MAX_TOTAL_DURATION) {
    return {
      ok: false,
      errors: {
        newEndDate: `Total challenge duration cannot exceed ${MAX_TOTAL_DURATION} days.`,
      },
    }
  }

  const nextChallenge = cloneChallenge(challenge)
  nextChallenge.extensionHistory.push({
    previousEndDate: challenge.endDate,
    newEndDate,
    extendedAt: now,
  })
  nextChallenge.endDate = newEndDate
  nextChallenge.durationDays = nextDurationDays
  nextChallenge.updatedAt = now >= challenge.updatedAt ? now : challenge.updatedAt

  return { ok: true, challenge: nextChallenge }
}

/**
 * Abandon an active challenge. Idempotent when already abandoned.
 */
export function abandonChallenge(challenge, { now } = {}) {
  assertValidChallengeObject(challenge)
  assertNonEmptyString(now, 'now')

  if (challenge.status === CHALLENGE_STATUSES.ABANDONED) {
    return { ok: true, challenge }
  }

  const nextChallenge = cloneChallenge(challenge)
  nextChallenge.status = CHALLENGE_STATUSES.ABANDONED
  nextChallenge.updatedAt = now >= challenge.updatedAt ? now : challenge.updatedAt

  return { ok: true, challenge: nextChallenge }
}

function readDateLog(logsByDate, dateKey, habitId) {
  const dateMap = logsByDate[dateKey]
  if (dateMap == null) {
    return null
  }
  if (!isPlainObject(dateMap)) {
    throw new Error(`Invalid logsByDate["${dateKey}"]: expected a plain object.`)
  }
  return Object.hasOwn(dateMap, habitId) ? (dateMap[habitId] ?? null) : null
}

/**
 * Compute derived lifecycle state, progress counts, and closed-day completion
 * percentage for a challenge relative to `todayKey` without mutating inputs.
 */
export function deriveChallengeProgress({
  challenge,
  habits,
  logsByDate,
  todayKey,
} = {}) {
  assertValidChallengeObject(challenge)
  if (!Array.isArray(habits)) {
    throw new Error('deriveChallengeProgress requires a habits array.')
  }
  if (!isPlainObject(logsByDate)) {
    throw new Error('Invalid logsByDate: expected a plain object.')
  }
  parseDateKey(todayKey)

  const eligibleHabitsById = new Map()
  for (const habit of habits) {
    if (!isHabitInHistory(habit)) {
      continue
    }
    if (typeof habit.id === 'string' && habit.id.length > 0) {
      eligibleHabitsById.set(habit.id, habit)
    }
  }

  const totalDays = challenge.durationDays
  const yesterday = addDaysToDateKey(todayKey, -1)
  const lastClosedDate =
    compareDateKeys(challenge.endDate, yesterday) <= 0
      ? challenge.endDate
      : yesterday

  let closedDays = 0
  let daysCompleted = 0
  let eligibleHabitDays = 0
  let completedHabitDays = 0

  if (compareDateKeys(challenge.startDate, lastClosedDate) <= 0) {
    closedDays = daysBetweenDateKeys(challenge.startDate, lastClosedDate) + 1

    for (
      let date = challenge.startDate;
      compareDateKeys(date, lastClosedDate) <= 0;
      date = addDaysToDateKey(date, 1)
    ) {
      let dayEligible = 0
      let dayCompleted = 0

      for (const habitId of challenge.linkedHabitIds) {
        const habit = eligibleHabitsById.get(habitId)
        if (!habit || !isHabitEligibleOn(habit, date)) {
          continue
        }

        dayEligible += 1
        eligibleHabitDays += 1

        const log = readDateLog(logsByDate, date, habitId)
        const state = deriveHabitDailyState({
          habit,
          dateKey: date,
          todayKey,
          log,
        })

        if (state === DAILY_STATES.COMPLETED) {
          dayCompleted += 1
          completedHabitDays += 1
        }
      }

      if (dayEligible > 0 && dayCompleted === dayEligible) {
        daysCompleted += 1
      }
    }
  }

  const ratePercent =
    eligibleHabitDays === 0
      ? null
      : Math.round((completedHabitDays * 1000) / eligibleHabitDays) / 10

  let lifecycle
  if (challenge.status === CHALLENGE_STATUSES.ABANDONED) {
    lifecycle = CHALLENGE_LIFECYCLE_STATES.ABANDONED
  } else if (compareDateKeys(todayKey, challenge.startDate) < 0) {
    lifecycle = CHALLENGE_LIFECYCLE_STATES.UPCOMING
  } else if (compareDateKeys(todayKey, challenge.endDate) <= 0) {
    lifecycle = CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS
  } else if (eligibleHabitDays === 0) {
    lifecycle = CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS
  } else if (challenge.successRule.type === SUCCESS_RULE_TYPES.ALL_DAYS) {
    lifecycle =
      completedHabitDays === eligibleHabitDays
        ? CHALLENGE_LIFECYCLE_STATES.SUCCEEDED
        : CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED
  } else {
    lifecycle =
      completedHabitDays * 100 >=
      challenge.successRule.percent * eligibleHabitDays
        ? CHALLENGE_LIFECYCLE_STATES.SUCCEEDED
        : CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED
  }

  const dayNumber =
    lifecycle === CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS
      ? daysBetweenDateKeys(challenge.startDate, todayKey) + 1
      : null

  let daysRemaining = 0
  if (compareDateKeys(todayKey, challenge.startDate) < 0) {
    daysRemaining = totalDays
  } else if (compareDateKeys(todayKey, challenge.endDate) <= 0) {
    daysRemaining = daysBetweenDateKeys(todayKey, challenge.endDate)
  }

  return {
    lifecycle,
    totalDays,
    dayNumber,
    daysRemaining,
    closedDays,
    daysCompleted,
    eligibleHabitDays,
    completedHabitDays,
    ratePercent,
  }
}

/**
 * Select the primary challenge for Dashboard summary: earliest-`endDate`
 * `inProgress` challenge, else earliest-`startDate` `upcoming`, else `null`.
 */
export function pickActiveChallenge({ challenges, progressById } = {}) {
  if (!Array.isArray(challenges)) {
    throw new Error('pickActiveChallenge requires a challenges array.')
  }
  if (!isPlainObject(progressById)) {
    throw new Error('Invalid progressById: expected a plain object.')
  }

  let bestInProgress = null
  let bestUpcoming = null

  for (const challenge of challenges) {
    if (!isPlainObject(challenge) || typeof challenge.id !== 'string') {
      continue
    }
    const progress = progressById[challenge.id]
    if (!progress) {
      continue
    }

    if (progress.lifecycle === CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS) {
      if (
        !bestInProgress ||
        compareDateKeys(challenge.endDate, bestInProgress.endDate) < 0
      ) {
        bestInProgress = challenge
      }
    } else if (progress.lifecycle === CHALLENGE_LIFECYCLE_STATES.UPCOMING) {
      if (
        !bestUpcoming ||
        compareDateKeys(challenge.startDate, bestUpcoming.startDate) < 0
      ) {
        bestUpcoming = challenge
      }
    }
  }

  return bestInProgress ?? bestUpcoming ?? null
}
