import { describe, expect, it } from 'vitest'
import { WEEKDAY_KEYS } from '../../utils/date.js'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import {
  buildNumericChartData,
  buildPerHabitChartData,
  buildWeeklyChartData,
  buildWeekdayChartData,
  MAX_WEEKLY_CHART_WEEKS,
  summarizeNumericSeries,
  summarizePerHabit,
  summarizeWeekdays,
  summarizeWeeklyTrend,
} from './analyticsChartData.js'

const NOW = '2026-01-01T00:00:00.000Z'

function makeHabit({
  id = 'h1',
  name = 'Read Books',
  startDate = '2026-05-01',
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

describe('analyticsChartData', () => {
  describe('buildWeeklyChartData & summarizeWeeklyTrend', () => {
    it('builds weekly points preserving null rates and partial current labels without mutating inputs', () => {
      const input = deepFreeze([
        {
          weekStart: '2026-11-16',
          weekEnd: '2026-11-22',
          firstDate: '2026-11-16',
          lastDate: '2026-11-22',
          isCurrentWeek: false,
          isPartial: false,
          completedCount: 0,
          eligibleCount: 0,
          completionRate: null,
        },
        {
          weekStart: '2026-11-23',
          weekEnd: '2026-11-29',
          firstDate: '2026-11-23',
          lastDate: '2026-11-29',
          isCurrentWeek: false,
          isPartial: false,
          completedCount: 9,
          eligibleCount: 10,
          completionRate: 90,
        },
        {
          weekStart: '2026-11-30',
          weekEnd: '2026-12-06',
          firstDate: '2026-11-30',
          lastDate: '2026-12-02',
          isCurrentWeek: true,
          isPartial: true,
          completedCount: 3,
          eligibleCount: 5,
          completionRate: 60,
        },
      ])

      const result = buildWeeklyChartData(input)
      expect(result).toEqual({
        isTruncated: false,
        omittedWeeksCount: 0,
        points: [
          {
            weekStart: '2026-11-16',
            label: '16 Nov',
            fullLabel: 'Mon 16 Nov \u2013 Sun 22 Nov',
            rate: null,
            completedCount: 0,
            eligibleCount: 0,
            isPartial: false,
            isCurrentWeek: false,
          },
          {
            weekStart: '2026-11-23',
            label: '23 Nov',
            fullLabel: 'Mon 23 Nov \u2013 Sun 29 Nov',
            rate: 90,
            completedCount: 9,
            eligibleCount: 10,
            isPartial: false,
            isCurrentWeek: false,
          },
          {
            weekStart: '2026-11-30',
            label: '30 Nov (so far)',
            fullLabel: 'Mon 30 Nov \u2013 Wed 2 Dec (so far)',
            rate: 60,
            completedCount: 3,
            eligibleCount: 5,
            isPartial: true,
            isCurrentWeek: true,
          },
        ],
      })

      expect(summarizeWeeklyTrend(result)).toBe(
        'Weekly completion ranged from 60% to 90%; the latest week so far is 60%.',
      )
    })

    it('caps weekly points to latest 26 weeks and reports omitted count', () => {
      const weeks = Array.from({ length: 30 }, (_, i) => {
        const day = String((i % 28) + 1).padStart(2, '0')
        const dateKey = `2026-01-${day}`
        return {
          weekStart: dateKey,
          weekEnd: dateKey,
          firstDate: dateKey,
          lastDate: dateKey,
          isCurrentWeek: i === 29,
          isPartial: i === 29,
          completedCount: i % 2,
          eligibleCount: 1,
          completionRate: (i % 2) * 100,
        }
      })

      const result = buildWeeklyChartData(weeks)
      expect(result.isTruncated).toBe(true)
      expect(result.omittedWeeksCount).toBe(4)
      expect(result.points).toHaveLength(MAX_WEEKLY_CHART_WEEKS)
      expect(result.points[0].rate).toBe(0)
      expect(result.points[result.points.length - 1].isCurrentWeek).toBe(true)
    })

    it('handles empty, all-null, single-point, and tied weekly summaries', () => {
      expect(summarizeWeeklyTrend(buildWeeklyChartData([]))).toBe(
        'No eligible days in this range.',
      )
      expect(
        summarizeWeeklyTrend({
          points: [{ rate: null }],
        }),
      ).toBe('No eligible days in this range.')

      expect(
        summarizeWeeklyTrend({
          points: [{ rate: 40, isPartial: false, isCurrentWeek: false }],
        }),
      ).toBe('Weekly completion is 40%.')

      expect(
        summarizeWeeklyTrend({
          points: [
            { rate: 100, isPartial: false, isCurrentWeek: false },
            { rate: 100, isPartial: true, isCurrentWeek: true },
          ],
        }),
      ).toBe(
        'Weekly completion stayed at 100%; the latest week so far is 100%.',
      )
    })
  })

  describe('buildPerHabitChartData & summarizePerHabit', () => {
    it('filters null-rate habits, adds (archived) axis label, truncates long names, and sorts rate desc then name asc', () => {
      const hA = makeHabit({ id: 'hA', name: 'Meditation Practice' })
      const hB = makeHabit({
        id: 'hB',
        name: 'Very Long Habit Name That Exceeds Twenty Characters',
      })
      const hArch = archiveHabit(
        makeHabit({ id: 'hArch', name: 'Old Evening Walk' }),
        { todayKey: '2026-05-10', now: '2026-05-10T00:00:00.000Z' },
      ).habit
      const hNull = makeHabit({ id: 'hNull', name: 'Zero Eligible' })

      const input = deepFreeze([
        {
          habit: hArch,
          completedCount: 4,
          eligibleCount: 7,
          completionRate: 57.1,
          currentStreak: null,
          longestStreak: null,
        },
        {
          habit: hB,
          completedCount: 1,
          eligibleCount: 1,
          completionRate: 100,
          currentStreak: 1,
          longestStreak: 1,
        },
        {
          habit: hA,
          completedCount: 4,
          eligibleCount: 7,
          completionRate: 57.1,
          currentStreak: 0,
          longestStreak: 4,
        },
        {
          habit: hNull,
          completedCount: 0,
          eligibleCount: 0,
          completionRate: null,
          currentStreak: 0,
          longestStreak: 0,
        },
      ])

      const points = buildPerHabitChartData(input)
      expect(points).toEqual([
        {
          habitId: 'hB',
          name: 'Very Long Habit Name That Exceeds Twenty Characters',
          shortName: 'Very Long Habit Nam\u2026',
          axisLabel: 'Very Long Habit Nam\u2026',
          rate: 100,
          completedCount: 1,
          eligibleCount: 1,
          counts: '1 of 1 habit-days',
          isArchived: false,
        },
        {
          habitId: 'hA',
          name: 'Meditation Practice',
          shortName: 'Meditation Practice',
          axisLabel: 'Meditation Practice',
          rate: 57.1,
          completedCount: 4,
          eligibleCount: 7,
          counts: '4 of 7 habit-days',
          isArchived: false,
        },
        {
          habitId: 'hArch',
          name: 'Old Evening Walk',
          shortName: 'Old Evening W\u2026',
          axisLabel: 'Old Evening W\u2026 (archived)',
          rate: 57.1,
          completedCount: 4,
          eligibleCount: 7,
          counts: '4 of 7 habit-days',
          isArchived: true,
        },
      ])

      expect(summarizePerHabit(points)).toBe(
        'Highest: Very Long Habit Name That Exceeds Twenty Characters at 100%; lowest: Meditation Practice, Old Evening Walk at 57.1%.',
      )
    })

    it('handles empty, single-habit, and tied per-habit summaries', () => {
      expect(summarizePerHabit([])).toBe('No eligible days in this range.')
      expect(
        summarizePerHabit([
          { name: 'Read', rate: 0, counts: '0 of 3 habit-days' },
        ]),
      ).toBe('Read: 0% (0 of 3 habit-days).')
      expect(
        summarizePerHabit([
          { name: 'Read', rate: 80, counts: '4 of 5 habit-days' },
          { name: 'Walk', rate: 80, counts: '8 of 10 habit-days' },
        ]),
      ).toBe('All 2 habits are at 80%.')
    })
  })

  describe('buildWeekdayChartData & summarizeWeekdays', () => {
    it('preserves Monday-first order and formats best/weakest weekday summary including ties', () => {
      const pattern = deepFreeze(
        WEEKDAY_KEYS.map((weekdayKey) => {
          if (weekdayKey === 'tue') {
            return { weekdayKey, completedCount: 6, eligibleCount: 7, completionRate: 85.7 }
          }
          if (weekdayKey === 'sun') {
            return { weekdayKey, completedCount: 2, eligibleCount: 5, completionRate: 40 }
          }
          return { weekdayKey, completedCount: 0, eligibleCount: 0, completionRate: null }
        }),
      )

      const points = buildWeekdayChartData(pattern)
      expect(points.map((p) => p.shortLabel)).toEqual([
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ])
      expect(points[0].rate).toBeNull()
      expect(points[1].rate).toBe(85.7)
      expect(summarizeWeekdays(points)).toBe(
        'Best day: Tuesday at 85.7%; weakest: Sunday at 40%.',
      )

      // All-null weekdays
      expect(
        summarizeWeekdays(
          WEEKDAY_KEYS.map((weekdayKey) => ({
            weekdayKey,
            label: weekdayKey,
            rate: null,
          })),
        ),
      ).toBe('No eligible days in this range.')
    })
  })

  describe('buildNumericChartData & summarizeNumericSeries', () => {
    it('builds numeric chart series including target in yDomain and plain-language summaries', () => {
      const hNum = makeHabit({ id: 'hNum', name: 'Core Java' })
      const numericTrends = deepFreeze({
        startDate: '2026-11-23',
        endDate: '2026-11-29',
        windowLimitedTo90Days: false,
        series: [
          {
            habit: hNum,
            targetUnit: 'minutes',
            points: [
              {
                dateKey: '2026-11-23',
                value: 30,
                targetValue: 60,
                targetUnit: 'minutes',
                completed: false,
              },
              {
                dateKey: '2026-11-25',
                value: 45,
                targetValue: 60,
                targetUnit: 'minutes',
                completed: false,
              },
            ],
          },
        ],
      })

      const chartBlocks = buildNumericChartData(numericTrends)
      expect(chartBlocks).toEqual([
        {
          key: 'hNum:minutes',
          title: 'Core Java (minutes)',
          targetUnit: 'minutes',
          targetValue: 60,
          yDomain: [0, 60],
          points: [
            {
              dateKey: '2026-11-23',
              label: '23 Nov',
              fullLabel: '23 Nov 2026',
              value: 30,
              targetValue: 60,
              targetUnit: 'minutes',
              completed: false,
            },
            {
              dateKey: '2026-11-25',
              label: '25 Nov',
              fullLabel: '25 Nov 2026',
              value: 45,
              targetValue: 60,
              targetUnit: 'minutes',
              completed: false,
            },
          ],
        },
      ])

      expect(summarizeNumericSeries(chartBlocks[0])).toBe(
        'Core Java (minutes): ranged from 30 to 45 minutes across 2 entries; latest 45 minutes.',
      )
      expect(
        summarizeNumericSeries({
          title: 'Empty',
          targetUnit: null,
          points: [],
        }),
      ).toBe('No logged values in this range.')
      expect(
        summarizeNumericSeries({
          title: 'Single',
          targetUnit: 'km',
          points: [{ value: 5, targetValue: 5 }],
        }),
      ).toBe('Single: 1 entry at 5 km (target 5 km).')
    })

    it('throws on malformed inputs across chart builders', () => {
      expect(() => buildWeeklyChartData(null)).toThrow()
      expect(() => buildPerHabitChartData(null)).toThrow()
      expect(() => buildWeekdayChartData(null)).toThrow()
      expect(() => buildNumericChartData(null)).toThrow()
      expect(() => summarizeWeeklyTrend(null)).toThrow()
      expect(() => summarizePerHabit(null)).toThrow()
      expect(() => summarizeWeekdays(null)).toThrow()
      expect(() => summarizeNumericSeries(null)).toThrow()
    })
  })
})
