import { useEffect, useState } from 'react'
import {
  DEFAULT_TIME_ZONE,
  formatLocalDate,
  getLocalDateKey,
} from '../utils/date.js'

function readTodayState() {
  const now = new Date()
  return {
    todayKey: getLocalDateKey(now, DEFAULT_TIME_ZONE),
    todayLabel: formatLocalDate(now, DEFAULT_TIME_ZONE),
  }
}

/**
 * Provide today's local date key and formatted label in DEFAULT_TIME_ZONE,
 * refreshing every 60 seconds while visible and immediately when the tab
 * returns to visible, updating React state only when todayKey changes.
 */
export function useTodayKey() {
  const [today, setToday] = useState(readTodayState)

  useEffect(() => {
    const syncIfChanged = () => {
      const next = readTodayState()
      setToday((prev) => (prev.todayKey === next.todayKey ? prev : next))
    }

    const handleInterval = () => {
      if (document.visibilityState === 'hidden') {
        return
      }
      syncIfChanged()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncIfChanged()
      }
    }

    const intervalId = globalThis.setInterval(handleInterval, 60_000)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      globalThis.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return today
}
