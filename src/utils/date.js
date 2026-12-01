export const DEFAULT_TIME_ZONE = 'Asia/Kolkata'

export const WEEKDAY_KEYS = Object.freeze([
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
])

const WEEKDAY_LABELS = Object.freeze({
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
})

export const WEEK_START_KEY = WEEKDAY_KEYS[0]
export const WEEK_START_DAY = WEEKDAY_LABELS[WEEK_START_KEY]

const JS_DAY_TO_WEEKDAY_KEY = Object.freeze([
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
])

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const SAKAMOTO_OFFSETS = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function getDaysInMonth(year, month) {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30
  }
  return 31
}

/**
 * Parse and validate a YYYY-MM-DD calendar date key without using timestamps
 * or local time zones. Throws a clear Error on malformed or impossible dates.
 */
export function parseDateKey(dateKey) {
  if (typeof dateKey !== 'string') {
    throw new Error(`Invalid date key: expected string, got ${typeof dateKey}`)
  }

  const match = DATE_KEY_PATTERN.exec(dateKey)
  if (!match) {
    throw new Error(`Invalid date key format: "${dateKey}" (expected YYYY-MM-DD)`)
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in date key: "${dateKey}"`)
  }

  const maxDay = getDaysInMonth(year, month)
  if (day < 1 || day > maxDay) {
    throw new Error(`Invalid calendar day in date key: "${dateKey}"`)
  }

  return { year, month, day }
}

/**
 * Convert a JavaScript Date.getDay() value (0 = Sunday .. 6 = Saturday)
 * into a DisciplineX weekday key ('mon'..'sun').
 */
export function weekdayFromJsDay(jsDay) {
  if (!Number.isInteger(jsDay) || jsDay < 0 || jsDay > 6) {
    throw new Error(
      `Invalid weekday index: ${String(jsDay)} (expected integer 0..6)`,
    )
  }
  return JS_DAY_TO_WEEKDAY_KEY[jsDay]
}

/**
 * Return the weekday key ('mon'..'sun') for a YYYY-MM-DD calendar date key
 * using pure Gregorian calendar arithmetic from its (year, month, day) parts.
 */
export function getWeekdayKeyFromDateKey(dateKey) {
  const { year, month, day } = parseDateKey(dateKey)
  const adjustedYear = month < 3 ? year - 1 : year
  const jsDay =
    (adjustedYear +
      Math.floor(adjustedYear / 4) -
      Math.floor(adjustedYear / 100) +
      Math.floor(adjustedYear / 400) +
      SAKAMOTO_OFFSETS[month - 1] +
      day) %
    7
  return weekdayFromJsDay(jsDay)
}

/**
 * Return a YYYY-MM-DD local date key for `date` in `timeZone` using
 * Intl.DateTimeFormat.formatToParts (year, month, and day parts only).
 */
export function getLocalDateKey(
  date = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  let year
  let month
  let day

  for (const part of parts) {
    if (part.type === 'year') {
      year = part.value
    } else if (part.type === 'month') {
      month = part.value
    } else if (part.type === 'day') {
      day = part.value
    }
  }

  return `${year}-${month}-${day}`
}

// Pure Howard Hinnant civil-calendar conversions so date-key arithmetic never constructs Date objects.
function daysFromCivil(year, month, day) {
  const adjustedYear = month <= 2 ? year - 1 : year
  const era = Math.floor(adjustedYear / 400)
  const yoe = adjustedYear - era * 400
  const doy =
    Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

function civilFromDays(serialDay) {
  const shifted = serialDay + 719468
  const era = Math.floor(shifted / 146097)
  const doe = shifted - era * 146097
  const yoe = Math.floor(
    (doe -
      Math.floor(doe / 1460) +
      Math.floor(doe / 36524) -
      Math.floor(doe / 146096)) /
      365,
  )
  const rawYear = yoe + era * 400
  const doy =
    doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1
  const month = mp + (mp < 10 ? 3 : -9)
  const year = rawYear + (month <= 2 ? 1 : 0)
  return { year, month, day }
}

/**
 * Compare two YYYY-MM-DD date keys chronologically after validating both.
 * Returns -1 when a < b, 0 when equal, and 1 when a > b.
 */
export function compareDateKeys(a, b) {
  parseDateKey(a)
  parseDateKey(b)
  if (a < b) {
    return -1
  }
  if (a > b) {
    return 1
  }
  return 0
}

/**
 * Return the signed integer number of calendar days from `a` to `b` (`b - a`),
 * negative when `a > b`, using pure Gregorian calendar arithmetic.
 */
export function daysBetweenDateKeys(a, b) {
  const start = parseDateKey(a)
  const end = parseDateKey(b)
  return (
    daysFromCivil(end.year, end.month, end.day) -
    daysFromCivil(start.year, start.month, start.day)
  )
}

/**
 * Add an integer number of days (positive, zero, or negative) to a YYYY-MM-DD
 * date key using pure Gregorian calendar arithmetic.
 */
export function addDaysToDateKey(dateKey, days) {
  const { year, month, day } = parseDateKey(dateKey)
  if (!Number.isInteger(days)) {
    throw new Error(`Invalid days offset: expected an integer, got ${String(days)}`)
  }

  const next = civilFromDays(daysFromCivil(year, month, day) + days)
  const result = `${String(next.year).padStart(4, '0')}-${String(next.month).padStart(2, '0')}-${String(next.day).padStart(2, '0')}`
  parseDateKey(result)
  return result
}

/**
 * Format a Date for display in the specified IANA time zone using Intl.
 * Accepts a Date parameter for deterministic testing and avoids UTC slicing.
 */
export function formatLocalDate(date = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}
