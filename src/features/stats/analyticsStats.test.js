import { describe, expect, it } from 'vitest'
import { addDaysToDateKey, WEEKDAY_KEYS } from '../../utils/date.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import {
  archiveHabit,
  createHabit,
  restoreHabit,
  updateHabitScheduleOrTarget,
} from '../habits/habitOperations.js'
import {
  ANALYTICS_MIN_DATA_DAYS,
  ANALYTICS_RANGES,
  calculateCompletionRate,
  computeAnalyticsReport,
  getNumericValueTrends,
  getOverallCompletionSummary,
  getPerHabitCompletionRates,
  getWeekdayPattern,
  getWeeklyCompletionTrend,
  MAX_NUMERIC_TREND_DAYS,
  resolveAnalyticsDateRange,
} from './analyticsStats.js'

const CREATED_NOW = '2023-01-01T00:00:00.000Z'

function makeHabit({
  id = 'h1',
  name = 'Morning Habit',
  startDate = '2026-05-01',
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

function deepFreeze(value) {
  if (!value || typeof value !== 'object') {
    return value
  }
  Object.freeze(value)
  for (const key of Object.keys(value)) {
    deepFreeze(value[key])
  }
  return value
}

function archiveAt(habit, dateKey) {
  const res = archiveHabit(habit, {
    todayKey: dateKey,
    now: `${dateKey}T00:00:00.000Z`,
  })
  expect(res.ok).toBe(true)
  return res.habit
}

function restoreAt(habit, dateKey) {
  const res = restoreHabit(habit, {
    todayKey: dateKey,
    now: `${dateKey}T00:00:00.000Z`,
  })
  expect(res.ok).toBe(true)
  return res.habit
}

function sumCounts(items) {
  return items.reduce(
    (acc, item) => ({
      completedCount: acc.completedCount + item.completedCount,
      eligibleCount: acc.eligibleCount + item.eligibleCount,
    }),
    { completedCount: 0, eligibleCount: 0 },
  )
}

describe('analyticsStats', () => {
  describe('input validation & calculateCompletionRate', () => {
    it('throws on invalid completion-rate counts and returns null when eligibleCount is 0', () => {
      expect(calculateCompletionRate(0, 0)).toBeNull()
      expect(calculateCompletionRate(1, 3)).toBe(33.3)
      expect(calculateCompletionRate(2, 3)).toBe(66.7)

      expect(() => calculateCompletionRate(-1, 5)).toThrow()
      expect(() => calculateCompletionRate(6, 5)).toThrow()
      expect(() => calculateCompletionRate(1.5, 5)).toThrow()
      expect(() => calculateCompletionRate(0, -1)).toThrow()
      expect(() => calculateCompletionRate(0, 2.5)).toThrow()
    })

    it('throws clear errors on invalid arguments to analytics exports', () => {
      const habit = makeHabit()
      const validArgs = {
        habits: [habit],
        logsByDate: {},
        todayKey: '2026-05-10',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      }

      expect(() => computeAnalyticsReport()).toThrow()
      expect(() =>
        computeAnalyticsReport({ ...validArgs, range: '14d' }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({ ...validArgs, habits: 'not-array' }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({ ...validArgs, habits: [{ ...habit, id: '' }] }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({
          ...validArgs,
          habits: [{ ...habit, versions: [] }],
        }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({ ...validArgs, logsByDate: [] }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({
          ...validArgs,
          logsByDate: { '2026-05-05': [] },
        }),
      ).toThrow()
      expect(() =>
        computeAnalyticsReport({ ...validArgs, todayKey: '2026-02-29' }),
      ).toThrow()
      expect(() =>
        resolveAnalyticsDateRange({
          range: 'bad',
          habits: [habit],
          todayKey: '2026-05-10',
        }),
      ).toThrow()
    })

    it('never mutates deep-frozen habits or logsByDate inputs', () => {
      const habit = makeHabit({
        id: 'hFreeze',
        startDate: '2026-05-01',
        targetType: 'numeric',
        targetValue: 10,
        targetUnit: 'pages',
      })
      const logsByDate = {}
      for (let i = 0; i < 8; i += 1) {
        const d = addDaysToDateKey('2026-05-01', i)
        addLog(logsByDate, habit, d, { value: 10 + i })
      }

      const frozenHabits = deepFreeze([habit])
      const frozenLogs = deepFreeze(logsByDate)
      const params = {
        habits: frozenHabits,
        logsByDate: frozenLogs,
        todayKey: '2026-05-10',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      }

      const report = computeAnalyticsReport(params)
      expect(report.summary.completedCount).toBe(8)
      expect(getOverallCompletionSummary(params)).toEqual(report.summary)
      expect(getWeeklyCompletionTrend(params)).toEqual(report.weeklyTrend)
      expect(getPerHabitCompletionRates(params)).toEqual(report.perHabitRates)
      expect(getWeekdayPattern(params)).toEqual(report.weekdayPattern)
      expect(getNumericValueTrends(params)).toEqual(report.numericTrends)
    })
  })

  describe('closed days, pending/completed today exclusion & ranges', () => {
    it('excludes todayKey from all analytics metrics even when completed today, and ignores future logs', () => {
      const habit = makeHabit({
        id: 'hToday',
        startDate: '2026-05-01',
        targetType: 'numeric',
        targetValue: 10,
        targetUnit: 'mins',
      })
      const logsByDate = {}
      // 7 closed days (2026-05-01..2026-05-07): 4 completed, 3 missed
      for (let i = 0; i < 4; i += 1) {
        addLog(logsByDate, habit, addDaysToDateKey('2026-05-01', i), {
          value: 10,
        })
      }
      // Completed on todayKey (2026-05-08) - must be excluded from analytics rates and numeric points
      addLog(logsByDate, habit, '2026-05-08', { value: 50 }, '2026-05-08')
      // Future stray log on 2026-05-09 - must be excluded
      logsByDate['2026-05-09'] = {
        hToday: {
          ...logsByDate['2026-05-08'].hToday,
          date: '2026-05-09',
        },
      }

      const report = computeAnalyticsReport({
        habits: [habit],
        logsByDate,
        todayKey: '2026-05-08',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })

      expect(report.summary).toEqual({
        range: '7d',
        startDate: '2026-05-01',
        endDate: '2026-05-07',
        completedCount: 4,
        eligibleCount: 7,
        completionRate: 57.1,
        closedDaysInRange: 7,
        hasEnoughData: true,
      })
      // Active habit streak from computeHabitStats still counts completed todayKey
      expect(report.perHabitRates[0]).toMatchObject({
        completedCount: 4,
        eligibleCount: 7,
        completionRate: 57.1,
        currentStreak: 1,
        longestStreak: 4,
      })
      expect(report.numericTrends.series[0].points.map((p) => p.dateKey)).toEqual([
        '2026-05-01',
        '2026-05-02',
        '2026-05-03',
        '2026-05-04',
      ])
    })

    it('resolves 7d, 30d, 90d as [todayKey - N, todayKey - 1] and clamps to earliest eligible date and habit bounds', () => {
      const hEarly = makeHabit({
        id: 'hEarly',
        startDate: '2026-01-01',
        endDate: '2026-03-15',
      })
      const hLate = makeHabit({
        id: 'hLate',
        startDate: '2026-04-20',
      })
      const todayKey = '2026-05-10'

      expect(
        resolveAnalyticsDateRange({
          range: '7d',
          habits: [hEarly, hLate],
          todayKey,
        }),
      ).toEqual({
        range: '7d',
        startDate: '2026-05-03',
        endDate: '2026-05-09',
        earliestEligibleDate: '2026-01-01',
        closedDaysInRange: 7,
        hasClosedDays: true,
      })

      expect(
        resolveAnalyticsDateRange({
          range: '30d',
          habits: [hLate],
          todayKey,
        }),
      ).toEqual({
        range: '30d',
        startDate: '2026-04-20',
        endDate: '2026-05-09',
        earliestEligibleDate: '2026-04-20',
        closedDaysInRange: 20,
        hasClosedDays: true,
      })

      expect(
        resolveAnalyticsDateRange({
          range: '90d',
          habits: [hEarly, hLate],
          todayKey,
        }),
      ).toEqual({
        range: '90d',
        startDate: '2026-02-09',
        endDate: '2026-05-09',
        earliestEligibleDate: '2026-01-01',
        closedDaysInRange: 90,
        hasClosedDays: true,
      })

      expect(
        resolveAnalyticsDateRange({
          range: 'all',
          habits: [hEarly, hLate],
          todayKey,
        }),
      ).toEqual({
        range: 'all',
        startDate: '2026-01-01',
        endDate: '2026-05-09',
        earliestEligibleDate: '2026-01-01',
        closedDaysInRange: 129,
        hasClosedDays: true,
      })
    })

    it('returns null rates and hasClosedDays false when no closed eligible days exist', () => {
      const futureHabit = makeHabit({ id: 'hFuture', startDate: '2026-05-10' })
      const report = computeAnalyticsReport({
        habits: [futureHabit],
        logsByDate: {},
        todayKey: '2026-05-10',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })

      expect(report.summary).toEqual({
        range: '7d',
        startDate: null,
        endDate: '2026-05-09',
        completedCount: 0,
        eligibleCount: 0,
        completionRate: null,
        closedDaysInRange: 0,
        hasEnoughData: false,
      })
      expect(report.weeklyTrend).toEqual([])
      expect(report.perHabitRates).toEqual([
        {
          habit: futureHabit,
          completedCount: 0,
          eligibleCount: 0,
          completionRate: null,
          currentStreak: 0,
          longestStreak: 0,
        },
      ])
      expect(report.weekdayPattern).toHaveLength(7)
      for (const entry of report.weekdayPattern) {
        expect(entry.completionRate).toBeNull()
        expect(entry.eligibleCount).toBe(0)
      }
      expect(report.numericTrends).toEqual({
        startDate: null,
        endDate: '2026-05-09',
        windowLimitedTo90Days: false,
        series: [],
      })
    })
  })

  describe('hasEnoughData 6 / 7 / 8 closed-day boundary', () => {
    it('evaluates closedDaysInRange >= 7 AND overall eligibleCount > 0 around 6, 7, and 8 days', () => {
      const habit6 = makeHabit({ id: 'hBoundary', startDate: '2026-05-01' })
      const logs = {}
      addLog(logs, habit6, '2026-05-01', { completed: true })

      const day6 = computeAnalyticsReport({
        habits: [habit6],
        logsByDate: logs,
        todayKey: '2026-05-07',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })
      expect(day6.summary.closedDaysInRange).toBe(6)
      expect(day6.summary.hasEnoughData).toBe(false)
      // Per-habit table still returns active habit data even below 7 days
      expect(day6.perHabitRates[0].eligibleCount).toBe(6)

      const day7 = computeAnalyticsReport({
        habits: [habit6],
        logsByDate: logs,
        todayKey: '2026-05-08',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })
      expect(day7.summary.closedDaysInRange).toBe(7)
      expect(day7.summary.hasEnoughData).toBe(true)

      const day8 = computeAnalyticsReport({
        habits: [habit6],
        logsByDate: logs,
        todayKey: '2026-05-09',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })
      expect(day8.summary.closedDaysInRange).toBe(8)
      expect(day8.summary.hasEnoughData).toBe(true)
    })

    it('keeps hasEnoughData false when closedDaysInRange >= 7 only through a non-scheduled/0-eligible window', () => {
      // Earliest eligible date was 2026-05-01, then restored on 2026-05-15 -> during 7d window (2026-05-06..2026-05-12) 0 eligible days
      const archived = archiveAt(
        makeHabit({ id: 'hGap', startDate: '2026-05-01' }),
        '2026-05-04',
      )
      const report = computeAnalyticsReport({
        habits: [archived],
        logsByDate: {},
        todayKey: '2026-05-13',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })

      expect(report.summary.closedDaysInRange).toBe(7)
      expect(report.summary.eligibleCount).toBe(0)
      expect(report.summary.completionRate).toBeNull()
      expect(report.summary.hasEnoughData).toBe(false)
    })
  })

  describe('eligibility, archive periods, versions, partial numeric & missing logs', () => {
    it('uses isHabitEligibleOn and archivePeriods (never status) across active, archived, restored and legacy habits', () => {
      // Phase 7+ archived habit: eligible 2026-05-01..2026-05-04, archived 2026-05-05..null
      const logsByDate = {}
      const rawPhase7 = makeHabit({ id: 'hArch7', startDate: '2026-05-01' })
      addLog(logsByDate, rawPhase7, '2026-05-01', { completed: true })
      addLog(logsByDate, rawPhase7, '2026-05-02', { completed: true })
      // Stray historical log inside the later archived period (2026-05-06) must be ignored
      addLog(logsByDate, rawPhase7, '2026-05-06', { completed: true })
      const phase7Archived = archiveAt(rawPhase7, '2026-05-05')

      // Restored habit: eligible 2026-05-01..2026-05-02, archived 2026-05-03..2026-05-06, eligible again 2026-05-07..
      const r0 = makeHabit({ id: 'hRest', startDate: '2026-05-01' })
      addLog(logsByDate, r0, '2026-05-01', { completed: true })
      const r1 = archiveAt(r0, '2026-05-03')
      const restored = restoreAt(r1, '2026-05-07')
      addLog(logsByDate, restored, '2026-05-07', { completed: true })

      // Archived habit with zero eligible days in the 30d and 7d ranges (eligible Apr 1..8)
      const oldArchived = archiveAt(
        makeHabit({ id: 'hOldArch', startDate: '2026-04-01' }),
        '2026-04-09',
      )

      // Legacy pre-Phase-7 archived habit without archivePeriods
      const legacyArchived = {
        ...makeHabit({ id: 'hLegacy', startDate: '2026-05-01' }),
        status: 'archived',
        archivePeriods: [],
      }

      const report = computeAnalyticsReport({
        habits: [phase7Archived, restored, oldArchived, legacyArchived],
        logsByDate,
        todayKey: '2026-05-10',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })

      // hArch7 eligible: May 1..4 (4 days, 2 completed)
      // hRest eligible: May 1..2, 7..9 (5 days, 2 completed)
      expect(report.summary.completedCount).toBe(4)
      expect(report.summary.eligibleCount).toBe(9)
      expect(report.summary.completionRate).toBe(44.4)

      expect(report.perHabitRates.map((row) => row.habit.id)).toEqual([
        'hArch7',
        'hRest',
      ])
      expect(report.perHabitRates[0]).toMatchObject({
        completedCount: 2,
        eligibleCount: 4,
        completionRate: 50,
        currentStreak: null,
        longestStreak: null,
      })
      expect(report.perHabitRates[1]).toMatchObject({
        completedCount: 2,
        eligibleCount: 5,
        completionRate: 40,
        currentStreak: 0,
        longestStreak: 1,
      })

      // Over 7d window (2026-05-03..2026-05-09), hArch7 has 2 eligible days (May 3..4, 0 completed)
      const sevenDayRates = getPerHabitCompletionRates({
        habits: [phase7Archived, oldArchived],
        logsByDate,
        todayKey: '2026-05-10',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })
      expect(sevenDayRates.map((row) => row.habit.id)).toEqual(['hArch7'])
    })

    it('respects effective-dated schedule version changes and excludes partial numeric logs from completions', () => {
      const logsByDate = {}
      const h0 = makeHabit({
        id: 'hVer',
        startDate: '2026-05-04', // Monday
        frequencyType: 'daily',
        targetType: 'boolean',
      })
      // May 4 Mon & May 5 Tue completed (boolean)
      addLog(logsByDate, h0, '2026-05-04', { completed: true })
      addLog(logsByDate, h0, '2026-05-05', { completed: true })

      // From 2026-05-06 (Wed): switch to Wed/Fri numeric target 10 pages
      const h1 = updateHabitScheduleOrTarget(
        h0,
        {
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['wed', 'fri'],
          targetType: 'numeric',
          targetValue: 10,
          targetUnit: 'pages',
        },
        { todayKey: '2026-05-06', now: '2026-05-06T00:00:00.000Z' },
      ).habit
      // May 6 Wed: partial numeric log (5 / 10 -> completed: false)
      addLog(logsByDate, h1, '2026-05-06', { value: 5 })
      // May 8 Fri: target met (12 / 10 -> completed: true)
      addLog(logsByDate, h1, '2026-05-08', { value: 12 })

      // Mon-Sun May 4..May 10; todayKey = May 12 -> May 11 Mon is numeric unlogged (missed)
      const report = computeAnalyticsReport({
        habits: [h1],
        logsByDate,
        todayKey: '2026-05-12',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })

      // Eligible closed days: May 4, 5 (bool, 2/2), May 6 (partial 5/10, 0/1), May 8 (12/10, 1/1), May 11 Mon not scheduled!
      expect(report.summary.completedCount).toBe(3)
      expect(report.summary.eligibleCount).toBe(4)
      expect(report.summary.completionRate).toBe(75)

      // Numeric trend only includes May 6 (partial 5) and May 8 (12), never boolean days or missing days
      expect(report.numericTrends.series).toEqual([
        {
          habit: h1,
          targetUnit: 'pages',
          points: [
            {
              dateKey: '2026-05-06',
              value: 5,
              targetValue: 10,
              targetUnit: 'pages',
              completed: false,
            },
            {
              dateKey: '2026-05-08',
              value: 12,
              targetValue: 10,
              targetUnit: 'pages',
              completed: true,
            },
          ],
        },
      ])
    })

    it('computes rates from summed counts (not unweighted averages of habit rates) and counts missing logs as missed', () => {
      const hOne = makeHabit({
        id: 'hOne',
        startDate: '2026-05-04', // Monday
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon'],
      })
      const hTwo = makeHabit({
        id: 'hTwo',
        startDate: '2026-05-04',
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon', 'tue'],
      })
      const logsByDate = {}
      addLog(logsByDate, hOne, '2026-05-04', { completed: true }) // 1/1 = 100%
      // hTwo has 0/2 = 0% (missing logs count as missed)

      const summary = getOverallCompletionSummary({
        habits: [hOne, hTwo],
        logsByDate,
        todayKey: '2026-05-07',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })

      // Summed: 1 / 3 = 33.3% (unweighted average of 100% and 0% would be 50%)
      expect(summary.completedCount).toBe(1)
      expect(summary.eligibleCount).toBe(3)
      expect(summary.completionRate).toBe(33.3)
    })
  })

  describe('weekly buckets, weekday pattern, calendar boundaries & leap day', () => {
    it('builds Monday-first buckets with labelled partial left-edge and current weeks, and omits Monday current week with 0 closed days', () => {
      const habit = makeHabit({ id: 'hWeeks', startDate: '2025-12-24' })
      const logsByDate = {}
      // 2025-12-29 Mon .. 2026-01-04 Sun crosses month & year boundary
      addLog(logsByDate, habit, '2025-12-31', { completed: true })
      addLog(logsByDate, habit, '2026-01-01', { completed: true })
      // Partial current week when todayKey is Thursday 2026-01-08 -> closed Mon Jan 5..Wed Jan 7
      addLog(logsByDate, habit, '2026-01-05', { completed: true })

      // 30d window with todayKey=2026-01-08 starts 2025-12-09 (clamped to earliestEligibleDate 2025-12-24 Wed)
      const bucketsThu = getWeeklyCompletionTrend({
        habits: [habit],
        logsByDate,
        todayKey: '2026-01-08',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })

      expect(bucketsThu).toEqual([
        {
          weekStart: '2025-12-22',
          weekEnd: '2025-12-28',
          firstDate: '2025-12-24',
          lastDate: '2025-12-28',
          isCurrentWeek: false,
          isPartial: true,
          completedCount: 0,
          eligibleCount: 5,
          completionRate: 0,
        },
        {
          weekStart: '2025-12-29',
          weekEnd: '2026-01-04',
          firstDate: '2025-12-29',
          lastDate: '2026-01-04',
          isCurrentWeek: false,
          isPartial: false,
          completedCount: 2,
          eligibleCount: 7,
          completionRate: 28.6,
        },
        {
          weekStart: '2026-01-05',
          weekEnd: '2026-01-11',
          firstDate: '2026-01-05',
          lastDate: '2026-01-07',
          isCurrentWeek: true,
          isPartial: true,
          completedCount: 1,
          eligibleCount: 3,
          completionRate: 33.3,
        },
      ])

      // When todayKey is Monday 2026-01-05, current week 2026-01-05..2026-01-11 has 0 closed days and is omitted
      const bucketsMon = getWeeklyCompletionTrend({
        habits: [habit],
        logsByDate,
        todayKey: '2026-01-05',
        range: ANALYTICS_RANGES.THIRTY_DAYS,
      })
      expect(bucketsMon.map((b) => b.weekStart)).toEqual([
        '2025-12-22',
        '2025-12-29',
      ])
      expect(bucketsMon[1]).toMatchObject({
        weekEnd: '2026-01-04',
        lastDate: '2026-01-04',
        isCurrentWeek: false,
        isPartial: false,
      })
    })

    it('handles month-end transitions and leap day 2024-02-29 accurately in weekly and weekday aggregations', () => {
      const habit = makeHabit({ id: 'hLeap', startDate: '2024-02-26' })
      const logsByDate = {}
      addLog(logsByDate, habit, '2024-02-29', { completed: true }) // Thursday leap day
      addLog(logsByDate, habit, '2025-02-27', { completed: true }) // Thursday in non-leap 2025

      const leapWeekReport = computeAnalyticsReport({
        habits: [habit],
        logsByDate,
        todayKey: '2024-03-04', // Monday -> previous closed week is 2024-02-26..2024-03-03 (7 days incl Feb 29)
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })

      expect(leapWeekReport.weeklyTrend).toEqual([
        {
          weekStart: '2024-02-26',
          weekEnd: '2024-03-03',
          firstDate: '2024-02-26',
          lastDate: '2024-03-03',
          isCurrentWeek: false,
          isPartial: false,
          completedCount: 1,
          eligibleCount: 7,
          completionRate: 14.3,
        },
      ])
      expect(leapWeekReport.weekdayPattern.map((w) => w.weekdayKey)).toEqual(
        WEEKDAY_KEYS,
      )
      const thuBucket = leapWeekReport.weekdayPattern.find(
        (w) => w.weekdayKey === 'thu',
      )
      expect(thuBucket).toEqual({
        weekdayKey: 'thu',
        completedCount: 1,
        eligibleCount: 1,
        completionRate: 100,
      })

      // Non-leap Feb/Mar week: 2025-02-24..2025-03-02 has no Feb 29
      const nonLeapWeek = getWeeklyCompletionTrend({
        habits: [habit],
        logsByDate,
        todayKey: '2025-03-03',
        range: ANALYTICS_RANGES.SEVEN_DAYS,
      })
      expect(nonLeapWeek).toEqual([
        {
          weekStart: '2025-02-24',
          weekEnd: '2025-03-02',
          firstDate: '2025-02-24',
          lastDate: '2025-03-02',
          isCurrentWeek: false,
          isPartial: false,
          completedCount: 1,
          eligibleCount: 7,
          completionRate: 14.3,
        },
      ])
    })
  })

  describe('numeric value trends (90-day cap, unit splits, zero vs missing)', () => {
    it('splits series per habit and targetUnit, keeps explicit 0 and partial logs, omits missing/null logs, and marks 90-day cap on "all"', () => {
      const logsByDate = {}
      const startKey = '2026-01-01'
      const todayKey = addDaysToDateKey(startKey, 120) // 120 closed days > 90-day numeric cap
      const numericFloor = addDaysToDateKey(todayKey, -MAX_NUMERIC_TREND_DAYS)

      const h0 = makeHabit({
        id: 'hNumSplit',
        startDate: startKey,
        targetType: 'numeric',
        targetValue: 30,
        targetUnit: 'mins',
      })
      // Day 5 (outside 90-day cap): should be omitted from numeric points even for 'all'
      addLog(logsByDate, h0, addDaysToDateKey(startKey, 5), { value: 45 })
      // Inside 90-day cap under 'mins': explicit 0 (completed: false) and partial 20 (completed: false)
      addLog(logsByDate, h0, numericFloor, { value: 0 })
      const dMinsPartial = addDaysToDateKey(numericFloor, 2)
      addLog(logsByDate, h0, dMinsPartial, { value: 20 })

      // Switch unit to 'hrs' at numericFloor + 5 days
      const dSwitchHrs = addDaysToDateKey(numericFloor, 5)
      const h1 = updateHabitScheduleOrTarget(
        h0,
        {
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 2,
          targetUnit: 'hrs',
        },
        { todayKey: dSwitchHrs, now: `${dSwitchHrs}T00:00:00.000Z` },
      ).habit
      addLog(logsByDate, h1, dSwitchHrs, { value: 2.5 })

      // Switch boolean -> numeric: existing boolean log on numericFloor + 10 has value: null until re-saved -> omitted
      const b0 = makeHabit({
        id: 'hBoolToNum',
        startDate: startKey,
        targetType: 'boolean',
      })
      const dBoolSwitch = addDaysToDateKey(numericFloor, 10)
      addLog(logsByDate, b0, dBoolSwitch, { completed: true })
      const b1 = updateHabitScheduleOrTarget(
        b0,
        {
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 5,
          targetUnit: 'km',
        },
        { todayKey: dBoolSwitch, now: `${dBoolSwitch}T00:00:00.000Z` },
      ).habit
      const dAfterBool = addDaysToDateKey(dBoolSwitch, 1)
      addLog(logsByDate, b1, dAfterBool, { value: 5 })

      const allNumeric = getNumericValueTrends({
        habits: [h1, b1],
        logsByDate,
        todayKey,
        range: ANALYTICS_RANGES.ALL_TIME,
      })

      expect(allNumeric.windowLimitedTo90Days).toBe(true)
      expect(allNumeric.startDate).toBe(numericFloor)
      expect(allNumeric.endDate).toBe(addDaysToDateKey(todayKey, -1))
      expect(allNumeric.series).toEqual([
        {
          habit: h1,
          targetUnit: 'mins',
          points: [
            {
              dateKey: numericFloor,
              value: 0,
              targetValue: 30,
              targetUnit: 'mins',
              completed: false,
            },
            {
              dateKey: dMinsPartial,
              value: 20,
              targetValue: 30,
              targetUnit: 'mins',
              completed: false,
            },
          ],
        },
        {
          habit: h1,
          targetUnit: 'hrs',
          points: [
            {
              dateKey: dSwitchHrs,
              value: 2.5,
              targetValue: 2,
              targetUnit: 'hrs',
              completed: true,
            },
          ],
        },
        {
          habit: b1,
          targetUnit: 'km',
          points: [
            {
              dateKey: dAfterBool,
              value: 5,
              targetValue: 5,
              targetUnit: 'km',
              completed: true,
            },
          ],
        },
      ])

      // For exact 90d range, windowLimitedTo90Days is false
      const ninetyNumeric = getNumericValueTrends({
        habits: [h1],
        logsByDate,
        todayKey,
        range: ANALYTICS_RANGES.NINETY_DAYS,
      })
      expect(ninetyNumeric.windowLimitedTo90Days).toBe(false)
    })
  })

  describe('totals reconciliation & 3-year by 5-habit scale run', () => {
    it('reconciles summary, weekly buckets, per-habit totals, and weekday totals over a 3-year × 5-habit dataset', () => {
      const startDate = '2023-12-05'
      const todayKey = '2026-12-05' // Spans 2024 leap year (1096 closed days total)
      const habits = [
        makeHabit({ id: 'h1', name: 'Read', startDate, frequencyType: 'daily' }),
        makeHabit({
          id: 'h2',
          name: 'Lift',
          startDate,
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon', 'wed', 'fri'],
        }),
        makeHabit({
          id: 'h3',
          name: 'Hydrate',
          startDate,
          targetType: 'numeric',
          targetValue: 2000,
          targetUnit: 'ml',
        }),
        makeHabit({
          id: 'h4',
          name: 'Journal',
          startDate: '2024-02-28',
          frequencyType: 'daily',
        }),
        archiveAt(
          makeHabit({
            id: 'h5',
            name: 'Early Run',
            startDate,
            targetType: 'numeric',
            targetValue: 5,
            targetUnit: 'km',
          }),
          '2025-06-01',
        ),
      ]

      const logsByDate = {}
      for (let i = 0; i < 1096; i += 1) {
        const dateKey = addDaysToDateKey(startDate, i)
        logsByDate[dateKey] = {}
        if (i % 2 === 0) {
          logsByDate[dateKey].h1 = { habitId: 'h1', date: dateKey, completed: true, value: null }
        }
        if (i % 3 === 0) {
          logsByDate[dateKey].h3 = { habitId: 'h3', date: dateKey, completed: true, value: 2200 }
        }
        if (dateKey >= '2024-02-28' && i % 5 === 0) {
          logsByDate[dateKey].h4 = { habitId: 'h4', date: dateKey, completed: true, value: null }
        }
        if (dateKey < '2025-06-01' && i % 4 === 0) {
          logsByDate[dateKey].h5 = { habitId: 'h5', date: dateKey, completed: true, value: 5 }
        }
      }

      const report = computeAnalyticsReport({
        habits,
        logsByDate,
        todayKey,
        range: ANALYTICS_RANGES.ALL_TIME,
      })

      expect(report.summary.closedDaysInRange).toBe(1096)
      expect(report.summary.hasEnoughData).toBe(true)
      expect(report.summary.eligibleCount).toBeGreaterThan(4000)

      // Exact reconciliation across summary, weeklyTrend, perHabitRates, weekdayPattern
      const weeklyTotals = sumCounts(report.weeklyTrend)
      const perHabitTotals = sumCounts(report.perHabitRates)
      const weekdayTotals = sumCounts(report.weekdayPattern)

      expect(weeklyTotals).toEqual({
        completedCount: report.summary.completedCount,
        eligibleCount: report.summary.eligibleCount,
      })
      expect(perHabitTotals).toEqual({
        completedCount: report.summary.completedCount,
        eligibleCount: report.summary.eligibleCount,
      })
      expect(weekdayTotals).toEqual({
        completedCount: report.summary.completedCount,
        eligibleCount: report.summary.eligibleCount,
      })

      // 3-year numeric window for 'all' is capped at last 90 closed days (h5 archived before window, h3 active)
      expect(report.numericTrends.windowLimitedTo90Days).toBe(true)
      expect(report.numericTrends.startDate).toBe(
        addDaysToDateKey(todayKey, -MAX_NUMERIC_TREND_DAYS),
      )
      expect(report.numericTrends.series).toHaveLength(1)
      expect(report.numericTrends.series[0].habit.id).toBe('h3')
      expect(report.numericTrends.series[0].points.length).toBeLessThanOrEqual(
        MAX_NUMERIC_TREND_DAYS,
      )
      expect(ANALYTICS_MIN_DATA_DAYS).toBe(7)
    })
  })
})
