import { describe, expect, it } from 'vitest'
import {
  archiveHabit,
  createHabit,
  updateHabitScheduleOrTarget,
} from '../habits/habitOperations.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import {
  computeHabitStats,
  formatCompletionRate,
  getActiveHabitStreaks,
  isHabitInHistory,
} from './habitStats.js'

const CREATED_NOW = '2026-01-01T00:00:00.000Z'

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeHabit({
  id = 'habit1',
  name = 'Read Books',
  startDate = '2026-11-01',
  endDate = null,
  frequencyType = 'daily',
  scheduledWeekdays = [],
  targetType = 'boolean',
  targetValue = undefined,
  targetUnit = null,
} = {}) {
  const res = createHabit(
    {
      name,
      description: '',
      category: 'Learning',
      icon: null,
      targetTimeLabel: null,
      startDate,
      endDate,
      frequencyType,
      scheduledWeekdays,
      targetType,
      targetValue,
      targetUnit,
    },
    { id, now: CREATED_NOW },
  )
  expect(res.ok).toBe(true)
  return res.habit
}

function addLog(logsByDate, habit, dateKey, input, todayKey = dateKey) {
  const res = saveDailyLog(
    { habit, dateKey, input },
    { todayKey, now: `${dateKey}T12:00:00.000Z` },
  )
  expect(res.ok).toBe(true)
  if (!logsByDate[dateKey]) {
    logsByDate[dateKey] = {}
  }
  logsByDate[dateKey][habit.id] = res.log
}

function addRawCompletedLog(logsByDate, habit, dateKey, completed = true) {
  if (!logsByDate[dateKey]) {
    logsByDate[dateKey] = {}
  }
  logsByDate[dateKey][habit.id] = {
    habitId: habit.id,
    date: dateKey,
    completed,
    value: null,
    nameSnapshot: habit.name,
    targetTypeSnapshot: 'boolean',
    targetValueSnapshot: null,
    targetUnitSnapshot: null,
    createdAt: `${dateKey}T10:00:00.000Z`,
    updatedAt: `${dateKey}T10:00:00.000Z`,
  }
}

describe('isHabitInHistory', () => {
  it('returns true for active habits including missing archivePeriods or corrupt open last period', () => {
    const active = makeHabit({ id: 'h1' })
    const missingPeriods = { ...active }
    delete missingPeriods.archivePeriods
    const corruptOpenPeriod = {
      ...active,
      status: 'active',
      archivePeriods: [{ from: '2026-11-10', to: null }],
    }

    expect(isHabitInHistory(active)).toBe(true)
    expect(isHabitInHistory(missingPeriods)).toBe(true)
    expect(isHabitInHistory({ ...active, archivePeriods: undefined })).toBe(true)
    expect(isHabitInHistory(corruptOpenPeriod)).toBe(true)
  })

  it('returns true for archived habits with an open last period and false for legacy archived habits', () => {
    const active = makeHabit({ id: 'h1', startDate: '2026-11-01' })
    const archivedOpen = archiveHabit(active, {
      todayKey: '2026-11-10',
      now: '2026-11-10T12:00:00.000Z',
    }).habit
    expect(isHabitInHistory(archivedOpen)).toBe(true)

    const legacyEmpty = { ...active, status: 'archived', archivePeriods: [] }
    const legacyMissing = { ...active, status: 'archived' }
    delete legacyMissing.archivePeriods
    const legacyUndefined = {
      ...active,
      status: 'archived',
      archivePeriods: undefined,
    }
    const legacyClosedLast = {
      ...active,
      status: 'archived',
      archivePeriods: [{ from: '2026-11-02', to: '2026-11-05' }],
    }
    const oddArchivePeriods = {
      ...active,
      status: 'archived',
      archivePeriods: 'corrupt',
    }
    const oddLastEntry = {
      ...active,
      status: 'archived',
      archivePeriods: [null],
    }

    expect(isHabitInHistory(legacyEmpty)).toBe(false)
    expect(isHabitInHistory(legacyMissing)).toBe(false)
    expect(isHabitInHistory(legacyUndefined)).toBe(false)
    expect(isHabitInHistory(legacyClosedLast)).toBe(false)
    expect(isHabitInHistory(oddArchivePeriods)).toBe(false)
    expect(isHabitInHistory(oddLastEntry)).toBe(false)
  })

  it('throws only when habit is not a plain object or has no status string', () => {
    expect(() => isHabitInHistory(null)).toThrow()
    expect(() => isHabitInHistory(undefined)).toThrow()
    expect(() => isHabitInHistory([])).toThrow()
    expect(() => isHabitInHistory('habit')).toThrow()
    expect(() => isHabitInHistory({})).toThrow()
    expect(() => isHabitInHistory({ status: '' })).toThrow()
    expect(() => isHabitInHistory({ status: 123 })).toThrow()
  })
})

describe('computeHabitStats', () => {
  it('returns zeros, null rate, and notScheduled when no eligible days exist', () => {
    // Starts Tue 2026-11-10, scheduled Mondays only, todayKey Thu 2026-11-12 -> 0 eligible days
    const habit = makeHabit({
      startDate: '2026-11-10',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon'],
    })
    expect(
      computeHabitStats({ habit, logsByDate: {}, todayKey: '2026-11-12' }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: 'notScheduled',
    })
  })

  it('returns zeros, null rate, and notScheduled when startDate is in the future', () => {
    const habit = makeHabit({ startDate: '2026-11-20' })
    expect(
      computeHabitStats({ habit, logsByDate: {}, todayKey: '2026-11-15' }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: 'notScheduled',
    })
  })

  it('counts one completed closed day accurately with today pending', () => {
    const habit = makeHabit({ startDate: '2026-11-10' })
    const logsByDate = {}
    addLog(logsByDate, habit, '2026-11-10', { completed: true })

    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-11' }),
    ).toEqual({
      currentStreak: 1,
      longestStreak: 1,
      eligibleClosedDays: 1,
      completedClosedDays: 1,
      completionRate: 100,
      todayState: 'pending',
    })
  })

  it('counts consecutive completed days, handles a break preserving longestStreak, and handles a longer past streak', () => {
    const habit = makeHabit({ startDate: '2026-11-01' })
    const logsByDate = {}
    // Run 1: Nov 1, 2, 3 (streak 3); miss Nov 4; Run 2: Nov 5, 6 (streak 2); today Nov 7 pending
    for (const dateKey of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06']) {
      addLog(logsByDate, habit, dateKey, { completed: true })
    }

    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-07' }),
    ).toEqual({
      currentStreak: 2,
      longestStreak: 3,
      eligibleClosedDays: 6,
      completedClosedDays: 5,
      completionRate: 83.3,
      todayState: 'pending',
    })
  })

  it('keeps Mon/Wed/Fri streak intact across Tue/Thu unscheduled days', () => {
    // 2026-11-02 is Mon, 11-04 Wed, 11-06 Fri, 11-09 Mon, today 11-10 Tue
    const habit = makeHabit({
      startDate: '2026-11-02',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon', 'wed', 'fri'],
    })
    const logsByDate = {}
    for (const dateKey of ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09']) {
      addLog(logsByDate, habit, dateKey, { completed: true })
    }

    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-10' }),
    ).toEqual({
      currentStreak: 4,
      longestStreak: 4,
      eligibleClosedDays: 4,
      completedClosedDays: 4,
      completionRate: 100,
      todayState: 'notScheduled',
    })
  })

  it('today completed adds to streak without entering rate, while today pending never breaks', () => {
    const habit = makeHabit({ startDate: '2026-11-01' })
    const logsByDate = {}
    addLog(logsByDate, habit, '2026-11-01', { completed: true })
    addLog(logsByDate, habit, '2026-11-02', { completed: true })
    // Nov 3 missed -> streak resets to 0
    // Nov 4 pending when todayKey = 2026-11-04
    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-04' }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 2,
      eligibleClosedDays: 3,
      completedClosedDays: 2,
      completionRate: 66.7,
      todayState: 'pending',
    })

    // Complete Nov 3 as well, then check Nov 4 completed -> today counts toward streak, not rate
    addLog(logsByDate, habit, '2026-11-03', { completed: true })
    addLog(logsByDate, habit, '2026-11-04', { completed: true })
    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-04' }),
    ).toEqual({
      currentStreak: 4,
      longestStreak: 4,
      eligibleClosedDays: 3,
      completedClosedDays: 3,
      completionRate: 100,
      todayState: 'completed',
    })
  })

  it('evaluates date equal to startDate correctly with zero closed days', () => {
    const habit = makeHabit({ startDate: '2026-11-10' })
    const logsByDate = {}
    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-10' }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: 'pending',
    })

    addLog(logsByDate, habit, '2026-11-10', { completed: true })
    expect(
      computeHabitStats({ habit, logsByDate, todayKey: '2026-11-10' }),
    ).toEqual({
      currentStreak: 1,
      longestStreak: 1,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: 'completed',
    })
  })

  it('respects endDate before todayKey, equal to todayKey, and in the past', () => {
    const endedPast = makeHabit({ startDate: '2026-11-01', endDate: '2026-11-03' })
    const logsByDate = {}
    addLog(logsByDate, endedPast, '2026-11-01', { completed: true })
    addLog(logsByDate, endedPast, '2026-11-02', { completed: true })
    addLog(logsByDate, endedPast, '2026-11-03', { completed: true })
    // Extra unscheduled later log ignored and doesn't break
    addRawCompletedLog(logsByDate, endedPast, '2026-11-04', true)

    expect(
      computeHabitStats({ habit: endedPast, logsByDate, todayKey: '2026-11-06' }),
    ).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      eligibleClosedDays: 3,
      completedClosedDays: 3,
      completionRate: 100,
      todayState: 'notScheduled',
    })

    const endsToday = makeHabit({ startDate: '2026-11-01', endDate: '2026-11-03' })
    const logsToday = {}
    addLog(logsToday, endsToday, '2026-11-01', { completed: true })
    addLog(logsToday, endsToday, '2026-11-02', { completed: true })
    expect(
      computeHabitStats({ habit: endsToday, logsByDate: logsToday, todayKey: '2026-11-03' }),
    ).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      eligibleClosedDays: 2,
      completedClosedDays: 2,
      completionRate: 100,
      todayState: 'pending',
    })
  })

  it('ignores archive period gaps so streaks continue seamlessly across restored intervals', () => {
    const base = makeHabit({ startDate: '2026-11-01' })
    const withArchiveGap = {
      ...base,
      archivePeriods: [{ from: '2026-11-03', to: '2026-11-06' }],
    }
    const logsByDate = {}
    addRawCompletedLog(logsByDate, withArchiveGap, '2026-11-01', true)
    addRawCompletedLog(logsByDate, withArchiveGap, '2026-11-02', true)
    // Nov 3, 4, 5 are in archive gap -> skipped cleanly even without logs
    addRawCompletedLog(logsByDate, withArchiveGap, '2026-11-06', true)

    expect(
      computeHabitStats({
        habit: withArchiveGap,
        logsByDate,
        todayKey: '2026-11-07',
      }),
    ).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      eligibleClosedDays: 3,
      completedClosedDays: 3,
      completionRate: 100,
      todayState: 'pending',
    })
  })

  it('evaluates historical logs using effective-dated schedule and target versions', () => {
    // Initially daily numeric target 5 starting 2026-11-02 (Mon)
    const v1 = makeHabit({
      startDate: '2026-11-02',
      frequencyType: 'daily',
      targetType: 'numeric',
      targetValue: 5,
      targetUnit: 'km',
    })
    const logsByDate = {}
    // Tue 2026-11-03 completed with value 5 (when schedule was daily and target was 5)
    addLog(logsByDate, v1, '2026-11-02', { value: 5 })
    addLog(logsByDate, v1, '2026-11-03', { value: 5 })

    // On 2026-11-04 (Wed), edit schedule to Mondays & Wednesdays only with higher target 10
    const editedRes = updateHabitScheduleOrTarget(
      v1,
      {
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon', 'wed'],
        targetType: 'numeric',
        targetValue: 10,
        targetUnit: 'km',
      },
      { todayKey: '2026-11-04', now: '2026-11-04T09:00:00.000Z' },
    )
    expect(editedRes.ok).toBe(true)
    const v2Habit = editedRes.habit

    // Wed 2026-11-04 completed with value 10
    addLog(logsByDate, v2Habit, '2026-11-04', { value: 10 })

    // On Thu 2026-11-05: Mon 11-02 (5 >= 5), Tue 11-03 (5 >= 5, daily v1), Wed 11-04 (10 >= 10)
    expect(
      computeHabitStats({ habit: v2Habit, logsByDate, todayKey: '2026-11-05' }),
    ).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      eligibleClosedDays: 3,
      completedClosedDays: 3,
      completionRate: 100,
      todayState: 'notScheduled',
    })
  })

  it('handles archived habit with open period (counts only before from) and legacy archived habit (zeros)', () => {
    const base = makeHabit({ startDate: '2026-11-01' })
    const logsByDate = {}
    addRawCompletedLog(logsByDate, base, '2026-11-01', true)
    addRawCompletedLog(logsByDate, base, '2026-11-02', true)
    // Missed 2026-11-03 (missing log)
    // Archived on 2026-11-04 -> Nov 4 & 5 excluded; even if a log exists on Nov 4 it stays excluded
    addRawCompletedLog(logsByDate, base, '2026-11-04', true)
    const archivedWithOpen = archiveHabit(base, {
      todayKey: '2026-11-04',
      now: '2026-11-04T12:00:00.000Z',
    }).habit

    expect(
      computeHabitStats({
        habit: archivedWithOpen,
        logsByDate,
        todayKey: '2026-11-05',
      }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 2,
      eligibleClosedDays: 3,
      completedClosedDays: 2,
      completionRate: 66.7,
      todayState: 'notScheduled',
    })

    const legacyArchived = { ...base, status: 'archived', archivePeriods: [] }
    expect(
      computeHabitStats({
        habit: legacyArchived,
        logsByDate,
        todayKey: '2026-11-05',
      }),
    ).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      eligibleClosedDays: 0,
      completedClosedDays: 0,
      completionRate: null,
      todayState: 'notScheduled',
    })
  })

  it.each([
    { completed: 1, total: 3, expected: 33.3 },
    { completed: 2, total: 3, expected: 66.7 },
    { completed: 1, total: 8, expected: 12.5 },
    { completed: 1, total: 16, expected: 6.3 },
    { completed: 3, total: 16, expected: 18.8 },
    { completed: 7, total: 16, expected: 43.8 },
    { completed: 5, total: 5, expected: 100 },
    { completed: 0, total: 4, expected: 0 },
  ])('rounds completionRate accurately for $completed/$total -> $expected', ({ completed, total, expected }) => {
    const startDate = '2026-11-01'
    const habit = makeHabit({ startDate })
    const logsByDate = {}
    for (let i = 0; i < completed; i += 1) {
      const day = String(i + 1).padStart(2, '0')
      addRawCompletedLog(logsByDate, habit, `2026-11-${day}`, true)
    }
    const todayKey = `2026-11-${String(total + 1).padStart(2, '0')}`
    const stats = computeHabitStats({ habit, logsByDate, todayKey })
    expect(stats.completedClosedDays).toBe(completed)
    expect(stats.eligibleClosedDays).toBe(total)
    expect(stats.completionRate).toBe(expected)
  })

  it('handles a 3-year span across 5 habits cleanly and does not mutate inputs', () => {
    const habits = Array.from({ length: 5 }, (_, idx) =>
      makeHabit({ id: `h${idx + 1}`, startDate: '2024-01-01' }),
    )
    const logsByDate = {
      '2024-01-01': {},
      '2026-12-30': {},
    }
    for (const habit of habits) {
      addRawCompletedLog(logsByDate, habit, '2024-01-01', true)
      addRawCompletedLog(logsByDate, habit, '2026-12-30', true)
    }

    const habitSnapshot = cloneDeep(habits[0])
    const logsSnapshot = cloneDeep(logsByDate)

    for (const habit of habits) {
      const stats = computeHabitStats({
        habit,
        logsByDate,
        todayKey: '2026-12-31',
      })
      expect(stats.eligibleClosedDays).toBe(1095)
      expect(stats.completedClosedDays).toBe(2)
      expect(stats.currentStreak).toBe(1)
    }

    expect(habits[0]).toEqual(habitSnapshot)
    expect(logsByDate).toEqual(logsSnapshot)
  })

  it('throws on invalid inputs', () => {
    const habit = makeHabit()
    expect(() => computeHabitStats()).toThrow()
    expect(() =>
      computeHabitStats({ habit: null, logsByDate: {}, todayKey: '2026-11-10' }),
    ).toThrow()
    expect(() =>
      computeHabitStats({ habit, logsByDate: null, todayKey: '2026-11-10' }),
    ).toThrow()
    expect(() =>
      computeHabitStats({ habit, logsByDate: [], todayKey: '2026-11-10' }),
    ).toThrow()
    expect(() =>
      computeHabitStats({ habit, logsByDate: {}, todayKey: '2026-02-29' }),
    ).toThrow()
    expect(() =>
      computeHabitStats({
        habit,
        logsByDate: { '2026-11-05': 'bad' },
        todayKey: '2026-11-10',
      }),
    ).toThrow()
  })
})

describe('getActiveHabitStreaks', () => {
  it('excludes archived habits, keeps active habit order, and preserves input references', () => {
    const h1 = makeHabit({ id: 'h1', name: 'One', startDate: '2026-11-01' })
    const h2 = archiveHabit(
      makeHabit({ id: 'h2', name: 'Archived Open', startDate: '2026-11-01' }),
      { todayKey: '2026-11-03', now: '2026-11-03T12:00:00.000Z' },
    ).habit
    const h3 = {
      ...makeHabit({ id: 'h3', name: 'Legacy Archived', startDate: '2026-11-01' }),
      status: 'archived',
      archivePeriods: [],
    }
    const h4 = makeHabit({ id: 'h4', name: 'Four', startDate: '2026-11-02' })

    const logsByDate = {}
    addLog(logsByDate, h1, '2026-11-01', { completed: true })
    addLog(logsByDate, h1, '2026-11-02', { completed: true })
    addLog(logsByDate, h4, '2026-11-02', { completed: true })

    const habits = [h1, h2, h3, h4]
    const habitsSnapshot = cloneDeep(habits)
    const logsSnapshot = cloneDeep(logsByDate)

    const result = getActiveHabitStreaks({
      habits,
      logsByDate,
      todayKey: '2026-11-03',
    })

    expect(result).toEqual([
      { habit: h1, currentStreak: 2, longestStreak: 2, completionRate: 100 },
      { habit: h4, currentStreak: 1, longestStreak: 1, completionRate: 100 },
    ])
    expect(result[0].habit).toBe(h1)
    expect(result[1].habit).toBe(h4)
    expect(habits).toEqual(habitsSnapshot)
    expect(logsByDate).toEqual(logsSnapshot)
  })

  it('throws on invalid arguments', () => {
    expect(() => getActiveHabitStreaks()).toThrow()
    expect(() =>
      getActiveHabitStreaks({
        habits: 'not-array',
        logsByDate: {},
        todayKey: '2026-11-05',
      }),
    ).toThrow()
    expect(() =>
      getActiveHabitStreaks({
        habits: [{}],
        logsByDate: {},
        todayKey: '2026-11-05',
      }),
    ).toThrow()
    expect(() =>
      getActiveHabitStreaks({
        habits: [],
        logsByDate: {},
        todayKey: 'bad',
      }),
    ).toThrow()
  })
})

describe('formatCompletionRate', () => {
  it.each([
    [null, '—'],
    [0, '0%'],
    [-0, '0%'],
    [12.5, '12.5%'],
    [100, '100%'],
    [85.7, '85.7%'],
    [33.35, '33.4%'],
    [33.34, '33.3%'],
    [99.95, '100%'],
    [1e-7, '0%'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatCompletionRate(input)).toBe(expected)
  })

  it.each([undefined, '50', NaN, Infinity, -Infinity, -0.1, 100.1, {}])(
    'throws for invalid value %s',
    (bad) => {
      expect(() => formatCompletionRate(bad)).toThrow()
    },
  )
})
