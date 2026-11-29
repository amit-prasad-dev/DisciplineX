import { describe, expect, it } from 'vitest'
import {
  MAX_NUMERIC_VALUE,
} from '../../features/dailyTracking/dailyConstants.js'
import {
  buildDailyLogId,
  saveDailyLog,
} from '../../features/dailyTracking/dailyLogOperations.js'
import { HABIT_FIELD_LIMITS } from '../../features/habits/habitConstants.js'
import { createHabit } from '../../features/habits/habitOperations.js'
import { dailyLogToDocument, documentToDailyLog } from './dailyLogDocument.js'

const DATE = '2026-11-29'
const NOW = '2026-11-29T08:00:00.000Z'

function makeBooleanLog() {
  const habitRes = createHabit(
    {
      name: 'Morning Run',
      description: '',
      category: 'Fitness',
      icon: null,
      targetTimeLabel: '6:00 AM',
      startDate: '2026-11-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
    },
    { id: 'habitBool1', now: '2026-11-01T00:00:00.000Z' },
  )
  expect(habitRes.ok).toBe(true)

  const logRes = saveDailyLog(
    { habit: habitRes.habit, dateKey: DATE, input: { completed: true } },
    { todayKey: DATE, now: NOW },
  )
  expect(logRes.ok).toBe(true)
  return logRes.log
}

function makeNumericLog({ value = 45 } = {}) {
  const habitRes = createHabit(
    {
      name: 'Deep Work',
      description: '',
      category: 'Learning',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-11-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'numeric',
      targetValue: 60,
      targetUnit: 'mins',
    },
    { id: 'habitNum1', now: '2026-11-01T00:00:00.000Z' },
  )
  expect(habitRes.ok).toBe(true)

  const logRes = saveDailyLog(
    { habit: habitRes.habit, dateKey: DATE, input: { value } },
    { todayKey: DATE, now: NOW },
  )
  expect(logRes.ok).toBe(true)
  return logRes.log
}

function makeValidDoc(overrides = {}, type = 'boolean') {
  const baseLog = type === 'numeric' ? makeNumericLog() : makeBooleanLog()
  return {
    ...dailyLogToDocument(baseLog),
    ...overrides,
  }
}

describe('dailyLogToDocument', () => {
  it('maps a boolean log and numeric log to exact Firestore keys without id, undefined, or input mutation', () => {
    const boolLog = makeBooleanLog()
    const boolSnapshot = structuredClone(boolLog)
    const boolDoc = dailyLogToDocument(boolLog)

    expect('id' in boolDoc).toBe(false)
    expect(boolDoc).toEqual({
      schemaVersion: 1,
      habitId: 'habitBool1',
      date: DATE,
      completed: true,
      value: null,
      nameSnapshot: 'Morning Run',
      targetTypeSnapshot: 'boolean',
      targetValueSnapshot: null,
      targetUnitSnapshot: null,
      createdAt: NOW,
      updatedAt: NOW,
    })
    expect(boolLog).toEqual(boolSnapshot)

    const numLog = makeNumericLog({ value: 60 })
    const numDoc = dailyLogToDocument(numLog)
    expect('id' in numDoc).toBe(false)
    expect(numDoc.schemaVersion).toBe(1)
    expect(numDoc.value).toBe(60)
    for (const val of Object.values(numDoc)) {
      expect(val).not.toBeUndefined()
    }
  })

  it('throws TypeError on non-object input', () => {
    expect(() => dailyLogToDocument(null)).toThrow(TypeError)
  })
})

describe('documentToDailyLog', () => {
  it('round-trips boolean and numeric logs created via saveDailyLog', () => {
    const boolLog = makeBooleanLog()
    const boolId = buildDailyLogId(boolLog.date, boolLog.habitId)
    expect(documentToDailyLog(boolId, dailyLogToDocument(boolLog))).toEqual({
      ok: true,
      log: boolLog,
    })

    const numLog = makeNumericLog({ value: 60.25 })
    const numId = buildDailyLogId(numLog.date, numLog.habitId)
    expect(documentToDailyLog(numId, dailyLogToDocument(numLog))).toEqual({
      ok: true,
      log: numLog,
    })
  })

  it('accepts numeric log at MAX_NUMERIC_VALUE (100000) and zero', () => {
    const maxDoc = makeValidDoc(
      {
        value: MAX_NUMERIC_VALUE,
        targetValueSnapshot: MAX_NUMERIC_VALUE,
        completed: true,
      },
      'numeric',
    )
    expect(documentToDailyLog(`${DATE}_habitNum1`, maxDoc).ok).toBe(true)

    const zeroDoc = makeValidDoc(
      {
        value: 0,
        targetValueSnapshot: 10,
        completed: false,
      },
      'numeric',
    )
    expect(documentToDailyLog(`${DATE}_habitNum1`, zeroDoc).ok).toBe(true)
  })

  const boolId = `${DATE}_habitBool1`
  const numId = `${DATE}_habitNum1`

  const rejectionCases = [
    { label: 'null data', id: boolId, data: null, reason: 'not-an-object' },
    { label: 'array data', id: boolId, data: [], reason: 'not-an-object' },
    {
      label: 'extra key (including id)',
      id: boolId,
      data: makeValidDoc({ id: boolId }),
      reason: 'unknown-keys',
    },
    {
      label: 'missing key',
      id: boolId,
      data: (() => {
        const d = makeValidDoc()
        delete d.updatedAt
        return d
      })(),
      reason: 'missing-keys',
    },
    {
      label: 'wrong schemaVersion',
      id: boolId,
      data: makeValidDoc({ schemaVersion: 2 }),
      reason: 'invalid-schema-version',
    },
    {
      label: 'habitId with underscore',
      id: `${DATE}_habit_1`,
      data: makeValidDoc({ habitId: 'habit_1' }),
      reason: 'invalid-habit-id',
    },
    {
      label: 'habitId over 128 chars',
      id: `${DATE}_${'a'.repeat(129)}`,
      data: makeValidDoc({ habitId: 'a'.repeat(129) }),
      reason: 'invalid-habit-id',
    },
    {
      label: 'invalid date key',
      id: `2026-02-29_habitBool1`,
      data: makeValidDoc({ date: '2026-02-29' }),
      reason: 'invalid-date',
    },
    {
      label: 'document id mismatch',
      id: `${DATE}_otherHabit`,
      data: makeValidDoc(),
      reason: 'id-mismatch',
    },
    {
      label: 'non-boolean completed',
      id: boolId,
      data: makeValidDoc({ completed: 'true' }),
      reason: 'invalid-completed',
    },
    {
      label: 'empty nameSnapshot',
      id: boolId,
      data: makeValidDoc({ nameSnapshot: '' }),
      reason: 'invalid-name-snapshot',
    },
    {
      label: 'untrimmed nameSnapshot',
      id: boolId,
      data: makeValidDoc({ nameSnapshot: '  Run  ' }),
      reason: 'invalid-name-snapshot',
    },
    {
      label: 'nameSnapshot over limit',
      id: boolId,
      data: makeValidDoc({
        nameSnapshot: 'n'.repeat(HABIT_FIELD_LIMITS.nameMaxLength + 1),
      }),
      reason: 'invalid-name-snapshot',
    },
    {
      label: 'invalid targetTypeSnapshot',
      id: boolId,
      data: makeValidDoc({ targetTypeSnapshot: 'time' }),
      reason: 'invalid-target-type-snapshot',
    },
    {
      label: 'boolean log with non-null value',
      id: boolId,
      data: makeValidDoc({ value: 1 }),
      reason: 'invalid-value',
    },
    {
      label: 'boolean log with non-null targetValueSnapshot',
      id: boolId,
      data: makeValidDoc({ targetValueSnapshot: 1 }),
      reason: 'invalid-target-value-snapshot',
    },
    {
      label: 'boolean log with non-null targetUnitSnapshot',
      id: boolId,
      data: makeValidDoc({ targetUnitSnapshot: 'mins' }),
      reason: 'invalid-target-unit-snapshot',
    },
    {
      label: 'numeric log with string value ("5")',
      id: numId,
      data: makeValidDoc({ value: '5' }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with null value',
      id: numId,
      data: makeValidDoc({ value: null }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with > 2 decimals (1.234)',
      id: numId,
      data: makeValidDoc({ value: 1.234 }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with negative value',
      id: numId,
      data: makeValidDoc({ value: -1 }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with negative zero (-0)',
      id: numId,
      data: makeValidDoc({ value: -0 }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with value above 100000',
      id: numId,
      data: makeValidDoc({ value: 100000.01 }, 'numeric'),
      reason: 'invalid-value',
    },
    {
      label: 'numeric log with string targetValueSnapshot ("60")',
      id: numId,
      data: makeValidDoc({ targetValueSnapshot: '60' }, 'numeric'),
      reason: 'invalid-target-value-snapshot',
    },
    {
      label: 'numeric log with zero targetValueSnapshot',
      id: numId,
      data: makeValidDoc({ targetValueSnapshot: 0 }, 'numeric'),
      reason: 'invalid-target-value-snapshot',
    },
    {
      label: 'numeric log with targetValueSnapshot above 100000',
      id: numId,
      data: makeValidDoc({ targetValueSnapshot: 100000.01 }, 'numeric'),
      reason: 'invalid-target-value-snapshot',
    },
    {
      label: 'numeric log with empty-string targetUnitSnapshot',
      id: numId,
      data: makeValidDoc({ targetUnitSnapshot: '' }, 'numeric'),
      reason: 'invalid-target-unit-snapshot',
    },
    {
      label: 'numeric log with untrimmed targetUnitSnapshot',
      id: numId,
      data: makeValidDoc({ targetUnitSnapshot: ' mins ' }, 'numeric'),
      reason: 'invalid-target-unit-snapshot',
    },
    {
      label: 'numeric log with targetUnitSnapshot over limit',
      id: numId,
      data: makeValidDoc(
        {
          targetUnitSnapshot: 'u'.repeat(
            HABIT_FIELD_LIMITS.targetUnitMaxLength + 1,
          ),
        },
        'numeric',
      ),
      reason: 'invalid-target-unit-snapshot',
    },
    {
      label: 'numeric log completed true while value < targetValueSnapshot',
      id: numId,
      data: makeValidDoc(
        { value: 30, targetValueSnapshot: 60, completed: true },
        'numeric',
      ),
      reason: 'inconsistent-completed',
    },
    {
      label: 'numeric log completed false while value >= targetValueSnapshot',
      id: numId,
      data: makeValidDoc(
        { value: 60, targetValueSnapshot: 60, completed: false },
        'numeric',
      ),
      reason: 'inconsistent-completed',
    },
    {
      label: 'invalid createdAt format',
      id: boolId,
      data: makeValidDoc({ createdAt: '2026-11-29T08:00:00Z' }),
      reason: 'invalid-created-at',
    },
    {
      label: 'updatedAt before createdAt',
      id: boolId,
      data: makeValidDoc({
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T08:00:00.000Z',
      }),
      reason: 'invalid-updated-at',
    },
  ]

  it.each(rejectionCases)(
    'rejects $label ($reason) without leaking content',
    ({ id, data, reason }) => {
      const sentinel = 'SECRET_LEAK_GUARD'
      const guardedData =
        data && typeof data === 'object' && !Array.isArray(data) && reason !== 'unknown-keys'
          ? { ...data, nameSnapshot: data.nameSnapshot === '' || data.nameSnapshot?.trim() !== data.nameSnapshot || (data.nameSnapshot?.length ?? 0) > HABIT_FIELD_LIMITS.nameMaxLength ? data.nameSnapshot : sentinel }
          : data
      const res = documentToDailyLog(id, guardedData)

      expect(res).toEqual({ ok: false, reason })
      expect(JSON.stringify(res)).not.toContain(sentinel)
    },
  )
})
