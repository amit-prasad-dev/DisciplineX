import { describe, expect, it } from 'vitest'
import { createHabit, archiveHabit } from '../habits/habitOperations.js'
import { computeAnalyticsReport } from './analyticsStats.js'
import {
  ANALYTICS_RANGE_OPTIONS,
  buildNumericSeriesRows,
  buildPerHabitRows,
  buildWeekdayRows,
  buildWeeklyRows,
  formatCountOfEligible,
  formatRangeSummary,
  getAnalyticsViewState,
  getNotEnoughDataMessage,
} from './analyticsView.js'

const NOW = '2026-11-01T00:00:00.000Z'

function makeHabit({
  id = 'h1',
  name = 'Core Java',
  startDate = '2026-11-23',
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
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType,
      targetValue,
      targetUnit,
    },
    { id, now: NOW },
  )
  expect(res.ok).toBe(true)
  return res.habit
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

describe('analyticsView', () => {
  it('exposes the four expected range options with 30d matching Last 30 days', () => {
    expect(ANALYTICS_RANGE_OPTIONS).toEqual([
      { value: '7d', label: 'Last 7 days' },
      { value: '30d', label: 'Last 30 days' },
      { value: '90d', label: 'Last 90 days' },
      { value: 'all', label: 'All time' },
    ])
  })

  describe('getAnalyticsViewState', () => {
    it('follows exact precedence: habitsLoading -> habitsError -> noHabits -> history-loading -> historyError -> ready', () => {
      expect(
        getAnalyticsViewState({
          habitsView: 'loading',
          historyStatus: 'loadError',
          habitsCount: 0,
        }),
      ).toBe('habitsLoading')

      expect(
        getAnalyticsViewState({
          habitsView: 'loadError',
          historyStatus: 'ready',
          habitsCount: 0,
        }),
      ).toBe('habitsError')

      // No habits beats failed or loading history once habits are resolved
      expect(
        getAnalyticsViewState({
          habitsView: 'ready',
          historyStatus: 'loadError',
          habitsCount: 0,
        }),
      ).toBe('noHabits')

      expect(
        getAnalyticsViewState({
          habitsView: 'ready',
          historyStatus: 'loading',
          habitsCount: 0,
        }),
      ).toBe('noHabits')

      expect(
        getAnalyticsViewState({
          habitsView: 'unconfirmed',
          historyStatus: 'idle',
          habitsCount: 2,
        }),
      ).toBe('history-loading')

      expect(
        getAnalyticsViewState({
          habitsView: 'ready',
          historyStatus: 'loading',
          habitsCount: 2,
        }),
      ).toBe('history-loading')

      expect(
        getAnalyticsViewState({
          habitsView: 'ready',
          historyStatus: 'loadError',
          habitsCount: 2,
        }),
      ).toBe('historyError')

      expect(
        getAnalyticsViewState({
          habitsView: 'ready',
          historyStatus: 'ready',
          habitsCount: 2,
        }),
      ).toBe('ready')
    })

    it('throws on invalid habitsCount', () => {
      expect(() =>
        getAnalyticsViewState({ habitsView: 'ready', historyStatus: 'ready', habitsCount: -1 }),
      ).toThrow()
    })
  })

  describe('formatRangeSummary & formatCountOfEligible', () => {
    it('formats closed date ranges without Intl and returns em dash when no closed days exist', () => {
      expect(
        formatRangeSummary({
          startDate: '2026-11-23',
          endDate: '2026-11-29',
        }),
      ).toBe('23 Nov 2026 to 29 Nov 2026')

      expect(
        formatRangeSummary({
          startDate: null,
          endDate: '2026-11-29',
          hasClosedDays: false,
        }),
      ).toBe('—')
    })

    it('formats eligible counts and avoids 0 of 0', () => {
      expect(formatCountOfEligible(0, 0)).toBe('No eligible days')
      expect(formatCountOfEligible(7, 10)).toBe('7 of 10 habit-days')
      expect(formatCountOfEligible(0, 5)).toBe('0 of 5 habit-days')
      expect(() => formatCountOfEligible(6, 5)).toThrow()
    })
  })

  describe('row builders & not-enough-data message', () => {
    it('builds weekly, per-habit, weekday, and numeric series rows from a frozen report without mutating inputs', () => {
      const hActive = makeHabit({
        id: 'h1',
        name: 'Core Java',
        startDate: '2026-11-23', // Monday
        targetType: 'numeric',
        targetValue: 60,
        targetUnit: 'minutes',
      })
      const hArchived = archiveHabit(
        makeHabit({ id: 'h2', name: 'Old Sprint', startDate: '2026-11-23' }),
        { todayKey: '2026-11-27', now: '2026-11-27T00:00:00.000Z' },
      ).habit
      const hZero = makeHabit({
        id: 'h3',
        name: 'Future Habit',
        startDate: '2026-12-03',
      })

      const logsByDate = {
        '2026-11-23': {
          h1: { habitId: 'h1', date: '2026-11-23', completed: true, value: 75 },
          h2: { habitId: 'h2', date: '2026-11-23', completed: false, value: null },
        },
        '2026-11-24': {
          h1: { habitId: 'h1', date: '2026-11-24', completed: false, value: 30 },
        },
        '2026-11-30': {
          h1: { habitId: 'h1', date: '2026-11-30', completed: true, value: 60 },
        },
      }

      const report = deepFreeze(
        computeAnalyticsReport({
          habits: [hActive, hArchived, hZero],
          logsByDate,
          todayKey: '2026-12-03', // Thu: current week Mon Nov 30..Wed Dec 2 partial; prior week Mon Nov 23..Sun Nov 29 full
          range: '30d',
        }),
      )

      expect(buildWeeklyRows(report.weeklyTrend)).toEqual([
        {
          weekStart: '2026-11-23',
          label: 'Mon 23 Nov \u2013 Sun 29 Nov',
          rateText: '9.1%',
          countsText: '1 of 11 habit-days',
          isPartial: false,
          isCurrentWeek: false,
        },
        {
          weekStart: '2026-11-30',
          label: 'Mon 30 Nov \u2013 Wed 2 Dec (so far)',
          rateText: '33.3%',
          countsText: '1 of 3 habit-days',
          isPartial: true,
          isCurrentWeek: true,
        },
      ])

      expect(buildPerHabitRows(report.perHabitRates)).toEqual([
        {
          habitId: 'h1',
          name: 'Core Java',
          isArchived: false,
          rateText: '20%',
          countsText: '2 of 10 habit-days',
          currentStreakText: '0 scheduled days',
          longestStreakText: '1 scheduled day',
        },
        {
          habitId: 'h2',
          name: 'Old Sprint',
          isArchived: true,
          rateText: '0%',
          countsText: '0 of 4 habit-days',
          currentStreakText: '—',
          longestStreakText: '—',
        },
        {
          habitId: 'h3',
          name: 'Future Habit',
          isArchived: false,
          rateText: '—',
          countsText: 'No eligible days',
          currentStreakText: '0 scheduled days',
          longestStreakText: '0 scheduled days',
        },
      ])

      const weekdayRows = buildWeekdayRows(report.weekdayPattern)
      expect(weekdayRows.map((row) => row.label)).toEqual([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ])
      expect(weekdayRows[0]).toEqual({
        weekdayKey: 'mon',
        label: 'Monday',
        rateText: '66.7%',
        countsText: '2 of 3 habit-days',
      })
      expect(weekdayRows[3]).toEqual({
        weekdayKey: 'thu',
        label: 'Thursday',
        rateText: '0%',
        countsText: '0 of 2 habit-days',
      })

      expect(buildNumericSeriesRows(report.numericTrends)).toEqual({
        windowNote: null,
        blocks: [
          {
            key: 'h1:minutes',
            title: 'Core Java (minutes)',
            targetUnit: 'minutes',
            rows: [
              {
                dateKey: '2026-11-23',
                dateLabel: '23 Nov 2026',
                valueText: '75 minutes',
                targetText: '60 minutes',
                completedText: 'Target met',
              },
              {
                dateKey: '2026-11-24',
                dateLabel: '24 Nov 2026',
                valueText: '30 minutes',
                targetText: '60 minutes',
                completedText: 'Below target',
              },
              {
                dateKey: '2026-11-30',
                dateLabel: '30 Nov 2026',
                valueText: '60 minutes',
                targetText: '60 minutes',
                completedText: 'Target met',
              },
            ],
          },
        ],
      })

      expect(getNotEnoughDataMessage({ closedDaysInRange: 0 })).toEqual({
        title: 'Not enough data yet',
        detail: 'Analytics need at least 7 closed days; 0 so far.',
      })
      expect(getNotEnoughDataMessage({ summary: { closedDaysInRange: 5 } })).toEqual({
        title: 'Not enough data yet',
        detail: 'Analytics need at least 7 closed days; 5 so far.',
      })
    })

    it('handles clamped left-edge partial week, empty inputs, and 90-day numeric window note', () => {
      expect(
        buildWeeklyRows([
          {
            weekStart: '2026-11-23',
            weekEnd: '2026-11-29',
            firstDate: '2026-11-25',
            lastDate: '2026-11-29',
            isCurrentWeek: false,
            isPartial: true,
            completedCount: 0,
            eligibleCount: 0,
            completionRate: null,
          },
        ]),
      ).toEqual([
        {
          weekStart: '2026-11-23',
          label: 'Wed 25 Nov \u2013 Sun 29 Nov',
          rateText: '—',
          countsText: 'No eligible days',
          isPartial: true,
          isCurrentWeek: false,
        },
      ])

      expect(buildWeeklyRows([])).toEqual([])
      expect(buildPerHabitRows([])).toEqual([])
      expect(
        buildNumericSeriesRows({ windowLimitedTo90Days: true, series: [] }),
      ).toEqual({
        windowNote: 'Showing up to the last 90 closed days.',
        blocks: [],
      })
    })

    it('throws on invalid inputs across all view helpers', () => {
      expect(() => formatRangeSummary(null)).toThrow()
      expect(() => buildWeeklyRows('bad')).toThrow()
      expect(() => buildWeeklyRows([null])).toThrow()
      expect(() => buildPerHabitRows('bad')).toThrow()
      expect(() => buildPerHabitRows([{}])).toThrow()
      expect(() => buildWeekdayRows('bad')).toThrow()
      expect(() => buildWeekdayRows([])).toThrow()
      expect(() => buildNumericSeriesRows(null)).toThrow()
      expect(() => getNotEnoughDataMessage(null)).toThrow()
      expect(() =>
        getNotEnoughDataMessage({ closedDaysInRange: -1 }),
      ).toThrow()
    })
  })
})
