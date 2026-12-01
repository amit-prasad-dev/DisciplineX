import { describe, expect, it } from 'vitest'
import { createHabit } from '../habits/habitOperations.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import { getWeekDateKeys, getWeeklyOverview } from './weekOverview.js'

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeHabit({ id = 'h1', startDate = '2026-01-01' } = {}) {
  const res = createHabit(
    {
      name: 'Habit',
      description: '',
      category: 'Personal',
      icon: null,
      targetTimeLabel: null,
      startDate,
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      targetUnit: null,
    },
    { id, now: '2026-01-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return res.habit
}

describe('weekOverview', () => {
  it('returns Monday..Sunday keys when todayKey is Monday, mid-week, or Sunday', () => {
    // 2026-11-09 is Mon, 2026-11-11 is Wed, 2026-11-15 is Sun
    const expected = [
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]
    expect(getWeekDateKeys('2026-11-09')).toEqual(expected)
    expect(getWeekDateKeys('2026-11-11')).toEqual(expected)
    expect(getWeekDateKeys('2026-11-15')).toEqual(expected)
  })

  it('crosses month and year boundaries cleanly', () => {
    // Month boundary: Wed 2026-12-02 -> Mon 2026-11-30 .. Sun 2026-12-06
    expect(getWeekDateKeys('2026-12-02')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])

    // Year boundary: Fri 2027-01-01 -> Mon 2026-12-28 .. Sun 2027-01-03
    expect(getWeekDateKeys('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })

  it('builds 7-day overview with day aggregates and does not mutate inputs', () => {
    const habit = makeHabit({ id: 'h1', startDate: '2026-11-01' })
    const todayKey = '2026-11-11' // Wed
    const logRes = saveDailyLog(
      { habit, dateKey: '2026-11-09', input: { completed: true } },
      { todayKey, now: '2026-11-09T12:00:00.000Z' },
    )
    expect(logRes.ok).toBe(true)

    const habits = [habit]
    const logsByDate = { '2026-11-09': { h1: logRes.log } }
    const habitsSnap = cloneDeep(habits)
    const logsSnap = cloneDeep(logsByDate)

    const overview = getWeeklyOverview({ habits, logsByDate, todayKey })
    expect(overview).toHaveLength(7)
    expect(overview.map((item) => [item.dateKey, item.weekdayKey, item.aggregate.state])).toEqual([
      ['2026-11-09', 'mon', 'allCompleted'],
      ['2026-11-10', 'tue', 'noneCompleted'],
      ['2026-11-11', 'wed', 'pending'],
      ['2026-11-12', 'thu', 'upcoming'],
      ['2026-11-13', 'fri', 'upcoming'],
      ['2026-11-14', 'sat', 'upcoming'],
      ['2026-11-15', 'sun', 'upcoming'],
    ])
    expect(habits).toEqual(habitsSnap)
    expect(logsByDate).toEqual(logsSnap)
  })

  it('throws on invalid arguments', () => {
    expect(() => getWeekDateKeys('2026-02-29')).toThrow()
    expect(() => getWeekDateKeys(null)).toThrow()
    expect(() =>
      getWeeklyOverview({ habits: 'bad', logsByDate: {}, todayKey: '2026-11-11' }),
    ).toThrow()
    expect(() =>
      getWeeklyOverview({ habits: [], logsByDate: [], todayKey: '2026-11-11' }),
    ).toThrow()
    expect(() =>
      getWeeklyOverview({ habits: [], logsByDate: {}, todayKey: 'bad' }),
    ).toThrow()
  })
})
