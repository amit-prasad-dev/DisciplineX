import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import { DAILY_STATES } from '../dailyTracking/dailyConstants.js'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import { DAY_AGGREGATE_STATES, getDayAggregate } from '../stats/dayAggregate.js'
import {
  buildMonthView,
  formatDayHeading,
  getDayCellLabel,
  getDayDetail,
  goToNextMonth,
  goToPreviousMonth,
  goToThisMonth,
  parseTrackerDateParam,
  resolveInitialTrackerDate,
} from './calendarView.js'

function makeHabit({
  id = 'h1',
  name = 'Read',
  category = 'Learning',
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
      category,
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
    { id, now: '2026-01-01T00:00:00.000Z' },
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
  return res.log
}

describe('calendarView', () => {
  it('contains no React or Firebase imports', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'src/features/calendar/calendarView.js'),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:react|firebase)/)
  })

  it('formats day headings with fixed weekday and month arrays', () => {
    expect(formatDayHeading('2026-11-29')).toBe('Sunday 29 November 2026')
    expect(formatDayHeading('2026-06-01')).toBe('Monday 1 June 2026')
    expect(() => formatDayHeading('2026-02-29')).toThrow()
  })

  it('builds month view for November 2026 and June 2026 (Monday 1st) with aggregates only on inMonth cells', () => {
    const habit = makeHabit({ id: 'h1', startDate: '2026-06-01' })
    const logsByDate = {}
    addLog(logsByDate, habit, '2026-11-29', { completed: true })

    const novWeeks = buildMonthView({
      habits: [habit],
      logsByDate,
      monthKey: '2026-11',
      todayKey: '2026-11-29',
    })
    expect(novWeeks).toHaveLength(6)
    expect(novWeeks[0][0]).toEqual({
      dateKey: '2026-10-26',
      inMonth: false,
      dayNumber: 26,
      isToday: false,
      aggregate: null,
    })
    const nov29Cell = novWeeks[4][6]
    expect(nov29Cell.dateKey).toBe('2026-11-29')
    expect(nov29Cell.inMonth).toBe(true)
    expect(nov29Cell.dayNumber).toBe(29)
    expect(nov29Cell.isToday).toBe(true)
    expect(nov29Cell.aggregate.state).toBe(DAY_AGGREGATE_STATES.ALL_COMPLETED)

    const juneWeeks = buildMonthView({
      habits: [habit],
      logsByDate: {},
      monthKey: '2026-06',
      todayKey: '2026-11-29',
    })
    expect(juneWeeks).toHaveLength(5)
    expect(juneWeeks[0][0].inMonth).toBe(true)
    expect(juneWeeks[0][0].dateKey).toBe('2026-06-01')
    expect(juneWeeks[0][0].aggregate.state).toBe(
      DAY_AGGREGATE_STATES.NONE_COMPLETED,
    )
    expect(juneWeeks[4][2].inMonth).toBe(false)
    expect(juneWeeks[4][2].aggregate).toBeNull()
  })

  it('produces accessible day cell labels for every aggregate state and today cell', () => {
    expect(
      getDayCellLabel({
        dateKey: '2026-11-28',
        inMonth: true,
        isToday: false,
        aggregate: {
          state: DAY_AGGREGATE_STATES.NONE_SCHEDULED,
          completedCount: 0,
          scheduledCount: 0,
        },
      }),
    ).toBe('Saturday 28 November 2026: No habits scheduled')

    expect(
      getDayCellLabel({
        dateKey: '2026-11-30',
        inMonth: true,
        isToday: false,
        aggregate: {
          state: DAY_AGGREGATE_STATES.UPCOMING,
          completedCount: 0,
          scheduledCount: 3,
        },
      }),
    ).toBe('Monday 30 November 2026: 3 habits scheduled')

    expect(
      getDayCellLabel({
        dateKey: '2026-11-29',
        inMonth: true,
        isToday: true,
        aggregate: {
          state: DAY_AGGREGATE_STATES.SOME_COMPLETED,
          completedCount: 2,
          scheduledCount: 3,
        },
      }),
    ).toBe('Sunday 29 November 2026, Today: Some completed, 2 of 3 habits')

    expect(
      getDayCellLabel({
        dateKey: '2026-11-29',
        inMonth: true,
        isToday: true,
        aggregate: {
          state: DAY_AGGREGATE_STATES.ALL_COMPLETED,
          completedCount: 1,
          scheduledCount: 1,
        },
      }),
    ).toBe('Sunday 29 November 2026, Today: All completed, 1 of 1 habit')

    expect(
      getDayCellLabel({
        dateKey: '2026-11-27',
        inMonth: true,
        isToday: false,
        aggregate: {
          state: DAY_AGGREGATE_STATES.NONE_COMPLETED,
          completedCount: 0,
          scheduledCount: 2,
        },
      }),
    ).toBe('Friday 27 November 2026: None completed, 0 of 2 habits')
  })

  it.each([1, 3, 5])(
    'pending aggregate label always reads "0 of %i completed so far"',
    (scheduledCount) => {
      const label = getDayCellLabel({
        dateKey: '2026-11-29',
        inMonth: true,
        isToday: true,
        aggregate: {
          state: DAY_AGGREGATE_STATES.PENDING,
          completedCount: 0,
          scheduledCount,
        },
      })
      expect(label).toBe(
        `Sunday 29 November 2026, Today: Pending, 0 of ${scheduledCount} completed so far`,
      )
    },
  )

  it('builds detail view with progress text and archived flag, and never receives notScheduled entries from getDayAggregate', () => {
    const activeNum = makeHabit({
      id: 'hNum',
      name: 'Run',
      category: 'Fitness',
      startDate: '2026-11-01',
      targetType: 'numeric',
      targetValue: 5,
      targetUnit: 'km',
    })
    const activeMonOnly = makeHabit({
      id: 'hMon',
      name: 'Monday Review',
      startDate: '2026-11-01',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon'],
    })
    const activeArch = makeHabit({
      id: 'hArch',
      name: 'Stretch',
      startDate: '2026-11-01',
    })
    const legacyArchived = {
      ...makeHabit({ id: 'hLegacy', name: 'Legacy', startDate: '2026-11-01' }),
      status: 'archived',
      archivePeriods: [],
    }

    const logsByDate = {}
    // Partial numeric log (value 2.5 < 5 -> completed false)
    addLog(logsByDate, activeNum, '2026-11-05', { value: 2.5 }, '2026-11-05')
    addLog(logsByDate, activeArch, '2026-11-05', { completed: true }, '2026-11-05')
    const openArchived = archiveHabit(activeArch, {
      todayKey: '2026-11-10',
      now: '2026-11-10T10:00:00.000Z',
    }).habit

    // Thursday 2026-11-05 relative to todayKey 2026-11-05
    const aggregate = getDayAggregate({
      habits: [activeNum, activeMonOnly, openArchived, legacyArchived],
      logsByDate,
      dateKey: '2026-11-05',
      todayKey: '2026-11-05',
    })
    const detail = getDayDetail({ aggregate, dateKey: '2026-11-05' })

    expect(detail.items.every((item) => item.state !== DAILY_STATES.NOT_SCHEDULED)).toBe(true)
    expect(detail).toEqual({
      state: DAY_AGGREGATE_STATES.SOME_COMPLETED,
      stateLabel: 'Some completed',
      summaryText: '1 of 2 completed',
      items: [
        {
          habitId: 'hNum',
          habitName: 'Run',
          category: 'Fitness',
          state: DAILY_STATES.PENDING,
          stateLabel: 'Pending',
          progressText: '2.5 of 5 km',
          isArchived: false,
        },
        {
          habitId: 'hArch',
          habitName: 'Stretch',
          category: 'Learning',
          state: DAILY_STATES.COMPLETED,
          stateLabel: 'Completed',
          progressText: 'Completed',
          isArchived: true,
        },
      ],
    })
  })

  it('handles month navigation helpers correctly', () => {
    const limits = { min: '2026-09', max: '2027-11' }
    const start = { visibleMonth: '2026-11', selectedDate: '2026-11-29' }

    const prev = goToPreviousMonth(start, limits)
    expect(prev).toEqual({
      visibleMonth: '2026-10',
      selectedDate: '2026-11-29',
    })

    const atMin = goToPreviousMonth(
      { visibleMonth: '2026-09', selectedDate: '2026-11-29' },
      limits,
    )
    expect(atMin).toEqual({
      visibleMonth: '2026-09',
      selectedDate: '2026-11-29',
    })

    const next = goToNextMonth(start, limits)
    expect(next).toEqual({
      visibleMonth: '2026-12',
      selectedDate: '2026-11-29',
    })

    const atMax = goToNextMonth(
      { visibleMonth: '2027-11', selectedDate: '2026-11-29' },
      limits,
    )
    expect(atMax).toEqual({
      visibleMonth: '2027-11',
      selectedDate: '2026-11-29',
    })

    expect(goToThisMonth('2026-11-29')).toEqual({
      visibleMonth: '2026-11',
      selectedDate: '2026-11-29',
    })
  })

  it('parses ?date= search params against limits cleanly', () => {
    const limits = { min: '2026-11-01', max: '2026-12-29' }

    expect(parseTrackerDateParam('2026-11-01', limits)).toBe('2026-11-01')
    expect(parseTrackerDateParam('2026-11-15', limits)).toBe('2026-11-15')
    expect(parseTrackerDateParam('2026-12-29', limits)).toBe('2026-12-29')

    expect(parseTrackerDateParam('2026-10-31', limits)).toBeNull()
    expect(parseTrackerDateParam('2026-12-30', limits)).toBeNull()
    expect(parseTrackerDateParam('2026-02-29', limits)).toBeNull()
    expect(parseTrackerDateParam('2026/11/15', limits)).toBeNull()
    expect(parseTrackerDateParam('', limits)).toBeNull()
    expect(parseTrackerDateParam(null, limits)).toBeNull()
    expect(parseTrackerDateParam(undefined, limits)).toBeNull()
  })

  it('resolves initial tracker date once after habits become ready and respects user selection', () => {
    const limits = { min: '2026-11-01', max: '2026-12-29' }

    // Reload with valid past date once habits become ready
    expect(
      resolveInitialTrackerDate({
        dateParam: '2026-11-05',
        limits,
        hasUserChosenDate: false,
        areHabitsReady: true,
      }),
    ).toBe('2026-11-05')

    // Malformed param -> null
    expect(
      resolveInitialTrackerDate({
        dateParam: 'not-a-date',
        limits,
        hasUserChosenDate: false,
        areHabitsReady: true,
      }),
    ).toBeNull()

    // Out of range -> null
    expect(
      resolveInitialTrackerDate({
        dateParam: '2026-10-20',
        limits,
        hasUserChosenDate: false,
        areHabitsReady: true,
      }),
    ).toBeNull()

    // User already chose a date before param applied -> null
    expect(
      resolveInitialTrackerDate({
        dateParam: '2026-11-05',
        limits,
        hasUserChosenDate: true,
        areHabitsReady: true,
      }),
    ).toBeNull()

    // Habits not ready yet -> null
    expect(
      resolveInitialTrackerDate({
        dateParam: '2026-11-05',
        limits,
        hasUserChosenDate: false,
        areHabitsReady: false,
      }),
    ).toBeNull()
  })
})
