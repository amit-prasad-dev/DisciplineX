import {
  addDaysToDateKey,
  getWeekdayKeyFromDateKey,
  parseDateKey,
  WEEKDAY_KEYS,
} from '../../utils/date.js'
import { WEEKDAY_OPTIONS } from '../habits/habitConstants.js'
import { isHabitInHistory } from '../stats/habitStats.js'

const MONTH_KEY_PATTERN = /^(\d{4})-(\d{2})$/

const MONTH_NAMES = Object.freeze([
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
])

export const WEEKDAY_HEADERS = WEEKDAY_OPTIONS

function parseMonthKey(monthKey) {
  if (typeof monthKey !== 'string') {
    throw new Error(`Invalid month key: expected string, got ${typeof monthKey}`)
  }

  const match = MONTH_KEY_PATTERN.exec(monthKey)
  if (!match) {
    throw new Error(`Invalid month key format: "${monthKey}" (expected YYYY-MM)`)
  }

  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in month key: "${monthKey}"`)
  }

  return { year, month }
}

/**
 * Extract the `YYYY-MM` month key from a validated `YYYY-MM-DD` date key.
 */
export function getMonthKeyFromDateKey(dateKey) {
  parseDateKey(dateKey)
  return dateKey.slice(0, 7)
}

/**
 * Offset a `YYYY-MM` month key by an integer number of months using pure
 * integer arithmetic across year boundaries.
 */
export function addMonthsToMonthKey(monthKey, months) {
  const { year, month } = parseMonthKey(monthKey)
  if (!Number.isInteger(months)) {
    throw new Error(`Invalid months offset: expected an integer, got ${String(months)}`)
  }

  const totalMonths = year * 12 + (month - 1) + months
  const nextYear = Math.floor(totalMonths / 12)
  const nextMonth = (((totalMonths % 12) + 12) % 12) + 1

  if (nextYear < 0 || nextYear > 9999) {
    throw new Error(`Resulting year out of 4-digit range: ${nextYear}`)
  }

  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`
}

/**
 * Format a `YYYY-MM` month key as `"Month Year"` (e.g. `"November 2026"`).
 */
export function formatMonthLabel(monthKey) {
  const { year, month } = parseMonthKey(monthKey)
  return `${MONTH_NAMES[month - 1]} ${year}`
}

/**
 * Build a Monday-first month grid of 7-cell week rows (`4..6` rows) for
 * `monthKey`, marking leading and trailing overflow days with `inMonth: false`.
 */
export function getMonthGrid(monthKey) {
  parseMonthKey(monthKey)

  const firstDayKey = `${monthKey}-01`
  const firstDayNextMonth = `${addMonthsToMonthKey(monthKey, 1)}-01`
  const leadingDays = WEEKDAY_KEYS.indexOf(
    getWeekdayKeyFromDateKey(firstDayKey),
  )
  let cursor = addDaysToDateKey(firstDayKey, -leadingDays)

  const weeks = []
  while (cursor < firstDayNextMonth) {
    const row = []
    for (let i = 0; i < 7; i += 1) {
      row.push({
        dateKey: cursor,
        inMonth: getMonthKeyFromDateKey(cursor) === monthKey,
      })
      cursor = addDaysToDateKey(cursor, 1)
    }
    weeks.push(row)
  }

  return weeks
}

/**
 * Compute navigable `{ min, max }` month keys for the Calendar, bounded at
 * `todayKey + 12 months` and the earliest in-history habit `startDate` month
 * clamped so the current month is always inside the range.
 */
export function getCalendarMonthLimits({ habits, todayKey } = {}) {
  if (!Array.isArray(habits)) {
    throw new Error('getCalendarMonthLimits requires a habits array.')
  }

  const currentMonth = getMonthKeyFromDateKey(todayKey)
  const max = addMonthsToMonthKey(currentMonth, 12)
  let min = currentMonth

  for (const habit of habits) {
    if (!isHabitInHistory(habit)) {
      continue
    }
    const habitStartMonth = getMonthKeyFromDateKey(habit.startDate)
    if (habitStartMonth < min) {
      min = habitStartMonth
    }
  }

  return { min, max }
}
