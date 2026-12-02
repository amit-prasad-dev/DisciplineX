import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DAILY_STATES } from '../dailyTracking/dailyConstants.js'
import { formatTodayProgress, getTodayEntryBadge } from './todayProgress.js'

describe('formatTodayProgress', () => {
  it('returns loading state model', () => {
    expect(formatTodayProgress({ summary: null, logsStatus: 'loading' })).toEqual({
      status: 'loading',
      primaryText: 'Loading…',
      isPlaceholderDash: false,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    })
  })

  it('returns loadError state model with placeholder dash and no per-card retry', () => {
    expect(
      formatTodayProgress({ summary: { scheduledCount: 2, completedCount: 1 }, logsStatus: 'loadError' }),
    ).toEqual({
      status: 'loadError',
      primaryText: '—',
      isPlaceholderDash: true,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    })
  })

  it('returns "No habits scheduled today" when ready and M = 0 (never "0 of 0")', () => {
    expect(
      formatTodayProgress({
        summary: { scheduledCount: 0, completedCount: 0 },
        logsStatus: 'ready',
      }),
    ).toEqual({
      status: 'ready',
      primaryText: 'No habits scheduled today',
      isPlaceholderDash: false,
      showInProgressNote: false,
      inProgressNote: null,
      showRetry: false,
    })
  })

  it('returns "0 of M completed so far today" and in-progress line when ready and completed = 0', () => {
    expect(
      formatTodayProgress({
        summary: { scheduledCount: 3, completedCount: 0 },
        logsStatus: 'ready',
      }),
    ).toEqual({
      status: 'ready',
      primaryText: '0 of 3 completed so far today',
      isPlaceholderDash: false,
      showInProgressNote: true,
      inProgressNote: 'Today is still in progress.',
      showRetry: false,
    })
  })

  it('returns "N of M completed so far today" for partial completion', () => {
    expect(
      formatTodayProgress({
        summary: { scheduledCount: 4, completedCount: 2 },
        logsStatus: 'ready',
      }),
    ).toEqual({
      status: 'ready',
      primaryText: '2 of 4 completed so far today',
      isPlaceholderDash: false,
      showInProgressNote: true,
      inProgressNote: 'Today is still in progress.',
      showRetry: false,
    })
  })

  it('returns "M of M completed so far today" and keeps the in-progress line when all scheduled today are done', () => {
    expect(
      formatTodayProgress({
        summary: { scheduledCount: 3, completedCount: 3 },
        logsStatus: 'ready',
      }),
    ).toEqual({
      status: 'ready',
      primaryText: '3 of 3 completed so far today',
      isPlaceholderDash: false,
      showInProgressNote: true,
      inProgressNote: 'Today is still in progress.',
      showRetry: false,
    })
  })

  it('throws a programmer error for invalid logsStatus or missing ready summary', () => {
    expect(() => formatTodayProgress()).toThrowError()
    expect(() => formatTodayProgress({ logsStatus: 'idle' })).toThrowError()
    expect(() =>
      formatTodayProgress({ summary: null, logsStatus: 'ready' }),
    ).toThrowError()
  })

  it('throws a programmer error for negative counts or completedCount > scheduledCount', () => {
    expect(() =>
      formatTodayProgress({
        summary: { scheduledCount: -1, completedCount: 0 },
        logsStatus: 'ready',
      }),
    ).toThrowError()

    expect(() =>
      formatTodayProgress({
        summary: { scheduledCount: 2, completedCount: -1 },
        logsStatus: 'ready',
      }),
    ).toThrowError()

    expect(() =>
      formatTodayProgress({
        summary: { scheduledCount: 2, completedCount: 3 },
        logsStatus: 'ready',
      }),
    ).toThrowError()

    expect(() =>
      formatTodayProgress({
        summary: { scheduledCount: 1.5, completedCount: 1 },
        logsStatus: 'ready',
      }),
    ).toThrowError()
  })
})

describe('getTodayEntryBadge', () => {
  it('maps Completed and Pending to label, icon, and classes', () => {
    expect(getTodayEntryBadge(DAILY_STATES.COMPLETED)).toMatchObject({
      label: 'Completed',
      icon: 'check',
    })
    expect(getTodayEntryBadge(DAILY_STATES.PENDING)).toMatchObject({
      label: 'Pending',
      icon: 'circle',
    })
  })

  it('throws a programmer error for upcoming, missed, notScheduled, or invalid states', () => {
    expect(() => getTodayEntryBadge(DAILY_STATES.UPCOMING)).toThrowError()
    expect(() => getTodayEntryBadge(DAILY_STATES.MISSED)).toThrowError()
    expect(() => getTodayEntryBadge(DAILY_STATES.NOT_SCHEDULED)).toThrowError()
    expect(() => getTodayEntryBadge('unknown')).toThrowError()
    expect(() => getTodayEntryBadge(null)).toThrowError()
  })
})

describe('todayProgress module purity', () => {
  it('contains no React or Firebase imports', () => {
    const source = readFileSync(
      new URL('./todayProgress.js', import.meta.url),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"]react/)
    expect(source).not.toMatch(/from\s+['"]firebase/)
  })
})
