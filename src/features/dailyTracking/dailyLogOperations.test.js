import { describe, expect, it } from 'vitest'
import { DAILY_STATES } from './dailyConstants.js'
import {
  LOG_EDITABILITY_MESSAGES,
  LOG_EDITABILITY_REASONS,
  buildDailyLogId,
  getLogEditability,
  getTrackerEntries,
  normalizeLogValue,
  saveDailyLog,
} from './dailyLogOperations.js'
import { deriveHabitDailyState } from './dailyState.js'

const TODAY = '2026-11-29'
const YESTERDAY = '2026-11-28'
const TOMORROW = '2026-11-30'
const NOW = '2026-11-29T10:00:00.000Z'

function makeHabit(overrides = {}) {
  return {
    id: 'habit1',
    name: 'Read Books',
    description: null,
    category: 'Learning',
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

function makeNumericHabit(overrides = {}) {
  return makeHabit({
    id: 'habitNum1',
    name: 'Deep Work',
    versions: [
      {
        effectiveFrom: '2026-11-01',
        frequencyType: 'daily',
        scheduledWeekdays: [],
        targetType: 'numeric',
        targetValue: 60,
        targetUnit: 'mins',
      },
    ],
    ...overrides,
  })
}

function makeStoredLog(overrides = {}) {
  return {
    habitId: 'habitNum1',
    date: TODAY,
    completed: false,
    value: 30,
    nameSnapshot: 'Deep Work',
    targetTypeSnapshot: 'numeric',
    targetValueSnapshot: 60,
    targetUnitSnapshot: 'mins',
    createdAt: '2026-11-29T06:00:00.000Z',
    updatedAt: '2026-11-29T08:00:00.000Z',
    ...overrides,
  }
}

describe('buildDailyLogId', () => {
  it('builds {date}_{habitId} from valid inputs', () => {
    expect(buildDailyLogId('2026-11-29', 'habit123ABC')).toBe(
      '2026-11-29_habit123ABC',
    )
  })

  it.each([
    ['invalid dateKey', '2026-02-29', 'habit1'],
    ['habitId with underscore', '2026-11-29', 'habit_1'],
    ['habitId with hyphen', '2026-11-29', 'habit-1'],
    ['habitId empty', '2026-11-29', ''],
    ['habitId over 128 chars', '2026-11-29', 'a'.repeat(129)],
    ['non-string habitId', '2026-11-29', null],
  ])('throws on %s', (_label, dateKey, habitId) => {
    expect(() => buildDailyLogId(dateKey, habitId)).toThrow()
  })
})

describe('getLogEditability', () => {
  const baseHabit = makeHabit({
    startDate: '2026-11-10',
    endDate: '2026-11-29',
  })

  const weekdayHabit = makeHabit({
    startDate: '2026-11-01',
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
    ['today editable', makeHabit(), TODAY, TODAY, { editable: true }],
    ['on startDate boundary', baseHabit, '2026-11-10', TODAY, { editable: true }],
    ['on endDate boundary', baseHabit, '2026-11-29', TODAY, { editable: true }],
    [
      'archived habit',
      makeHabit({ status: 'archived' }),
      TODAY,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVED },
    ],
    [
      'before startDate',
      baseHabit,
      '2026-11-09',
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.BEFORE_START },
    ],
    [
      'after endDate boundary',
      makeHabit({ startDate: '2026-11-01', endDate: '2026-11-27' }),
      '2026-11-28',
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.AFTER_END },
    ],
    [
      'future date (tomorrow)',
      makeHabit(),
      TOMORROW,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.FUTURE },
    ],
    [
      'not scheduled weekday (2026-11-29 is Sunday)',
      weekdayHabit,
      TODAY,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.NOT_SCHEDULED },
    ],
    [
      'priority: archived + future -> archived',
      makeHabit({ status: 'archived' }),
      TOMORROW,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVED },
    ],
    [
      'priority: before-start + not-scheduled -> before-start',
      makeHabit({
        startDate: '2026-11-20',
        versions: [
          {
            effectiveFrom: '2026-11-20',
            frequencyType: 'selected_weekdays',
            scheduledWeekdays: ['mon'],
            targetType: 'boolean',
            targetValue: null,
            targetUnit: null,
          },
        ],
      }),
      '2026-11-19',
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.BEFORE_START },
    ],
    [
      'archive period on date',
      makeHabit({ archivePeriods: [{ from: '2026-11-28', to: '2026-11-30' }] }),
      TODAY,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVE_PERIOD },
    ],
    [
      'priority: future + archive-period -> future',
      makeHabit({ archivePeriods: [{ from: '2026-11-28', to: '2026-12-05' }] }),
      TOMORROW,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.FUTURE },
    ],
    [
      'priority: archive-period + not-scheduled -> archive-period',
      makeHabit({
        archivePeriods: [{ from: '2026-11-28', to: '2026-11-30' }],
        versions: weekdayHabit.versions,
      }),
      TODAY,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.ARCHIVE_PERIOD },
    ],
    [
      'priority: after-end + future -> after-end',
      makeHabit({ startDate: '2026-11-01', endDate: '2026-11-28' }),
      TOMORROW,
      TODAY,
      { editable: false, reason: LOG_EDITABILITY_REASONS.AFTER_END },
    ],
  ])('%s', (_label, habit, dateKey, todayKey, expected) => {
    const result = getLogEditability({ habit, dateKey, todayKey })
    expect(result).toEqual(expected)
    if (!result.editable) {
      expect(typeof LOG_EDITABILITY_MESSAGES[result.reason]).toBe('string')
      expect(LOG_EDITABILITY_MESSAGES[result.reason].length).toBeGreaterThan(0)
    }
  })
})

describe('normalizeLogValue', () => {
  it.each([
    ['integer 0', 0, 0],
    ['negative zero normalized to +0', -0, 0],
    ['small scientific number 1e-7', 1e-7, 0],
    ['number 0.1', 0.1, 0.1],
    ['number 0.285', 0.285, 0.29],
    ['max 100000', 100000, 100000],
    ['trimmed string " 5 "', ' 5 ', 5],
    ['trailing decimal string "5."', '5.', 5],
    ['leading decimal string ".5"', '.5', 0.5],
    ['half-up string "1.005"', '1.005', 1.01],
    ['string "0.1"', '0.1', 0.1],
    ['string "0.285"', '0.285', 0.29],
    ['string "99999.999" rounds cleanly to 100000', '99999.999', 100000],
    ['string "100000"', '100000', 100000],
    ['string "0"', '0', 0],
  ])('accepts %s', (_label, input, expectedValue) => {
    const res = normalizeLogValue(input)
    expect(res).toEqual({ ok: true, value: expectedValue })
    if (expectedValue === 0) {
      expect(Object.is(res.value, 0)).toBe(true)
    }
  })

  it.each([
    ['100000.01', 100000.01],
    ['100000.001', 100000.001],
    ['string 100000.01', '100000.01'],
    ['negative number', -1],
    ['string "-0"', '-0'],
    ['string "+5"', '+5'],
    ['scientific string "1e3"', '1e3'],
    ['hex string "0x10"', '0x10'],
    ['binary string "0b1"', '0b1'],
    ['comma string "1,5"', '1,5'],
    ['empty string ""', ''],
    ['whitespace string " "', ' '],
    ['NaN', Number.NaN],
    ['Infinity', Infinity],
    ['non-numeric string', 'twenty'],
    ['null', null],
    ['boolean', true],
  ])('rejects %s', (_label, badInput) => {
    expect(normalizeLogValue(badInput)).toEqual({
      ok: false,
      error: 'Enter a number between 0 and 100,000.',
    })
  })
})

describe('saveDailyLog', () => {
  it('creates a boolean log with value: null, exact keys, and does not mutate inputs', () => {
    const habit = makeHabit()
    const input = { completed: true }
    const habitSnapshot = structuredClone(habit)
    const inputSnapshot = structuredClone(input)

    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog: null, input },
      { todayKey: TODAY, now: NOW },
    )

    expect(result).toEqual({
      ok: true,
      changed: true,
      log: {
        habitId: 'habit1',
        date: TODAY,
        completed: true,
        value: null,
        nameSnapshot: 'Read Books',
        targetTypeSnapshot: 'boolean',
        targetValueSnapshot: null,
        targetUnitSnapshot: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    })
    expect('schemaVersion' in result.log).toBe(false)
    expect('id' in result.log).toBe(false)
    expect(habit).toEqual(habitSnapshot)
    expect(input).toEqual(inputSnapshot)
  })

  it.each([
    ['below target', '45.555', false, 45.56],
    ['at target', '60', true, 60],
    ['above target', 90, true, 90],
  ])('creates a numeric log %s', (_label, rawValue, expectedCompleted, expectedValue) => {
    const habit = makeNumericHabit()
    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog: null, input: { value: rawValue } },
      { todayKey: TODAY, now: NOW },
    )

    expect(result.ok).toBe(true)
    expect(result.changed).toBe(true)
    expect(result.log.completed).toBe(expectedCompleted)
    expect(result.log.value).toBe(expectedValue)
    expect(result.log.targetValueSnapshot).toBe(60)
    expect(result.log.targetUnitSnapshot).toBe('mins')
  })

  it('keeps createdAt and original nameSnapshot on update while refreshing target snapshots and keeping updatedAt monotonic', () => {
    const habit = makeNumericHabit({
      name: 'Renamed Habit',
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 60,
          targetUnit: 'mins',
        },
        {
          effectiveFrom: '2026-11-29',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 30,
          targetUnit: 'minutes',
        },
      ],
    })
    const existingLog = makeStoredLog({
      nameSnapshot: 'Original Habit Name',
      createdAt: '2026-11-29T06:00:00.000Z',
      updatedAt: '2026-11-29T12:00:00.000Z',
    })
    const habitSnapshot = structuredClone(habit)
    const logSnapshot = structuredClone(existingLog)

    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog, input: { value: 30 } },
      { todayKey: TODAY, now: '2026-11-29T10:00:00.000Z' },
    )

    expect(result).toEqual({
      ok: true,
      changed: true,
      log: {
        habitId: 'habitNum1',
        date: TODAY,
        completed: true,
        value: 30,
        nameSnapshot: 'Original Habit Name',
        targetTypeSnapshot: 'numeric',
        targetValueSnapshot: 30,
        targetUnitSnapshot: 'minutes',
        createdAt: '2026-11-29T06:00:00.000Z',
        updatedAt: '2026-11-29T12:00:00.000Z',
      },
    })
    expect(habit).toEqual(habitSnapshot)
    expect(existingLog).toEqual(logSnapshot)
  })

  it('returns changed: false with the exact existing log object when repeated unchanged (numeric)', () => {
    const habit = makeNumericHabit()
    const existingLog = makeStoredLog({
      value: 45,
      completed: false,
      updatedAt: '2026-11-29T08:00:00.000Z',
    })

    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog, input: { value: '45.00' } },
      { todayKey: TODAY, now: '2026-11-29T11:00:00.000Z' },
    )

    expect(result.ok).toBe(true)
    expect(result.changed).toBe(false)
    expect(result.log).toBe(existingLog)
    expect(result.log.updatedAt).toBe('2026-11-29T08:00:00.000Z')
  })

  it('returns changed: true with refreshed snapshots, recomputed completed, and monotonic updatedAt when target changed since log creation', () => {
    const habit = makeNumericHabit({
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 60,
          targetUnit: 'mins',
        },
        {
          effectiveFrom: '2026-11-29',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 25,
          targetUnit: 'mins',
        },
      ],
    })
    const existingLog = makeStoredLog({
      value: 30,
      completed: false,
      targetValueSnapshot: 60,
      updatedAt: '2026-11-29T08:00:00.000Z',
    })

    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog, input: { value: 30 } },
      { todayKey: TODAY, now: '2026-11-29T10:30:00.000Z' },
    )

    expect(result.ok).toBe(true)
    expect(result.changed).toBe(true)
    expect(result.log.completed).toBe(true)
    expect(result.log.targetValueSnapshot).toBe(25)
    expect(result.log.updatedAt).toBe('2026-11-29T10:30:00.000Z')
  })

  it('returns changed: false for an unchanged boolean save', () => {
    const habit = makeHabit()
    const existingLog = makeStoredLog({
      habitId: 'habit1',
      nameSnapshot: 'Read Books',
      completed: true,
      value: null,
      targetTypeSnapshot: 'boolean',
      targetValueSnapshot: null,
      targetUnitSnapshot: null,
      updatedAt: '2026-11-29T07:00:00.000Z',
    })

    const result = saveDailyLog(
      { habit, dateKey: TODAY, existingLog, input: { completed: true } },
      { todayKey: TODAY, now: NOW },
    )

    expect(result.ok).toBe(true)
    expect(result.changed).toBe(false)
    expect(result.log).toBe(existingLog)
  })

  it('handles numeric-to-boolean and boolean-to-numeric habit target transitions cleanly', () => {
    // numeric -> boolean: next save clears value to null
    const switchedToBoolean = makeHabit({
      id: 'habitNum1',
      name: 'Deep Work',
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 60,
          targetUnit: 'mins',
        },
        {
          effectiveFrom: '2026-11-29',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
      ],
    })
    const prevNumericLog = makeStoredLog({ value: 45, completed: false })
    const savedBool = saveDailyLog(
      { habit: switchedToBoolean, dateKey: TODAY, existingLog: prevNumericLog, input: { completed: false } },
      { todayKey: TODAY, now: NOW },
    )
    expect(savedBool.ok).toBe(true)
    expect(savedBool.changed).toBe(true)
    expect(savedBool.log.value).toBeNull()
    expect(savedBool.log.targetTypeSnapshot).toBe('boolean')
    expect(savedBool.log.targetValueSnapshot).toBeNull()

    // boolean -> numeric: existing log remains Completed in state derivation until new numeric value is saved; empty numeric input is rejected
    const switchedToNumeric = makeNumericHabit({
      id: 'habit1',
      name: 'Read Books',
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
        {
          effectiveFrom: '2026-11-29',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 20,
          targetUnit: 'pages',
        },
      ],
    })
    const prevBoolLog = makeStoredLog({
      habitId: 'habit1',
      nameSnapshot: 'Read Books',
      completed: true,
      value: null,
      targetTypeSnapshot: 'boolean',
      targetValueSnapshot: null,
      targetUnitSnapshot: null,
    })

    expect(
      deriveHabitDailyState({
        habit: switchedToNumeric,
        dateKey: TODAY,
        todayKey: TODAY,
        log: prevBoolLog,
      }),
    ).toBe(DAILY_STATES.COMPLETED)

    const emptyAttempt = saveDailyLog(
      { habit: switchedToNumeric, dateKey: TODAY, existingLog: prevBoolLog, input: { value: '' } },
      { todayKey: TODAY, now: NOW },
    )
    expect(emptyAttempt).toEqual({
      ok: false,
      errors: { value: 'Enter a number between 0 and 100,000.' },
    })

    const savedNum = saveDailyLog(
      { habit: switchedToNumeric, dateKey: TODAY, existingLog: prevBoolLog, input: { value: 10 } },
      { todayKey: TODAY, now: NOW },
    )
    expect(savedNum.ok).toBe(true)
    expect(savedNum.log.completed).toBe(false)
    expect(savedNum.log.value).toBe(10)
    expect(savedNum.log.targetTypeSnapshot).toBe('numeric')
  })

  it('returns editability error on non-editable dates or archived habits', () => {
    const archivedResult = saveDailyLog(
      { habit: makeHabit({ status: 'archived' }), dateKey: TODAY, existingLog: null, input: { completed: true } },
      { todayKey: TODAY, now: NOW },
    )
    expect(archivedResult).toEqual({
      ok: false,
      errors: { form: LOG_EDITABILITY_MESSAGES[LOG_EDITABILITY_REASONS.ARCHIVED] },
    })

    const futureResult = saveDailyLog(
      { habit: makeHabit(), dateKey: TOMORROW, existingLog: null, input: { completed: true } },
      { todayKey: TODAY, now: NOW },
    )
    expect(futureResult).toEqual({
      ok: false,
      errors: { form: LOG_EDITABILITY_MESSAGES[LOG_EDITABILITY_REASONS.FUTURE] },
    })
  })

  it.each([
    [
      'value input given for boolean version',
      () =>
        saveDailyLog(
          { habit: makeHabit(), dateKey: TODAY, existingLog: null, input: { value: 5 } },
          { todayKey: TODAY, now: NOW },
        ),
    ],
    [
      'completed input given for numeric version',
      () =>
        saveDailyLog(
          { habit: makeNumericHabit(), dateKey: TODAY, existingLog: null, input: { completed: true } },
          { todayKey: TODAY, now: NOW },
        ),
    ],
    [
      'mismatched existingLog habitId',
      () =>
        saveDailyLog(
          {
            habit: makeNumericHabit(),
            dateKey: TODAY,
            existingLog: makeStoredLog({ habitId: 'otherHabit' }),
            input: { value: 10 },
          },
          { todayKey: TODAY, now: NOW },
        ),
    ],
    [
      'missing now parameter',
      () =>
        saveDailyLog(
          { habit: makeHabit(), dateKey: TODAY, existingLog: null, input: { completed: true } },
          { todayKey: TODAY, now: '' },
        ),
    ],
  ])('throws programmer error when %s', (_label, fn) => {
    expect(fn).toThrow()
  })
})

describe('getTrackerEntries', () => {
  it('omits archived and unscheduled habits, preserves order, matches logs, and picks the effective version per date', () => {
    const habitFirst = makeHabit({
      id: 'habit1',
      name: 'Journal',
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
        {
          effectiveFrom: '2026-11-29',
          frequencyType: 'daily',
          scheduledWeekdays: [],
          targetType: 'numeric',
          targetValue: 2,
          targetUnit: 'pages',
        },
      ],
    })
    const archivedHabit = makeHabit({ id: 'habitArch1', status: 'archived' })
    const unscheduledHabit = makeHabit({
      id: 'habitMon1',
      versions: [
        {
          effectiveFrom: '2026-11-01',
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon'],
          targetType: 'boolean',
          targetValue: null,
          targetUnit: null,
        },
      ],
    })
    const habitLast = makeNumericHabit({ id: 'habit2', name: 'Workout' })

    const pastLog = makeStoredLog({
      habitId: 'habit1',
      date: YESTERDAY,
      completed: true,
      value: null,
      nameSnapshot: 'Journal',
      targetTypeSnapshot: 'boolean',
      targetValueSnapshot: null,
      targetUnitSnapshot: null,
    })

    const pastEntries = getTrackerEntries({
      habits: [habitFirst, archivedHabit, unscheduledHabit, habitLast],
      logsByHabitId: { habit1: pastLog },
      dateKey: YESTERDAY,
      todayKey: TODAY,
    })

    expect(pastEntries.map((entry) => entry.habit.id)).toEqual(['habit1', 'habit2'])
    expect(pastEntries[0].version.targetType).toBe('boolean')
    expect(pastEntries[0].log).toBe(pastLog)
    expect(pastEntries[0].state).toBe(DAILY_STATES.COMPLETED)
    expect(pastEntries[0].editability).toEqual({ editable: true })
    expect(pastEntries[1].log).toBeNull()
    expect(pastEntries[1].state).toBe(DAILY_STATES.MISSED)

    const todayEntries = getTrackerEntries({
      habits: [habitFirst, archivedHabit, habitLast],
      logsByHabitId: {},
      dateKey: TODAY,
      todayKey: TODAY,
    })
    expect(todayEntries[0].version.targetType).toBe('numeric')
    expect(todayEntries[0].state).toBe(DAILY_STATES.PENDING)

    const futureEntries = getTrackerEntries({
      habits: [habitFirst, archivedHabit],
      logsByHabitId: {},
      dateKey: TOMORROW,
      todayKey: TODAY,
    })
    expect(futureEntries).toHaveLength(1)
    expect(futureEntries[0].state).toBe(DAILY_STATES.UPCOMING)
    expect(futureEntries[0].editability).toEqual({
      editable: false,
      reason: LOG_EDITABILITY_REASONS.FUTURE,
    })
  })

  it('excludes active restored habits on dates inside closed archivePeriods', () => {
    const restoredHabit = makeHabit({
      id: 'habitRestored',
      archivePeriods: [{ from: '2026-11-27', to: TODAY }],
    })

    expect(
      getTrackerEntries({
        habits: [restoredHabit],
        logsByHabitId: {},
        dateKey: YESTERDAY,
        todayKey: TODAY,
      }),
    ).toEqual([])

    const restoredToday = getTrackerEntries({
      habits: [restoredHabit],
      logsByHabitId: {},
      dateKey: TODAY,
      todayKey: TODAY,
    })
    expect(restoredToday).toHaveLength(1)
    expect(restoredToday[0].state).toBe(DAILY_STATES.PENDING)
  })

  it('returns [] when habits is empty', () => {
    expect(
      getTrackerEntries({ habits: [], logsByHabitId: {}, dateKey: TODAY, todayKey: TODAY }),
    ).toEqual([])
  })
})
