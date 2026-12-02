import { parseDateKey } from '../../utils/date.js'
import { getDayCellLabel } from '../calendar/calendarView.js'
import {
  formatProgressCounts,
  formatProgressLine,
  formatSuccessRule,
} from '../challenges/challengeView.js'
import { HABIT_STATUSES, WEEKDAY_OPTIONS } from '../habits/habitConstants.js'
import { isPlainObject } from '../habits/habitValidation.js'
import { getWeeklyOverview } from '../stats/weekOverview.js'

const VALID_LOGS_STATUSES = new Set(['loading', 'loadError', 'ready'])
const VALID_CHALLENGES_STATUSES = new Set([
  'idle',
  'loading',
  'ready',
  'loadError',
  'unconfirmed',
])

const WEEKDAY_SHORT_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_OPTIONS.map((day) => [day.key, day.shortLabel])),
)

/**
 * Format a non-negative integer streak count into singular/plural scheduled-day text.
 */
export function formatStreakCount(count) {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(
      `Invalid streak count "${String(count)}": expected a non-negative integer.`,
    )
  }
  return count === 1 ? '1 scheduled day' : `${count} scheduled days`
}

/**
 * Map `getActiveHabitStreaks()` output into presentation rows without mutating inputs.
 */
export function getStreakRows(streaks) {
  if (!Array.isArray(streaks)) {
    throw new Error('getStreakRows requires an array of habit streak objects.')
  }

  return streaks.map((item) => {
    if (
      !isPlainObject(item) ||
      !isPlainObject(item.habit) ||
      typeof item.habit.id !== 'string' ||
      typeof item.habit.name !== 'string'
    ) {
      throw new Error(
        'Invalid streak row: expected { habit: { id, name }, currentStreak, longestStreak }.',
      )
    }

    return {
      habitId: item.habit.id,
      habitName: item.habit.name,
      currentText: `Current streak: ${formatStreakCount(item.currentStreak)}`,
      longestText: `Longest streak: ${formatStreakCount(item.longestStreak)}`,
    }
  })
}

/**
 * Build the Dashboard Monday-to-Sunday overview using ACTIVE habits only so
 * archived habits do not affect Dashboard daily aggregates.
 */
export function getDashboardWeeklyOverview({
  habits,
  logsByDate,
  todayKey,
} = {}) {
  if (!Array.isArray(habits)) {
    throw new Error('getDashboardWeeklyOverview requires a habits array.')
  }
  const activeOnly = habits.filter(
    (habit) => isPlainObject(habit) && habit.status === HABIT_STATUSES.ACTIVE,
  )
  return getWeeklyOverview({ habits: activeOnly, logsByDate, todayKey })
}

/**
 * Build the accessible screen-reader label for a weekly overview item by
 * delegating to the Calendar's `getDayCellLabel` formatter.
 */
export function getWeekItemLabel(item, todayKey) {
  if (!isPlainObject(item) || !isPlainObject(item.aggregate)) {
    throw new Error(
      'getWeekItemLabel requires a weekly overview item with dateKey and aggregate.',
    )
  }
  parseDateKey(item.dateKey)
  if (todayKey !== undefined) {
    parseDateKey(todayKey)
  }

  const isToday =
    typeof item.isToday === 'boolean'
      ? item.isToday
      : typeof todayKey === 'string'
        ? item.dateKey === todayKey
        : false

  return getDayCellLabel({
    dateKey: item.dateKey,
    inMonth: true,
    isToday,
    aggregate: item.aggregate,
  })
}

/**
 * Build the presentation model for one day cell in the Weekly overview card.
 */
export function getWeekDayDisplay(item, todayKey) {
  const accessibleLabel = getWeekItemLabel(item, todayKey)
  const { day } = parseDateKey(item.dateKey)
  const isToday =
    typeof item.isToday === 'boolean'
      ? item.isToday
      : typeof todayKey === 'string'
        ? item.dateKey === todayKey
        : false

  return {
    dateKey: item.dateKey,
    weekdayKey: item.weekdayKey,
    shortLabel: WEEKDAY_SHORT_BY_KEY[item.weekdayKey] ?? item.weekdayKey,
    dayNumber: day,
    isToday,
    aggregate: item.aggregate,
    accessibleLabel,
  }
}

/**
 * Build display fields for an active/upcoming challenge shown on the Dashboard,
 * or `null` when `challenge` is null/undefined.
 */
export function getActiveChallengeModel({
  challenge,
  progress,
  habits,
} = {}) {
  if (challenge == null) {
    return null
  }
  if (!isPlainObject(challenge) || !isPlainObject(progress)) {
    throw new Error(
      'getActiveChallengeModel requires challenge and progress objects.',
    )
  }
  if (habits !== undefined && !Array.isArray(habits)) {
    throw new Error('getActiveChallengeModel expects habits to be an array.')
  }

  return {
    id: challenge.id,
    title: challenge.title,
    lifecycle: progress.lifecycle,
    progressLine: formatProgressLine({ challenge, progress }),
    progressCounts: formatProgressCounts(progress, challenge),
    ruleText: formatSuccessRule(challenge.successRule),
  }
}

/**
 * Resolve the Dashboard Active challenge card view state across logs &
 * challenges loading/error/unconfirmed/malformed states.
 */
export function getActiveChallengeCardState({
  challenge = null,
  progress = null,
  habits = [],
  logsStatus,
  challengesStatus,
  challengesLoadError = null,
  challengesUnconfirmedMessage = null,
  invalidChallengesCount = 0,
} = {}) {
  if (!VALID_LOGS_STATUSES.has(logsStatus)) {
    throw new Error(
      `Invalid logsStatus "${String(logsStatus)}": expected "loading", "loadError", or "ready".`,
    )
  }
  if (!VALID_CHALLENGES_STATUSES.has(challengesStatus)) {
    throw new Error(
      `Invalid challengesStatus "${String(challengesStatus)}".`,
    )
  }
  if (!Number.isInteger(invalidChallengesCount) || invalidChallengesCount < 0) {
    throw new Error(
      'Invalid invalidChallengesCount: expected a non-negative integer.',
    )
  }

  if (logsStatus === 'loadError') {
    return {
      status: 'logsError',
      primaryText: '—',
      srStatusText: 'Not available yet',
    }
  }

  if (challengesStatus === 'unconfirmed') {
    return {
      status: 'unconfirmed',
      primaryText: '—',
      srStatusText: 'Not available yet',
      message:
        challengesUnconfirmedMessage ??
        "Couldn't confirm the last save. Reload the page to see what was saved.",
    }
  }

  if (challengesStatus === 'loadError') {
    return {
      status: 'challengesError',
      primaryText: '—',
      srStatusText: 'Not available yet',
      errorMessage:
        challengesLoadError ??
        "Couldn't load your challenges. Please try again.",
      showRetry: true,
    }
  }

  if (
    logsStatus === 'loading' ||
    challengesStatus === 'idle' ||
    challengesStatus === 'loading'
  ) {
    return {
      status: 'loading',
      primaryText: 'Loading…',
    }
  }

  if (!challenge) {
    if (invalidChallengesCount > 0) {
      return {
        status: 'emptyWithInvalid',
        primaryText: '—',
        srStatusText: 'Unavailable',
        note: "Some saved challenges couldn't be read.",
        actionLabel: 'View challenges',
        actionTo: '/challenges',
      }
    }
    return {
      status: 'empty',
      primaryText: '—',
      srStatusText: 'No active challenge',
      actionLabel: 'Create a challenge',
      actionTo: '/challenges/new',
    }
  }

  return {
    status: 'ready',
    model: getActiveChallengeModel({ challenge, progress, habits }),
    actionLabel: 'View challenges',
    actionTo: '/challenges',
  }
}

/**
 * Format a persistent, non-leaking notice for malformed stored challenge docs.
 * Lists document IDs only, never challenge content.
 */
export function getInvalidChallengesNotice(invalid) {
  if (!Array.isArray(invalid) || invalid.length === 0) {
    return null
  }

  const count = invalid.length
  const summary =
    count === 1
      ? "1 saved challenge couldn't be read and is hidden."
      : `${count} saved challenges couldn't be read and are hidden.`

  const ids = invalid
    .map((entry) => (typeof entry?.id === 'string' ? entry.id : ''))
    .filter(Boolean)

  return {
    summary,
    idsLine: ids.length > 0 ? `Document IDs: ${ids.join(', ')}` : '',
  }
}
