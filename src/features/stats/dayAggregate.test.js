import { describe, expect, it } from 'vitest'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import {
  DAY_AGGREGATE_LABELS,
  DAY_AGGREGATE_STATES,
  getDayAggregate,
} from './dayAggregate.js'

const TODAY = '2026-11-10'

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeHabit({
  id = 'habit1',
  name = 'Habit',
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
      category: 'Personal',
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
    { id, now: '2026-11-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return res.habit
}

function addLog(logsByDate, habit, dateKey, input, todayKey = TODAY) {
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

describe('dayAggregate', () => {
  it('defines all expected aggregate states and labels', () => {
    expect(DAY_AGGREGATE_STATES).toEqual({
      ALL_COMPLETED: 'allCompleted',
      SOME_COMPLETED: 'someCompleted',
      NONE_COMPLETED: 'noneCompleted',
      PENDING: 'pending',
      UPCOMING: 'upcoming',
      NONE_SCHEDULED: 'noneScheduled',
    })
    expect(DAY_AGGREGATE_LABELS).toEqual({
      allCompleted: 'All completed',
      someCompleted: 'Some completed',
      noneCompleted: 'None completed',
      pending: 'Pending',
      upcoming: 'Upcoming',
      noneScheduled: 'No habits scheduled',
    })
  })

  it('returns noneScheduled when no habits are eligible on dateKey', () => {
    const monOnly = makeHabit({
      id: 'h1',
      startDate: '2026-11-02',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon'],
    })
    // 2026-11-10 is Tuesday
    expect(
      getDayAggregate({
        habits: [monOnly],
        logsByDate: {},
        dateKey: TODAY,
        todayKey: TODAY,
      }),
    ).toEqual({
      state: 'noneScheduled',
      completedCount: 0,
      scheduledCount: 0,
      entries: [],
    })
  })

  it('returns upcoming for future dates even if habits are eligible', () => {
    const habit = makeHabit({ id: 'h1' })
    const res = getDayAggregate({
      habits: [habit],
      logsByDate: {},
      dateKey: '2026-11-12',
      todayKey: TODAY,
    })

    expect(res).toEqual({
      state: 'upcoming',
      completedCount: 0,
      scheduledCount: 1,
      entries: [{ habit, state: 'upcoming', log: null, isArchived: false }],
    })
  })

  it('returns pending today when 0 completed, including partial numeric log (completed: false)', () => {
    const boolHabit = makeHabit({ id: 'hBool' })
    const numHabit = makeHabit({
      id: 'hNum',
      targetType: 'numeric',
      targetValue: 10,
      targetUnit: 'pages',
    })
    const logsByDate = {}
    const partialLog = addLog(logsByDate, numHabit, TODAY, { value: 4 })
    expect(partialLog.completed).toBe(false)

    const res = getDayAggregate({
      habits: [boolHabit, numHabit],
      logsByDate,
      dateKey: TODAY,
      todayKey: TODAY,
    })

    expect(res.state).toBe('pending')
    expect(res.completedCount).toBe(0)
    expect(res.scheduledCount).toBe(2)
    expect(res.entries.map((e) => e.state)).toEqual(['pending', 'pending'])
  })

  it('returns someCompleted and allCompleted cleanly', () => {
    const h1 = makeHabit({ id: 'h1' })
    const h2 = makeHabit({ id: 'h2' })
    const logsByDate = {}
    const log1 = addLog(logsByDate, h1, TODAY, { completed: true })

    const partial = getDayAggregate({
      habits: [h1, h2],
      logsByDate,
      dateKey: TODAY,
      todayKey: TODAY,
    })
    expect(partial.state).toBe('someCompleted')
    expect(partial.completedCount).toBe(1)
    expect(partial.scheduledCount).toBe(2)
    expect(partial.entries).toEqual([
      { habit: h1, state: 'completed', log: log1, isArchived: false },
      { habit: h2, state: 'pending', log: null, isArchived: false },
    ])

    addLog(logsByDate, h2, TODAY, { completed: true })
    const all = getDayAggregate({
      habits: [h1, h2],
      logsByDate,
      dateKey: TODAY,
      todayKey: TODAY,
    })
    expect(all.state).toBe('allCompleted')
    expect(all.completedCount).toBe(2)
    expect(all.scheduledCount).toBe(2)
  })

  it('returns noneCompleted on a closed day with zero completed (including partial numeric log)', () => {
    const numHabit = makeHabit({
      id: 'hNum',
      targetType: 'numeric',
      targetValue: 10,
      targetUnit: 'km',
    })
    const logsByDate = {}
    addLog(logsByDate, numHabit, '2026-11-08', { value: 9.9 })

    const res = getDayAggregate({
      habits: [numHabit],
      logsByDate,
      dateKey: '2026-11-08',
      todayKey: TODAY,
    })
    expect(res.state).toBe('noneCompleted')
    expect(res.completedCount).toBe(0)
    expect(res.scheduledCount).toBe(1)
    expect(res.entries[0].state).toBe('missed')
  })

  it('includes archived habit with open period on eligible earlier date with isArchived true, excludes legacy archived, and keeps habits order', () => {
    const first = makeHabit({ id: 'hFirst', name: 'First' })
    const archivedBefore = makeHabit({ id: 'hArchived', name: 'Archived Open' })
    const logsByDate = {}
    const archivedLog = addLog(
      logsByDate,
      archivedBefore,
      '2026-11-05',
      { completed: true },
      '2026-11-05',
    )
    const archivedOpen = archiveHabit(archivedBefore, {
      todayKey: '2026-11-07',
      now: '2026-11-07T12:00:00.000Z',
    }).habit

    const legacyArchived = {
      ...makeHabit({ id: 'hLegacy', name: 'Legacy' }),
      status: 'archived',
      archivePeriods: [],
    }
    const last = makeHabit({ id: 'hLast', name: 'Last' })

    const habits = [first, archivedOpen, legacyArchived, last]
    const habitsSnap = cloneDeep(habits)
    const logsSnap = cloneDeep(logsByDate)

    // On 2026-11-05 (before archive from 2026-11-07): archivedOpen is eligible
    const onEligible = getDayAggregate({
      habits,
      logsByDate,
      dateKey: '2026-11-05',
      todayKey: TODAY,
    })
    expect(onEligible.state).toBe('someCompleted')
    expect(onEligible.completedCount).toBe(1)
    expect(onEligible.scheduledCount).toBe(3)
    expect(onEligible.entries).toEqual([
      { habit: first, state: 'missed', log: null, isArchived: false },
      {
        habit: archivedOpen,
        state: 'completed',
        log: archivedLog,
        isArchived: true,
      },
      { habit: last, state: 'missed', log: null, isArchived: false },
    ])

    // On 2026-11-07 (on archive from): archivedOpen is excluded
    const onArchiveDay = getDayAggregate({
      habits,
      logsByDate,
      dateKey: '2026-11-07',
      todayKey: TODAY,
    })
    expect(onArchiveDay.entries.map((e) => e.habit.id)).toEqual([
      'hFirst',
      'hLast',
    ])

    expect(habits).toEqual(habitsSnap)
    expect(logsByDate).toEqual(logsSnap)
  })

  it('throws on invalid arguments', () => {
    expect(() => getDayAggregate()).toThrow()
    expect(() =>
      getDayAggregate({
        habits: null,
        logsByDate: {},
        dateKey: TODAY,
        todayKey: TODAY,
      }),
    ).toThrow()
    expect(() =>
      getDayAggregate({
        habits: [],
        logsByDate: [],
        dateKey: TODAY,
        todayKey: TODAY,
      }),
    ).toThrow()
    expect(() =>
      getDayAggregate({
        habits: [],
        logsByDate: { [TODAY]: 'invalid' },
        dateKey: TODAY,
        todayKey: TODAY,
      }),
    ).toThrow()
    expect(() =>
      getDayAggregate({
        habits: [],
        logsByDate: {},
        dateKey: '2026-02-29',
        todayKey: TODAY,
      }),
    ).toThrow()
  })
})
