import {
  DAILY_STATES,
  DAILY_STATE_LABELS,
} from '../dailyTracking/dailyConstants.js'

const VALID_LOGS_STATUSES = new Set(['loading', 'loadError', 'ready'])

const TODAY_BADGE_MAP = Object.freeze({
  [DAILY_STATES.COMPLETED]: Object.freeze({
    label: DAILY_STATE_LABELS[DAILY_STATES.COMPLETED],
    icon: 'check',
    className:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  }),
  [DAILY_STATES.PENDING]: Object.freeze({
    label: DAILY_STATE_LABELS[DAILY_STATES.PENDING],
    icon: 'circle',
    className:
      'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  }),
})

/**
 * Build the pure display model for the Dashboard "Today's progress" card.
 */
export function formatTodayProgress({ summary, logsStatus } = {}) {
  if (!VALID_LOGS_STATUSES.has(logsStatus)) {
    throw new Error(
      `Invalid logsStatus "${String(logsStatus)}": expected "loading", "loadError", or "ready".`,
    )
  }

  if (logsStatus === 'loading') {
    return {
      status: 'loading',
      primaryText: 'Loading…',
      isPlaceholderDash: false,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    }
  }

  if (logsStatus === 'loadError') {
    return {
      status: 'loadError',
      primaryText: '—',
      isPlaceholderDash: true,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    }
  }

  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new Error('formatTodayProgress requires a summary object when logsStatus is "ready".')
  }

  const { scheduledCount, completedCount } = summary
  if (!Number.isInteger(scheduledCount) || scheduledCount < 0) {
    throw new Error('Invalid summary.scheduledCount: expected a non-negative integer.')
  }
  if (!Number.isInteger(completedCount) || completedCount < 0) {
    throw new Error('Invalid summary.completedCount: expected a non-negative integer.')
  }
  if (completedCount > scheduledCount) {
    throw new Error('Invalid summary: completedCount cannot exceed scheduledCount.')
  }

  if (scheduledCount === 0) {
    return {
      status: 'ready',
      primaryText: 'No habits scheduled today',
      isPlaceholderDash: false,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    }
  }

  return {
    status: 'ready',
    primaryText: `${completedCount} of ${scheduledCount} completed so far today`,
    isPlaceholderDash: false,
    showInProgressNote: true,
    inProgressNote: 'Today is still in progress.',
    showRetry: false,
  }
}

/**
 * Map a derived daily state for today on the Dashboard to its badge metadata.
 * Only Completed and Pending are valid for today's scheduled active entries.
 */
export function getTodayEntryBadge(state) {
  if (typeof state !== 'string' || !Object.hasOwn(TODAY_BADGE_MAP, state)) {
    throw new Error(
      `Invalid Dashboard today entry state "${String(state)}": expected "completed" or "pending".`,
    )
  }
  return TODAY_BADGE_MAP[state]
}
