import { describe, expect, it } from 'vitest'
import { addDaysToDateKey } from '../../utils/date.js'
import {
  abandonChallenge,
  createChallenge,
  extendChallenge,
} from '../../features/challenges/challengeOperations.js'
import { MAX_EXTENSIONS } from '../../features/challenges/challengeConstants.js'
import { createHabit } from '../../features/habits/habitOperations.js'
import { challengeToDocument, documentToChallenge } from './challengeDocument.js'

const TODAY = '2026-11-01'
const NOW = '2026-11-01T08:00:00.000Z'
const LATER_NOW = '2026-11-05T08:00:00.000Z'

function makeHabit(id = 'habit1') {
  const res = createHabit(
    {
      name: 'Run',
      description: '',
      category: 'Fitness',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-10-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      targetUnit: null,
    },
    { id, now: '2026-10-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return res.habit
}

function makeChallenge(overrides = {}) {
  const habit = makeHabit('habit1')
  const res = createChallenge(
    {
      title: 'Discipline 30',
      description: 'Keep moving',
      startDate: TODAY,
      durationDays: 10,
      successRule: { type: 'minPercent', percent: 80 },
      linkedHabitIds: ['habit1'],
      ...overrides,
    },
    { id: 'chal1', now: NOW, todayKey: TODAY, habits: [habit] },
  )
  expect(res.ok).toBe(true)
  return res.challenge
}

describe('challengeDocument', () => {
  it('round-trips challengeToDocument and documentToChallenge with deep copy and no id field', () => {
    const initial = makeChallenge()
    const ext1 = extendChallenge(
      initial,
      { newEndDate: '2026-11-15' },
      { now: LATER_NOW, todayKey: TODAY },
    ).challenge
    const abandoned = abandonChallenge(ext1, {
      now: '2026-11-06T08:00:00.000Z',
    }).challenge

    const beforeSnap = JSON.parse(JSON.stringify(abandoned))
    const payload = challengeToDocument(abandoned)

    expect(Object.hasOwn(payload, 'id')).toBe(false)
    expect(payload.schemaVersion).toBe(1)

    // Mutate payload copies afterwards to verify isolation
    const res = documentToChallenge('chal1', payload)
    expect(res).toEqual({ ok: true, challenge: abandoned })
    expect(res.challenge.linkedHabitIds).not.toBe(payload.linkedHabitIds)
    expect(res.challenge.extensionHistory).not.toBe(payload.extensionHistory)
    expect(res.challenge.successRule).not.toBe(payload.successRule)
    expect(abandoned).toEqual(beforeSnap)
  })

  it('throws on non-object passed to challengeToDocument', () => {
    expect(() => challengeToDocument(null)).toThrow(TypeError)
    expect(() => challengeToDocument([])).toThrow(TypeError)
  })

  it.each([
    ['invalid id (empty)', '', () => challengeToDocument(makeChallenge()), 'invalid-id'],
    ['invalid id (slash)', 'a/b', () => challengeToDocument(makeChallenge()), 'invalid-id'],
    ['not-an-object (null)', 'chal1', () => null, 'not-an-object'],
    ['not-an-object (array)', 'chal1', () => [], 'not-an-object'],
    [
      'unknown-keys (stored id)',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), id: 'chal1' }),
      'unknown-keys',
    ],
    [
      'missing-keys',
      'chal1',
      () => {
        const doc = challengeToDocument(makeChallenge())
        delete doc.title
        return doc
      },
      'missing-keys',
    ],
    [
      'wrong schemaVersion',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), schemaVersion: 2 }),
      'invalid-schema-version',
    ],
    [
      'empty title',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), title: '' }),
      'invalid-title',
    ],
    [
      'untrimmed title',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        title: ' SECRET_TITLE ',
      }),
      'invalid-title',
    ],
    [
      'title too long',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        title: 'x'.repeat(81),
      }),
      'invalid-title',
    ],
    [
      'empty string description',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), description: '' }),
      'invalid-description',
    ],
    [
      'untrimmed description',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        description: ' SECRET_DESC ',
      }),
      'invalid-description',
    ],
    [
      'description too long',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        description: 'd'.repeat(301),
      }),
      'invalid-description',
    ],
    [
      'invalid startDate',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        startDate: '2026-02-29',
      }),
      'invalid-start-date',
    ],
    [
      'durationDays 0',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), durationDays: 0 }),
      'invalid-duration-days',
    ],
    [
      'durationDays > 730',
      'chal1',
      () => ({ ...challengeToDocument(makeChallenge()), durationDays: 731 }),
      'invalid-duration-days',
    ],
    [
      'durationDays > 365 when extensionHistory empty',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        durationDays: 366,
        endDate: addDaysToDateKey(TODAY, 365),
        extensionHistory: [],
      }),
      'invalid-duration-days',
    ],
    [
      'endDate before startDate',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        endDate: '2026-10-31',
      }),
      'invalid-end-date',
    ],
    [
      'endDate !== startDate + durationDays - 1',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        durationDays: 10,
        endDate: '2026-11-11',
      }),
      'invalid-end-date',
    ],
    [
      'invalid status',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        status: 'completed',
      }),
      'invalid-status',
    ],
    [
      'allDays extra key in successRule',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        successRule: { type: 'allDays', percent: 80 },
      }),
      'invalid-success-rule',
    ],
    [
      'minPercent out of bounds',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        successRule: { type: 'minPercent', percent: 49 },
      }),
      'invalid-success-rule',
    ],
    [
      'empty linkedHabitIds',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        linkedHabitIds: [],
      }),
      'invalid-linked-habit-ids',
    ],
    [
      'duplicate linkedHabitIds',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        linkedHabitIds: ['habit1', 'habit1'],
      }),
      'invalid-linked-habit-ids',
    ],
    [
      'bad habitId pattern in linkedHabitIds',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        linkedHabitIds: ['bad_id'],
      }),
      'invalid-linked-habit-ids',
    ],
    [
      'extensionHistory > 50 entries',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        extensionHistory: Array.from({ length: MAX_EXTENSIONS + 1 }, () => ({
          previousEndDate: '2026-11-10',
          newEndDate: '2026-11-11',
          extendedAt: LATER_NOW,
        })),
      }),
      'invalid-extension-history',
    ],
    [
      'extensionHistory last newEndDate !== endDate',
      'chal1',
      () => {
        const ext = extendChallenge(
          makeChallenge(),
          { newEndDate: '2026-11-15' },
          { now: LATER_NOW, todayKey: TODAY },
        ).challenge
        const doc = challengeToDocument(ext)
        doc.extensionHistory[0].newEndDate = '2026-11-14'
        return doc
      },
      'invalid-extension-history',
    ],
    [
      'extensionHistory broken chain (previousEndDate !== prev newEndDate)',
      'chal1',
      () => {
        const ext1 = extendChallenge(
          makeChallenge(),
          { newEndDate: '2026-11-15' },
          { now: LATER_NOW, todayKey: TODAY },
        ).challenge
        const ext2 = extendChallenge(
          ext1,
          { newEndDate: '2026-11-20' },
          { now: '2026-11-06T08:00:00.000Z', todayKey: TODAY },
        ).challenge
        const doc = challengeToDocument(ext2)
        doc.extensionHistory[1].previousEndDate = '2026-11-16'
        return doc
      },
      'invalid-extension-history',
    ],
    [
      'extensionHistory newEndDate <= previousEndDate',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        extensionHistory: [
          {
            previousEndDate: '2026-11-10',
            newEndDate: '2026-11-10',
            extendedAt: LATER_NOW,
          },
        ],
      }),
      'invalid-extension-history',
    ],
    [
      'invalid createdAt',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        createdAt: '2026-11-01',
      }),
      'invalid-created-at',
    ],
    [
      'updatedAt earlier than createdAt',
      'chal1',
      () => ({
        ...challengeToDocument(makeChallenge()),
        updatedAt: '2026-10-31T08:00:00.000Z',
      }),
      'invalid-updated-at',
    ],
  ])('rejects %s without leaking document content', (_label, id, buildData, expectedReason) => {
    const data = buildData()
    const result = documentToChallenge(id, data)
    expect(result).toEqual({ ok: false, reason: expectedReason })
    expect(JSON.stringify(result)).not.toContain('SECRET_')
  })
})
