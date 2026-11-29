import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildSaveAnnouncement,
  formatDailyTrackerHeader,
  formatLogProgress,
  getDateNavLimits,
  getInvalidLogsNotice,
} from './dailyTrackerView.js'

const TODAY = '2026-11-29'
const TODAY_PLUS_30 = '2026-12-29'

function makeHabit({ id = 'habit1', startDate = '2026-11-01', status = 'active' } = {}) {
  return {
    id,
    name: 'Deep Work',
    status,
    startDate,
  }
}

describe('dailyTrackerView boundaries & isolation', () => {
  it('contains no React or Firebase imports', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'src/features/dailyTracking/dailyTrackerView.js'),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:firebase\/|react)/)
  })
})

describe('getDateNavLimits', () => {
  it.each([
    [
      'no habits returns todayKey..todayKey+30',
      [],
      { min: TODAY, max: TODAY_PLUS_30 },
    ],
    [
      'only archived habits returns todayKey..todayKey+30',
      [makeHabit({ id: 'habitA1', startDate: '2026-01-01', status: 'archived' })],
      { min: TODAY, max: TODAY_PLUS_30 },
    ],
    [
      'single started active habit returns its startDate..todayKey+30',
      [makeHabit({ id: 'habit1', startDate: '2026-11-10' })],
      { min: '2026-11-10', max: TODAY_PLUS_30 },
    ],
    [
      'several habits uses earliest active startDate and ignores older archived habit',
      [
        makeHabit({ id: 'habitArch', startDate: '2025-01-01', status: 'archived' }),
        makeHabit({ id: 'habitLater', startDate: '2026-11-20' }),
        makeHabit({ id: 'habitEarlier', startDate: '2026-10-15' }),
      ],
      { min: '2026-10-15', max: TODAY_PLUS_30 },
    ],
    [
      'all active habits starting in the future clamps min to todayKey',
      [
        makeHabit({ id: 'habitFuture1', startDate: '2026-12-05' }),
        makeHabit({ id: 'habitFuture2', startDate: '2026-12-10' }),
      ],
      { min: TODAY, max: TODAY_PLUS_30 },
    ],
  ])('%s', (_label, habits, expected) => {
    expect(getDateNavLimits({ habits, todayKey: TODAY })).toEqual(expected)
  })

  it('throws on invalid todayKey or non-array habits', () => {
    expect(() => getDateNavLimits({ habits: null, todayKey: TODAY })).toThrow()
    expect(() => getDateNavLimits({ habits: [], todayKey: '2026-02-29' })).toThrow()
  })
})

describe('formatDailyTrackerHeader', () => {
  it.each([
    ['today with completed/scheduled', { scheduledCount: 5, completedCount: 2 }, TODAY, '2 of 5 completed'],
    ['past closed date with zero completed', { scheduledCount: 3, completedCount: 0 }, '2026-11-28', '0 of 3 completed'],
    ['today with zero scheduled', { scheduledCount: 0, completedCount: 0 }, TODAY, 'No habits are scheduled for this date.'],
    ['future date singular scheduled', { scheduledCount: 1, completedCount: 0 }, '2026-11-30', '1 habit scheduled'],
    ['future date plural scheduled (never "0 of M")', { scheduledCount: 4, completedCount: 0 }, '2026-11-30', '4 habits scheduled'],
    ['future date with zero scheduled', { scheduledCount: 0, completedCount: 0 }, '2026-11-30', 'No habits are scheduled for this date.'],
  ])('%s', (_label, summary, dateKey, expected) => {
    expect(
      formatDailyTrackerHeader({ summary, dateKey, todayKey: TODAY }),
    ).toBe(expected)
  })
})

describe('formatLogProgress', () => {
  it.each([
    [
      'numeric with unit present',
      {
        version: { targetType: 'numeric', targetValue: 60, targetUnit: 'minutes' },
        log: { value: 45, completed: false },
      },
      '45 of 60 minutes',
    ],
    [
      'numeric with unit absent',
      {
        version: { targetType: 'numeric', targetValue: 10, targetUnit: null },
        log: { value: 10, completed: true },
      },
      '10 of 10',
    ],
    [
      'numeric with decimals',
      {
        version: { targetType: 'numeric', targetValue: 5.5, targetUnit: 'km' },
        log: { value: 3.25, completed: false },
      },
      '3.25 of 5.5 km',
    ],
    [
      'numeric with value above target',
      {
        version: { targetType: 'numeric', targetValue: 30, targetUnit: 'pages' },
        log: { value: 42, completed: true },
      },
      '42 of 30 pages',
    ],
    [
      'boolean-to-numeric transition with existing completed boolean log (no value yet)',
      {
        version: { targetType: 'numeric', targetValue: 30, targetUnit: 'pages' },
        log: { value: null, completed: true },
      },
      'Completed',
    ],
    [
      'numeric with no log',
      {
        version: { targetType: 'numeric', targetValue: 30, targetUnit: 'pages' },
        log: null,
      },
      'Not started',
    ],
    [
      'boolean completed',
      {
        version: { targetType: 'boolean', targetValue: null, targetUnit: null },
        log: { value: null, completed: true },
      },
      'Completed',
    ],
    [
      'boolean not completed / no log',
      {
        version: { targetType: 'boolean', targetValue: null, targetUnit: null },
        log: null,
      },
      'Not started',
    ],
  ])('%s', (_label, entry, expected) => {
    expect(formatLogProgress(entry)).toBe(expected)
  })
})

describe('buildSaveAnnouncement', () => {
  it.each([
    [
      'boolean marked completed',
      {
        habit: { name: 'Morning Run' },
        version: { targetType: 'boolean' },
        log: { completed: true, value: null },
        changed: true,
      },
      'Morning Run marked as completed',
    ],
    [
      'boolean marked not completed',
      {
        habit: { name: 'Morning Run' },
        version: { targetType: 'boolean' },
        log: { completed: false, value: null },
        changed: true,
      },
      'Morning Run marked as not completed',
    ],
    [
      'numeric saved with unit',
      {
        habit: { name: 'Deep Work' },
        version: { targetType: 'numeric', targetValue: 60, targetUnit: 'minutes' },
        log: { completed: false, value: 45 },
        changed: true,
      },
      'Deep Work saved: 45 of 60 minutes',
    ],
    [
      'numeric saved without unit',
      {
        habit: { name: 'Problems' },
        version: { targetType: 'numeric', targetValue: 3, targetUnit: null },
        log: { completed: true, value: 3 },
        changed: true,
      },
      'Problems saved: 3 of 3',
    ],
    [
      'unchanged save (changed: false)',
      {
        habit: { name: 'Deep Work' },
        version: { targetType: 'numeric', targetValue: 60, targetUnit: 'minutes' },
        log: { completed: true, value: 60 },
        changed: false,
      },
      'Deep Work is already saved',
    ],
  ])('%s', (_label, args, expected) => {
    expect(buildSaveAnnouncement(args)).toBe(expected)
  })
})

describe('getInvalidLogsNotice', () => {
  it('returns null for empty input and singular/plural ID-only notices without leaking content', () => {
    expect(getInvalidLogsNotice([])).toBeNull()
    expect(getInvalidLogsNotice(null)).toBeNull()

    expect(
      getInvalidLogsNotice([{ id: '2026-11-29_h1', reason: 'invalid-date' }]),
    ).toEqual({
      summary: "1 saved daily log couldn't be read and is hidden.",
      idsLine: 'Document IDs: 2026-11-29_h1',
    })

    expect(
      getInvalidLogsNotice([
        { id: '2026-11-29_h1', reason: 'invalid-date' },
        { id: '2026-11-29_h2', reason: 'invalid-value' },
      ]),
    ).toEqual({
      summary: "2 saved daily logs couldn't be read and are hidden.",
      idsLine: 'Document IDs: 2026-11-29_h1, 2026-11-29_h2',
    })
  })
})
