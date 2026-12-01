import { describe, expect, it } from 'vitest'
import { DAILY_STATES } from './dailyConstants.js'
import { deriveHabitDailyState, getDailySummary } from './dailyState.js'

const TODAY = '2026-11-29'
const YESTERDAY = '2026-11-28'
const TOMORROW = '2026-11-30'

function makeDailyHabit(overrides = {}) {
  return {
    id: 'habit1',
    name: 'Morning Run',
    description: null,
    category: 'Fitness',
    icon: null,
    targetTimeLabel: null,
    startDate: '2026-11-01',
    endDate: null,
    status: 'active',
    versions: [
      {
        effectiveFrom: '2026-11-01',
        frequencyType: 'daily',
        scheduledWeekdays: [],
        targetType: 'boolean',
        targetValue: null,
        targetUnit: null,
      },
    ],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeLog(overrides = {}) {
  return {
    habitId: 'habit1',
    date: TODAY,
    completed: true,
    value: null,
    nameSnapshot: 'Morning Run',
    targetTypeSnapshot: 'boolean',
    targetValueSnapshot: null,
    targetUnitSnapshot: null,
    createdAt: '2026-11-29T08:00:00.000Z',
    updatedAt: '2026-11-29T08:00:00.000Z',
    ...overrides,
  }
}

describe('deriveHabitDailyState', () => {
  const dailyHabit = makeDailyHabit()
  const weekdayHabit = makeDailyHabit({
    versions: [
      {
        effectiveFrom: '2026-11-01',
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon', 'wed', 'fri'],
        targetType: 'boolean',
        targetValue: null,
        targetUnit: null,
      },
    ],
  })

  it.each([
    [
      'completed on today with completed log',
      { habit: dailyHabit, dateKey: TODAY, todayKey: TODAY, log: makeLog({ date: TODAY, completed: true }) },
      DAILY_STATES.COMPLETED,
    ],
    [
      'completed on closed past day with completed log',
      { habit: dailyHabit, dateKey: YESTERDAY, todayKey: TODAY, log: makeLog({ date: YESTERDAY, completed: true }) },
      DAILY_STATES.COMPLETED,
    ],
    [
      'missed on closed past day with no log',
      { habit: dailyHabit, dateKey: YESTERDAY, todayKey: TODAY, log: null },
      DAILY_STATES.MISSED,
    ],
    [
      'missed on closed past day with completed: false',
      { habit: dailyHabit, dateKey: YESTERDAY, todayKey: TODAY, log: makeLog({ date: YESTERDAY, completed: false }) },
      DAILY_STATES.MISSED,
    ],
    [
      'pending on today with no log',
      { habit: dailyHabit, dateKey: TODAY, todayKey: TODAY, log: null },
      DAILY_STATES.PENDING,
    ],
    [
      'pending on today with completed: false',
      { habit: dailyHabit, dateKey: TODAY, todayKey: TODAY, log: makeLog({ date: TODAY, completed: false }) },
      DAILY_STATES.PENDING,
    ],
    [
      'upcoming on future scheduled date with no log (never missed)',
      { habit: dailyHabit, dateKey: TOMORROW, todayKey: TODAY, log: null },
      DAILY_STATES.UPCOMING,
    ],
    [
      'upcoming on future scheduled date even when log exists',
      { habit: dailyHabit, dateKey: TOMORROW, todayKey: TODAY, log: makeLog({ date: TOMORROW, completed: true }) },
      DAILY_STATES.UPCOMING,
    ],
    [
      'notScheduled on unscheduled weekday with no log',
      { habit: weekdayHabit, dateKey: '2026-11-28', todayKey: TODAY, log: null },
      DAILY_STATES.NOT_SCHEDULED,
    ],
    [
      'notScheduled wins over an existing completed log',
      { habit: weekdayHabit, dateKey: '2026-11-28', todayKey: TODAY, log: makeLog({ date: '2026-11-28', completed: true }) },
      DAILY_STATES.NOT_SCHEDULED,
    ],
    [
      'notScheduled before startDate',
      { habit: dailyHabit, dateKey: '2026-10-31', todayKey: TODAY, log: null },
      DAILY_STATES.NOT_SCHEDULED,
    ],
    [
      'ignores archived flag when deriving schedule state',
      { habit: makeDailyHabit({ status: 'archived' }), dateKey: TODAY, todayKey: TODAY, log: null },
      DAILY_STATES.PENDING,
    ],
    [
      'notScheduled inside closed archivePeriod even when a completed log exists',
      {
        habit: makeDailyHabit({
          archivePeriods: [{ from: '2026-11-27', to: '2026-11-29' }],
        }),
        dateKey: YESTERDAY,
        todayKey: TODAY,
        log: makeLog({ date: YESTERDAY, completed: true }),
      },
      DAILY_STATES.NOT_SCHEDULED,
    ],
    [
      'eligible on the restore date (to boundary of [from, to))',
      {
        habit: makeDailyHabit({
          archivePeriods: [{ from: '2026-11-27', to: TODAY }],
        }),
        dateKey: TODAY,
        todayKey: TODAY,
        log: null,
      },
      DAILY_STATES.PENDING,
    ],
  ])('%s', (_label, args, expectedState) => {
    expect(deriveHabitDailyState(args)).toBe(expectedState)
  })

  it('handles midnight boundary when todayKey advances by one day', () => {
    // 2026-11-29 is Sunday. Before midnight todayKey === 2026-11-29; after midnight todayKey === 2026-11-30.
    expect(
      deriveHabitDailyState({
        habit: dailyHabit,
        dateKey: '2026-11-29',
        todayKey: '2026-11-29',
        log: null,
      }),
    ).toBe(DAILY_STATES.PENDING)

    expect(
      deriveHabitDailyState({
        habit: dailyHabit,
        dateKey: '2026-11-29',
        todayKey: '2026-11-30',
        log: null,
      }),
    ).toBe(DAILY_STATES.MISSED)
  })

  it('evaluates old and new weekdays on either side of a schedule version effectiveFrom', () => {
    // v1 (from Nov 01): Mon/Wed/Fri; v2 (from Nov 25 Wed): Tue/Thu
    // Nov 24 is Tue, Nov 25 is Wed, Nov 26 is Thu.
    const versionedHabit = makeDailyHabit({
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon', 'wed', 'fri'],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
        {
          effectiveFrom: '2026-11-25',
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['tue', 'thu'],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
      ],
    })

    // Nov 23 (Mon) uses v1 -> scheduled
    expect(
      deriveHabitDailyState({ habit: versionedHabit, dateKey: '2026-11-23', todayKey: TODAY }),
    ).toBe(DAILY_STATES.MISSED)
    // Nov 24 (Tue) uses v1 -> not scheduled under Mon/Wed/Fri
    expect(
      deriveHabitDailyState({ habit: versionedHabit, dateKey: '2026-11-24', todayKey: TODAY }),
    ).toBe(DAILY_STATES.NOT_SCHEDULED)
    // Nov 25 (Wed) uses v2 -> not scheduled under Tue/Thu
    expect(
      deriveHabitDailyState({ habit: versionedHabit, dateKey: '2026-11-25', todayKey: TODAY }),
    ).toBe(DAILY_STATES.NOT_SCHEDULED)
    // Nov 26 (Thu) uses v2 -> scheduled
    expect(
      deriveHabitDailyState({ habit: versionedHabit, dateKey: '2026-11-26', todayKey: TODAY }),
    ).toBe(DAILY_STATES.MISSED)
  })

  it.each([
    [
      'mismatched log habitId',
      { habit: dailyHabit, dateKey: TODAY, todayKey: TODAY, log: makeLog({ habitId: 'habit2', date: TODAY }) },
    ],
    [
      'mismatched log date',
      { habit: dailyHabit, dateKey: TODAY, todayKey: TODAY, log: makeLog({ date: YESTERDAY }) },
    ],
    [
      'invalid dateKey',
      { habit: dailyHabit, dateKey: '2026-02-29', todayKey: TODAY, log: null },
    ],
    [
      'invalid todayKey',
      { habit: dailyHabit, dateKey: TODAY, todayKey: 'bad-date', log: null },
    ],
    [
      'missing habit',
      { habit: null, dateKey: TODAY, todayKey: TODAY, log: null },
    ],
  ])('throws on %s', (_label, args) => {
    expect(() => deriveHabitDailyState(args)).toThrow()
  })
})

describe('getDailySummary', () => {
  it('counts completed/missed/pending/upcoming as scheduled and only completed as completed without mutating entries', () => {
    const entries = [
      { state: DAILY_STATES.COMPLETED },
      { state: DAILY_STATES.MISSED },
      { state: DAILY_STATES.PENDING },
      { state: DAILY_STATES.UPCOMING },
      { state: DAILY_STATES.NOT_SCHEDULED },
      { state: DAILY_STATES.COMPLETED },
    ]
    const before = structuredClone(entries)

    expect(getDailySummary(entries)).toEqual({
      scheduledCount: 5,
      completedCount: 2,
    })
    expect(entries).toEqual(before)
  })

  it('returns zero counts for empty array', () => {
    expect(getDailySummary([])).toEqual({
      scheduledCount: 0,
      completedCount: 0,
    })
  })

  it.each([
    ['non-array null', null],
    ['non-array object', {}],
    ['entry missing state', [{}]],
    ['entry with unknown state', [{ state: 'skipped' }]],
    ['null entry element', [null]],
  ])('throws on %s', (_label, badEntries) => {
    expect(() => getDailySummary(badEntries)).toThrow()
  })
})
