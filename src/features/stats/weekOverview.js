import {
  addDaysToDateKey,
  getWeekdayKeyFromDateKey,
  parseDateKey,
  WEEKDAY_KEYS,
} from '../../utils/date.js'
import { getDayAggregate } from './dayAggregate.js'

/**
 * Return the 7 Monday-to-Sunday `YYYY-MM-DD` date keys for the week
 * containing `todayKey`.
 */
export function getWeekDateKeys(todayKey) {
  parseDateKey(todayKey)
  const weekdayIndex = WEEKDAY_KEYS.indexOf(getWeekdayKeyFromDateKey(todayKey))
  const mondayKey = addDaysToDateKey(todayKey, -weekdayIndex)

  const keys = []
  for (let i = 0; i < 7; i += 1) {
    keys.push(addDaysToDateKey(mondayKey, i))
  }
  return keys
}

/**
 * Build the 7-day Monday-to-Sunday overview relative to `todayKey`, computing
 * each day's aggregate state via `getDayAggregate`.
 */
export function getWeeklyOverview({ habits, logsByDate, todayKey } = {}) {
  const dateKeys = getWeekDateKeys(todayKey)
  return dateKeys.map((dateKey) => ({
    dateKey,
    weekdayKey: getWeekdayKeyFromDateKey(dateKey),
    aggregate: getDayAggregate({ habits, logsByDate, dateKey, todayKey }),
  }))
}
