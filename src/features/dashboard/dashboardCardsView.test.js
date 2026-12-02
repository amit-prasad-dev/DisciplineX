import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  abandonChallenge,
  createChallenge,
  deriveChallengeProgress,
} from '../challenges/challengeOperations.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import { DAY_AGGREGATE_STATES } from '../stats/dayAggregate.js'
import {
  formatStreakCount,
  getActiveChallengeCardState,
  getActiveChallengeModel,
  getDashboardWeeklyOverview,
  getInvalidChallengesNotice,
  getStreakRows,
  getWeekDayDisplay,
  getWeekItemLabel,
} from './dashboardCardsView.js'

const TODAY = '2026-11-25' // Wednesday

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeHabit({
  id = 'h1',
  name = 'Read',
  startDate = '2026-11-01',
  status = 'active',
} = {}) {
  const res = createHabit(
    {
      name,
      description: '',
      category: 'Learning',
      icon: null,
      targetTimeLabel: null,
      startDate,
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      targetUnit: null,
    },
    { id, now: '2026-11-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return status === 'archived'
    ? archiveHabit(res.habit, {
        todayKey: '2026-11-24',
        now: '2026-11-24T12:00:00.000Z',
      }).habit
    : res.habit
}

function addLog(logsByDate, habit, dateKey, input = { completed: true }) {
  const res = saveDailyLog(
    { habit, dateKey, input },
    { todayKey: dateKey, now: `${dateKey}T12:00:00.000Z` },
  )
  expect(res.ok).toBe(true)
  if (!logsByDate[dateKey]) {
    logsByDate[dateKey] = {}
  }
  logsByDate[dateKey][habit.id] = res.log
}

describe('dashboardCardsView', () => {
  it('contains no React or Firebase imports', () => {
    const source = readFileSync(
      path.resolve(
        process.cwd(),
        'src/features/dashboard/dashboardCardsView.js',
      ),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:react|firebase)/)
  })

  it('formats streak counts with proper singular and plural wording', () => {
    expect(formatStreakCount(0)).toBe('0 scheduled days')
    expect(formatStreakCount(1)).toBe('1 scheduled day')
    expect(formatStreakCount(12)).toBe('12 scheduled days')

    expect(() => formatStreakCount(-1)).toThrow()
    expect(() => formatStreakCount(1.5)).toThrow()
    expect(() => formatStreakCount(Number.NaN)).toThrow()
    expect(() => formatStreakCount('1')).toThrow()
  })

  it('maps active habit streak rows without mutating inputs', () => {
    const streaks = [
      {
        habit: makeHabit({ id: 'h1', name: 'Run' }),
        currentStreak: 1,
        longestStreak: 12,
        completionRate: 80,
      },
      {
        habit: makeHabit({ id: 'h2', name: 'Meditate' }),
        currentStreak: 0,
        longestStreak: 0,
        completionRate: null,
      },
    ]
    const snap = cloneDeep(streaks)

    expect(getStreakRows(streaks)).toEqual([
      {
        habitId: 'h1',
        habitName: 'Run',
        currentText: 'Current streak: 1 scheduled day',
        longestText: 'Longest streak: 12 scheduled days',
      },
      {
        habitId: 'h2',
        habitName: 'Meditate',
        currentText: 'Current streak: 0 scheduled days',
        longestText: 'Longest streak: 0 scheduled days',
      },
    ])
    expect(streaks).toEqual(snap)
    expect(() => getStreakRows('bad')).toThrow()
  })

  it('builds Monday-first Dashboard weekly overview using active habits only (excluding archived habits)', () => {
    const activeHabit = makeHabit({
      id: 'hActive',
      name: 'Active',
      startDate: '2026-11-23', // Mon
    })
    // Archived habit completed on Monday 2026-11-23 before being archived on Tuesday 2026-11-24
    const preArchive = makeHabit({
      id: 'hArchived',
      name: 'Archived',
      startDate: '2026-11-23',
    })
    const logsByDate = {}
    addLog(logsByDate, preArchive, '2026-11-23', { completed: true })
    const archivedHabit = archiveHabit(preArchive, {
      todayKey: '2026-11-24',
      now: '2026-11-24T10:00:00.000Z',
    }).habit

    const habits = [activeHabit, archivedHabit]
    const habitsSnap = cloneDeep(habits)
    const logsSnap = cloneDeep(logsByDate)

    // Since activeHabit had no log on Monday 2026-11-23 and archivedHabit is ignored on Dashboard,
    // Monday must be noneCompleted (0 of 1 active), NOT someCompleted (1 of 2)!
    const overview = getDashboardWeeklyOverview({
      habits,
      logsByDate,
      todayKey: TODAY, // Wed 2026-11-25
    })

    expect(overview).toHaveLength(7)
    expect(overview.map((d) => [d.dateKey, d.weekdayKey, d.aggregate.state])).toEqual([
      ['2026-11-23', 'mon', DAY_AGGREGATE_STATES.NONE_COMPLETED],
      ['2026-11-24', 'tue', DAY_AGGREGATE_STATES.NONE_COMPLETED],
      ['2026-11-25', 'wed', DAY_AGGREGATE_STATES.PENDING],
      ['2026-11-26', 'thu', DAY_AGGREGATE_STATES.UPCOMING],
      ['2026-11-27', 'fri', DAY_AGGREGATE_STATES.UPCOMING],
      ['2026-11-28', 'sat', DAY_AGGREGATE_STATES.UPCOMING],
      ['2026-11-29', 'sun', DAY_AGGREGATE_STATES.UPCOMING],
    ])
    expect(overview[0].aggregate.scheduledCount).toBe(1)
    expect(overview[0].aggregate.completedCount).toBe(0)
    expect(habits).toEqual(habitsSnap)
    expect(logsByDate).toEqual(logsSnap)
  })

  it('handles empty or no-active-habits weekly overview with "No habits scheduled" (never "0 of 0")', () => {
    const archivedOnly = makeHabit({ id: 'hArch', status: 'archived' })

    for (const habits of [[], [archivedOnly]]) {
      const overview = getDashboardWeeklyOverview({
        habits,
        logsByDate: {},
        todayKey: TODAY,
      })
      expect(overview).toHaveLength(7)
      for (const day of overview) {
        expect(day.aggregate.state).toBe(DAY_AGGREGATE_STATES.NONE_SCHEDULED)
        const display = getWeekDayDisplay(day, TODAY)
        expect(display.accessibleLabel).toContain('No habits scheduled')
        expect(display.accessibleLabel).not.toContain('0 of 0')
      }
      expect(getWeekDayDisplay(overview[2], TODAY).isToday).toBe(true)
    }
  })

  it('generates accessible weekly item labels across all six aggregate states with singular/plural counts', () => {
    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-23',
          aggregate: {
            state: DAY_AGGREGATE_STATES.ALL_COMPLETED,
            completedCount: 1,
            scheduledCount: 1,
          },
        },
        TODAY,
      ),
    ).toBe('Monday 23 November 2026: All completed, 1 of 1 habit')

    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-24',
          aggregate: {
            state: DAY_AGGREGATE_STATES.SOME_COMPLETED,
            completedCount: 2,
            scheduledCount: 3,
          },
        },
        TODAY,
      ),
    ).toBe('Tuesday 24 November 2026: Some completed, 2 of 3 habits')

    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-24',
          aggregate: {
            state: DAY_AGGREGATE_STATES.NONE_COMPLETED,
            completedCount: 0,
            scheduledCount: 2,
          },
        },
        TODAY,
      ),
    ).toBe('Tuesday 24 November 2026: None completed, 0 of 2 habits')

    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-25',
          aggregate: {
            state: DAY_AGGREGATE_STATES.PENDING,
            completedCount: 0,
            scheduledCount: 3,
          },
        },
        TODAY,
      ),
    ).toBe('Wednesday 25 November 2026, Today: Pending, 0 of 3 completed so far')

    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-26',
          aggregate: {
            state: DAY_AGGREGATE_STATES.UPCOMING,
            completedCount: 0,
            scheduledCount: 1,
          },
        },
        TODAY,
      ),
    ).toBe('Thursday 26 November 2026: 1 habit scheduled')

    expect(
      getWeekItemLabel(
        {
          dateKey: '2026-11-27',
          aggregate: {
            state: DAY_AGGREGATE_STATES.NONE_SCHEDULED,
            completedCount: 0,
            scheduledCount: 0,
          },
        },
        TODAY,
      ),
    ).toBe('Friday 27 November 2026: No habits scheduled')
  })

  it('builds active challenge model for in-progress and upcoming challenges without mutating inputs', () => {
    const habit = makeHabit({ id: 'h1', startDate: '2026-11-01' })
    const inProg = createChallenge(
      {
        title: 'Mid-November Sprint',
        description: null,
        startDate: '2026-11-23',
        durationDays: 10,
        successRule: { type: 'minPercent', percent: 80 },
        linkedHabitIds: ['h1'],
      },
      {
        id: 'c1',
        now: '2026-11-23T08:00:00.000Z',
        todayKey: '2026-11-23',
        habits: [habit],
      },
    ).challenge

    const logsByDate = {}
    addLog(logsByDate, habit, '2026-11-23')
    const progress = deriveChallengeProgress({
      challenge: inProg,
      habits: [habit],
      logsByDate,
      todayKey: TODAY,
    })

    const chalSnap = cloneDeep(inProg)
    const progSnap = cloneDeep(progress)

    expect(
      getActiveChallengeModel({
        challenge: inProg,
        progress,
        habits: [habit],
      }),
    ).toEqual({
      id: 'c1',
      title: 'Mid-November Sprint',
      lifecycle: 'inProgress',
      progressLine: 'Day 3 of 10',
      progressCounts: '1 day completed · Current rate 50%',
      ruleText: 'At least 80% completed',
    })
    expect(inProg).toEqual(chalSnap)
    expect(progress).toEqual(progSnap)

    const upcoming = createChallenge(
      {
        title: 'December Reset',
        description: null,
        startDate: '2026-12-01',
        durationDays: 30,
        successRule: { type: 'allDays' },
        linkedHabitIds: ['h1'],
      },
      {
        id: 'c2',
        now: '2026-11-25T08:00:00.000Z',
        todayKey: TODAY,
        habits: [habit],
      },
    ).challenge
    const upProgress = deriveChallengeProgress({
      challenge: upcoming,
      habits: [habit],
      logsByDate: {},
      todayKey: TODAY,
    })

    expect(
      getActiveChallengeModel({
        challenge: upcoming,
        progress: upProgress,
        habits: [habit],
      }),
    ).toEqual({
      id: 'c2',
      title: 'December Reset',
      lifecycle: 'upcoming',
      progressLine: 'Starts on 1 Dec 2026',
      progressCounts: 'No eligible days yet',
      ruleText: 'Every day, every linked habit completed',
    })
  })

  it('resolves Active challenge card states across logsError, unconfirmed, error, loading, emptyWithInvalid, empty, and ready', () => {
    const habit = makeHabit({ id: 'h1' })
    const abandoned = abandonChallenge(
      createChallenge(
        {
          title: 'Old',
          description: null,
          startDate: TODAY,
          durationDays: 10,
          successRule: { type: 'allDays' },
          linkedHabitIds: ['h1'],
        },
        { id: 'cOld', now: '2026-11-25T08:00:00.000Z', todayKey: TODAY, habits: [habit] },
      ).challenge,
      { now: '2026-11-25T09:00:00.000Z' },
    ).challenge
    const staleProgress = deriveChallengeProgress({
      challenge: abandoned,
      habits: [habit],
      logsByDate: {},
      todayKey: TODAY,
    })

    // logs loadError overrides challenge states with dash and no per-card retry
    expect(
      getActiveChallengeCardState({
        challenge: abandoned,
        progress: staleProgress,
        logsStatus: 'loadError',
        challengesStatus: 'ready',
      }),
    ).toEqual({
      status: 'logsError',
      primaryText: '—',
      srStatusText: 'Not available yet',
    })

    // challenges unconfirmed refuses to present stale challenge data
    expect(
      getActiveChallengeCardState({
        challenge: abandoned,
        progress: staleProgress,
        logsStatus: 'ready',
        challengesStatus: 'unconfirmed',
        challengesUnconfirmedMessage: 'Custom unconfirmed notice',
      }),
    ).toEqual({
      status: 'unconfirmed',
      primaryText: '—',
      srStatusText: 'Not available yet',
      message: 'Custom unconfirmed notice',
    })

    // challenges loadError shows independent Retry
    expect(
      getActiveChallengeCardState({
        logsStatus: 'ready',
        challengesStatus: 'loadError',
        challengesLoadError: 'Network trouble',
      }),
    ).toEqual({
      status: 'challengesError',
      primaryText: '—',
      srStatusText: 'Not available yet',
      errorMessage: 'Network trouble',
      showRetry: true,
    })

    // loading from either challenges or logs
    expect(
      getActiveChallengeCardState({
        logsStatus: 'ready',
        challengesStatus: 'loading',
      }),
    ).toEqual({ status: 'loading', primaryText: 'Loading…' })

    expect(
      getActiveChallengeCardState({
        logsStatus: 'loading',
        challengesStatus: 'ready',
      }),
    ).toEqual({ status: 'loading', primaryText: 'Loading…' })

    // None picked + malformed challenges present -> does not claim zero challenges
    expect(
      getActiveChallengeCardState({
        challenge: null,
        logsStatus: 'ready',
        challengesStatus: 'ready',
        invalidChallengesCount: 2,
      }),
    ).toEqual({
      status: 'emptyWithInvalid',
      primaryText: '—',
      srStatusText: 'Unavailable',
      note: "Some saved challenges couldn't be read.",
      actionLabel: 'View challenges',
      actionTo: '/challenges',
    })

    // None picked + no invalid -> Create a challenge
    expect(
      getActiveChallengeCardState({
        challenge: null,
        logsStatus: 'ready',
        challengesStatus: 'ready',
        invalidChallengesCount: 0,
      }),
    ).toEqual({
      status: 'empty',
      primaryText: '—',
      srStatusText: 'No active challenge',
      actionLabel: 'Create a challenge',
      actionTo: '/challenges/new',
    })
  })

  it('formats invalid challenge doc notice with ids only', () => {
    expect(getInvalidChallengesNotice([])).toBeNull()
    expect(
      getInvalidChallengesNotice([
        { id: 'cBad1', reason: 'invalid-title' },
      ]),
    ).toEqual({
      summary: "1 saved challenge couldn't be read and is hidden.",
      idsLine: 'Document IDs: cBad1',
    })
    expect(
      getInvalidChallengesNotice([
        { id: 'cBad1', reason: 'invalid-title' },
        { id: 'cBad2', reason: 'missing-keys' },
      ]),
    ).toEqual({
      summary: "2 saved challenges couldn't be read and are hidden.",
      idsLine: 'Document IDs: cBad1, cBad2',
    })
  })
})
