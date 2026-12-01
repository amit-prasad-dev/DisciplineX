export const CHALLENGE_PRESETS = Object.freeze([30, 45, 60, 75, 90, 100, 120])

export const MAX_CREATE_DURATION = 365
export const MAX_TOTAL_DURATION = 730
export const MAX_START_AHEAD_DAYS = 365
export const MAX_LINKED_HABITS = 20
export const MAX_CHALLENGES = 50
export const MAX_EXTENSIONS = 50

export const MIN_PERCENT_VALUE = 50
export const MAX_PERCENT_VALUE = 100

export const CHALLENGE_FIELD_LIMITS = Object.freeze({
  titleMaxLength: 80,
  descriptionMaxLength: 300,
})

export const CHALLENGE_STATUSES = Object.freeze({
  ACTIVE: 'active',
  ABANDONED: 'abandoned',
})

export const SUCCESS_RULE_TYPES = Object.freeze({
  ALL_DAYS: 'allDays',
  MIN_PERCENT: 'minPercent',
})

export const CHALLENGE_LIFECYCLE_STATES = Object.freeze({
  ABANDONED: 'abandoned',
  UPCOMING: 'upcoming',
  IN_PROGRESS: 'inProgress',
  SUCCEEDED: 'succeeded',
  NOT_SUCCEEDED: 'notSucceeded',
  NO_ELIGIBLE_DAYS: 'noEligibleDays',
})
