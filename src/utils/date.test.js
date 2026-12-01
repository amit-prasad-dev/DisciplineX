import { describe, expect, it } from 'vitest'
import {
  WEEKDAY_KEYS,
  WEEK_START_DAY,
  WEEK_START_KEY,
  addDaysToDateKey,
  compareDateKeys,
  daysBetweenDateKeys,
  formatLocalDate,
  getLocalDateKey,
  getWeekdayKeyFromDateKey,
  parseDateKey,
  weekdayFromJsDay,
} from './date.js'

describe('formatLocalDate', () => {
  it('formats a fixed date in Asia/Kolkata by default', () => {
    const noonUtc = new Date('2026-11-27T12:00:00Z')
    expect(formatLocalDate(noonUtc)).toBe('Friday, November 27, 2026')
  })

  it('handles UTC near-midnight instants where UTC and Asia/Kolkata differ', () => {
    // 20:30 UTC on Nov 26 is 02:00 on Nov 27 in Asia/Kolkata (UTC+05:30).
    const lateUtc = new Date('2026-11-26T20:30:00Z')
    expect(formatLocalDate(lateUtc, 'UTC')).toBe('Thursday, November 26, 2026')
    expect(formatLocalDate(lateUtc, 'Asia/Kolkata')).toBe(
      'Friday, November 27, 2026',
    )
  })

  it('handles the exact 00:00 Asia/Kolkata boundary (18:30 UTC)', () => {
    const justBeforeIstMidnight = new Date('2026-11-26T18:29:59Z')
    const atIstMidnight = new Date('2026-11-26T18:30:00Z')

    expect(formatLocalDate(justBeforeIstMidnight, 'Asia/Kolkata')).toBe(
      'Thursday, November 26, 2026',
    )
    expect(formatLocalDate(atIstMidnight, 'Asia/Kolkata')).toBe(
      'Friday, November 27, 2026',
    )
  })

  it('formats for other IANA time zones accurately', () => {
    const earlyUtc = new Date('2026-11-27T04:00:00Z')
    expect(formatLocalDate(earlyUtc, 'America/New_York')).toBe(
      'Thursday, November 26, 2026',
    )
    expect(formatLocalDate(earlyUtc, 'Asia/Kolkata')).toBe(
      'Friday, November 27, 2026',
    )
  })
})

describe('getLocalDateKey', () => {
  it('returns YYYY-MM-DD across both sides of the Asia/Kolkata midnight boundary', () => {
    const justBeforeIstMidnight = new Date('2026-11-26T18:29:59Z')
    const atIstMidnight = new Date('2026-11-26T18:30:00Z')

    expect(getLocalDateKey(justBeforeIstMidnight)).toBe('2026-11-26')
    expect(getLocalDateKey(atIstMidnight)).toBe('2026-11-27')
  })

  it('uses the supplied IANA time zone without UTC date slicing', () => {
    const lateUtc = new Date('2026-11-26T20:30:00Z')

    expect(getLocalDateKey(lateUtc, 'UTC')).toBe('2026-11-26')
    expect(getLocalDateKey(lateUtc, 'Asia/Kolkata')).toBe('2026-11-27')
  })
})

describe('weekday constants', () => {
  it('defines weekday keys ordered Monday first and unified week start', () => {
    expect(WEEKDAY_KEYS).toEqual([
      'mon',
      'tue',
      'wed',
      'thu',
      'fri',
      'sat',
      'sun',
    ])
    expect(WEEK_START_KEY).toBe('mon')
    expect(WEEK_START_DAY).toBe('Monday')
  })
})

describe('weekdayFromJsDay', () => {
  it('converts 0..6 (Sunday..Saturday) to weekday keys', () => {
    expect(weekdayFromJsDay(0)).toBe('sun')
    expect(weekdayFromJsDay(1)).toBe('mon')
    expect(weekdayFromJsDay(2)).toBe('tue')
    expect(weekdayFromJsDay(3)).toBe('wed')
    expect(weekdayFromJsDay(4)).toBe('thu')
    expect(weekdayFromJsDay(5)).toBe('fri')
    expect(weekdayFromJsDay(6)).toBe('sat')
  })

  it('throws on out-of-range or non-integer values', () => {
    expect(() => weekdayFromJsDay(-1)).toThrow()
    expect(() => weekdayFromJsDay(7)).toThrow()
    expect(() => weekdayFromJsDay(1.5)).toThrow()
    expect(() => weekdayFromJsDay(Number.NaN)).toThrow()
    expect(() => weekdayFromJsDay('1')).toThrow()
    expect(() => weekdayFromJsDay(null)).toThrow()
    expect(() => weekdayFromJsDay(undefined)).toThrow()
  })
})

describe('getWeekdayKeyFromDateKey & parseDateKey', () => {
  it('returns the weekday key for known dates, year boundary, and leap day', () => {
    expect(getWeekdayKeyFromDateKey('2026-11-27')).toBe('fri')
    expect(getWeekdayKeyFromDateKey('2025-12-31')).toBe('wed')
    expect(getWeekdayKeyFromDateKey('2026-01-01')).toBe('thu')
    expect(getWeekdayKeyFromDateKey('2028-02-29')).toBe('tue')
    expect(getWeekdayKeyFromDateKey('2000-02-29')).toBe('tue')
  })

  it('throws on malformed or impossible date keys', () => {
    expect(() => parseDateKey('2026-02-30')).toThrow()
    expect(() => parseDateKey('2026-02-29')).toThrow()
    expect(() => parseDateKey('2026-04-31')).toThrow()
    expect(() => parseDateKey('2026-13-01')).toThrow()
    expect(() => parseDateKey('2026-00-10')).toThrow()
    expect(() => parseDateKey('2026-01-00')).toThrow()
    expect(() => getWeekdayKeyFromDateKey('2026/11/27')).toThrow()
    expect(() => getWeekdayKeyFromDateKey('26-11-27')).toThrow()
    expect(() => getWeekdayKeyFromDateKey('')).toThrow()
    expect(() => getWeekdayKeyFromDateKey(null)).toThrow()
  })
})

describe('compareDateKeys', () => {
  it.each([
    ['equal keys', '2026-11-29', '2026-11-29', 0],
    ['earlier first', '2026-11-28', '2026-11-29', -1],
    ['later first', '2026-12-01', '2026-11-30', 1],
    ['year boundary', '2025-12-31', '2026-01-01', -1],
  ])('%s', (_label, a, b, expected) => {
    expect(compareDateKeys(a, b)).toBe(expected)
  })

  it.each([
    ['invalid first key', '2026-02-29', '2026-03-01'],
    ['invalid second key', '2026-03-01', '2026-13-01'],
    ['non-string key', null, '2026-03-01'],
  ])('throws on %s', (_label, a, b) => {
    expect(() => compareDateKeys(a, b)).toThrow()
  })
})

describe('addDaysToDateKey', () => {
  it.each([
    ['zero offset', '2026-11-29', 0, '2026-11-29'],
    ['month boundary forward', '2026-01-31', 1, '2026-02-01'],
    ['month boundary backward', '2026-03-01', -1, '2026-02-28'],
    ['year boundary forward', '2026-12-31', 1, '2027-01-01'],
    ['year boundary backward', '2026-01-01', -1, '2025-12-31'],
    ['leap day +1', '2028-02-29', 1, '2028-03-01'],
    ['leap day -1', '2028-02-29', -1, '2028-02-28'],
    ['into leap day', '2028-02-28', 1, '2028-02-29'],
    ['+365 across non-leap year', '2026-05-01', 365, '2027-05-01'],
    ['+365 across leap day (2028)', '2028-01-15', 365, '2029-01-14'],
    ['large backward step', '2026-11-29', -400, '2025-10-25'],
  ])('%s', (_label, dateKey, days, expected) => {
    expect(addDaysToDateKey(dateKey, days)).toBe(expected)
  })

  it.each([
    ['malformed key', '2026/11/29', 1],
    ['impossible date', '2026-02-29', 1],
    ['float days', '2026-11-29', 1.5],
    ['NaN days', '2026-11-29', Number.NaN],
    ['Infinity days', '2026-11-29', Infinity],
    ['string days', '2026-11-29', '1'],
  ])('throws on %s', (_label, dateKey, days) => {
    expect(() => addDaysToDateKey(dateKey, days)).toThrow()
  })
})

describe('daysBetweenDateKeys', () => {
  it.each([
    ['same day', '2026-11-29', '2026-11-29', 0],
    ['forward 1 day', '2026-11-29', '2026-11-30', 1],
    ['backward negative', '2026-11-30', '2026-11-25', -5],
    ['year boundary', '2025-12-31', '2026-01-01', 1],
    ['non-leap year', '2026-05-01', '2027-05-01', 365],
    ['leap year', '2028-01-01', '2029-01-01', 366],
    ['729 days (730-day duration - 1)', '2026-01-01', '2027-12-31', 729],
  ])('%s', (_label, a, b, expected) => {
    expect(daysBetweenDateKeys(a, b)).toBe(expected)
  })

  it.each([
    ['invalid first key', '2026-02-29', '2026-03-01'],
    ['invalid second key', '2026-03-01', '2026-13-01'],
    ['non-string key', null, '2026-03-01'],
  ])('throws on %s', (_label, a, b) => {
    expect(() => daysBetweenDateKeys(a, b)).toThrow()
  })
})
