import { describe, expect, it } from 'vitest'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import {
  WEEKDAY_HEADERS,
  addMonthsToMonthKey,
  formatMonthLabel,
  getCalendarMonthLimits,
  getMonthGrid,
  getMonthKeyFromDateKey,
} from './calendarModel.js'

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeHabit({ id = 'habit1', startDate = '2026-11-01' } = {}) {
  const res = createHabit(
    {
      name: 'Habit',
      description: '',
      category: 'Health',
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

describe('calendarModel', () => {
  it('exposes Monday-to-Sunday WEEKDAY_HEADERS with short and full labels', () => {
    expect(WEEKDAY_HEADERS).toEqual([
      { key: 'mon', shortLabel: 'Mon', fullLabel: 'Monday' },
      { key: 'tue', shortLabel: 'Tue', fullLabel: 'Tuesday' },
      { key: 'wed', shortLabel: 'Wed', fullLabel: 'Wednesday' },
      { key: 'thu', shortLabel: 'Thu', fullLabel: 'Thursday' },
      { key: 'fri', shortLabel: 'Fri', fullLabel: 'Friday' },
      { key: 'sat', shortLabel: 'Sat', fullLabel: 'Saturday' },
      { key: 'sun', shortLabel: 'Sun', fullLabel: 'Sunday' },
    ])
  })

  it('extracts month key from dateKey and formats month labels without Intl', () => {
    expect(getMonthKeyFromDateKey('2026-11-29')).toBe('2026-11')
    expect(formatMonthLabel('2026-11')).toBe('November 2026')
    expect(formatMonthLabel('2027-01')).toBe('January 2027')
    expect(formatMonthLabel('2025-12')).toBe('December 2025')
  })

  it('adds months across year boundaries cleanly', () => {
    expect(addMonthsToMonthKey('2026-12', 1)).toBe('2027-01')
    expect(addMonthsToMonthKey('2027-01', -1)).toBe('2026-12')
    expect(addMonthsToMonthKey('2026-11', 0)).toBe('2026-11')
    expect(addMonthsToMonthKey('2026-11', 12)).toBe('2027-11')
    expect(addMonthsToMonthKey('2026-03', -15)).toBe('2024-12')
  })

  it('builds November 2026 grid starting Mon 26 Oct with 6 rows', () => {
    const weeks = getMonthGrid('2026-11')
    expect(weeks).toHaveLength(6)
    expect(weeks.every((row) => row.length === 7)).toBe(true)
    expect(weeks[0][0]).toEqual({ dateKey: '2026-10-26', inMonth: false })
    expect(weeks[0][5]).toEqual({ dateKey: '2026-10-31', inMonth: false })
    expect(weeks[0][6]).toEqual({ dateKey: '2026-11-01', inMonth: true })
    expect(weeks[5][0]).toEqual({ dateKey: '2026-11-30', inMonth: true })
    expect(weeks[5][6]).toEqual({ dateKey: '2026-12-06', inMonth: false })
  })

  it('builds February 2028 leap year grid including Feb 29', () => {
    const weeks = getMonthGrid('2028-02')
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toEqual({ dateKey: '2028-01-31', inMonth: false })
    expect(weeks[0][1]).toEqual({ dateKey: '2028-02-01', inMonth: true })
    expect(weeks[4][1]).toEqual({ dateKey: '2028-02-29', inMonth: true })
    expect(weeks[4][6]).toEqual({ dateKey: '2028-03-05', inMonth: false })
  })

  it('builds a grid with zero leading days when the 1st falls on a Monday (June 2026)', () => {
    const weeks = getMonthGrid('2026-06')
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toEqual({ dateKey: '2026-06-01', inMonth: true })
    expect(weeks[4][1]).toEqual({ dateKey: '2026-06-30', inMonth: true })
    expect(weeks[4][2]).toEqual({ dateKey: '2026-07-01', inMonth: false })
  })

  it('builds a 4-row grid for February 2027 (non-leap starting on Monday)', () => {
    const weeks = getMonthGrid('2027-02')
    expect(weeks).toHaveLength(4)
    expect(weeks[0][0]).toEqual({ dateKey: '2027-02-01', inMonth: true })
    expect(weeks[3][6]).toEqual({ dateKey: '2027-02-28', inMonth: true })
    expect(weeks.flat().every((cell) => cell.inMonth)).toBe(true)
  })

  it('crosses December -> January and January -> December boundaries in month grids', () => {
    const dec2026 = getMonthGrid('2026-12')
    expect(dec2026[0][0]).toEqual({ dateKey: '2026-11-30', inMonth: false })
    expect(dec2026[dec2026.length - 1][3]).toEqual({
      dateKey: '2026-12-31',
      inMonth: true,
    })
    expect(dec2026[dec2026.length - 1][4]).toEqual({
      dateKey: '2027-01-01',
      inMonth: false,
    })

    const jan2027 = getMonthGrid('2027-01')
    expect(jan2027[0][0]).toEqual({ dateKey: '2026-12-28', inMonth: false })
    expect(jan2027[0][3]).toEqual({ dateKey: '2026-12-31', inMonth: false })
    expect(jan2027[0][4]).toEqual({ dateKey: '2027-01-01', inMonth: true })
  })

  it('computes calendar month limits across empty, single, multiple, archived, and future startDate cases without mutation', () => {
    const todayKey = '2026-11-15'

    expect(getCalendarMonthLimits({ habits: [], todayKey })).toEqual({
      min: '2026-11',
      max: '2027-11',
    })

    const single = makeHabit({ id: 'h1', startDate: '2026-08-20' })
    expect(getCalendarMonthLimits({ habits: [single], todayKey })).toEqual({
      min: '2026-08',
      max: '2027-11',
    })

    const later = makeHabit({ id: 'h2', startDate: '2026-10-01' })
    const earlier = makeHabit({ id: 'h3', startDate: '2025-12-10' })
    expect(
      getCalendarMonthLimits({ habits: [later, earlier, single], todayKey }),
    ).toEqual({
      min: '2025-12',
      max: '2027-11',
    })

    // Archived with open period contributes; legacy archived is ignored
    const archivedOpen = archiveHabit(
      makeHabit({ id: 'hOpen', startDate: '2025-05-01' }),
      { todayKey: '2026-01-01', now: '2026-01-01T12:00:00.000Z' },
    ).habit
    const legacyArchived = {
      ...makeHabit({ id: 'hLegacy', startDate: '2020-01-01' }),
      status: 'archived',
      archivePeriods: [],
    }
    const habitsWithArchived = [single, archivedOpen, legacyArchived]
    const snap = cloneDeep(habitsWithArchived)
    expect(
      getCalendarMonthLimits({ habits: habitsWithArchived, todayKey }),
    ).toEqual({
      min: '2025-05',
      max: '2027-11',
    })
    expect(habitsWithArchived).toEqual(snap)

    // Future startDate clamps min to current month
    const futureHabit = makeHabit({ id: 'hFuture', startDate: '2028-02-01' })
    expect(
      getCalendarMonthLimits({ habits: [futureHabit], todayKey }),
    ).toEqual({
      min: '2026-11',
      max: '2027-11',
    })
  })

  it('throws on invalid inputs', () => {
    expect(() => getMonthKeyFromDateKey('2026-02-29')).toThrow()
    expect(() => addMonthsToMonthKey('2026-13', 1)).toThrow()
    expect(() => addMonthsToMonthKey('2026-11', 1.5)).toThrow()
    expect(() => formatMonthLabel('2026-00')).toThrow()
    expect(() => getMonthGrid('2026-11-01')).toThrow()
    expect(() =>
      getCalendarMonthLimits({ habits: 'bad', todayKey: '2026-11-15' }),
    ).toThrow()
    expect(() =>
      getCalendarMonthLimits({ habits: [], todayKey: 'bad' }),
    ).toThrow()
  })
})
