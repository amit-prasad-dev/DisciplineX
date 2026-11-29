import { useCallback, useContext, useEffect } from 'react'
import { DailyLogsContext } from '../context/dailyLogsContext.js'
import { selectDateState } from '../features/dailyTracking/dailyLogsController.js'

export function useDailyLogs() {
  const context = useContext(DailyLogsContext)
  if (!context) {
    throw new Error('useDailyLogs must be used within a DailyLogsProvider')
  }
  return context
}

/**
 * Ensure daily logs for dateKey are requested when mounted and expose that
 * date's cached state along with a retry callback bound to dateKey.
 */
export function useDailyLogsDate(dateKey) {
  const { dates, loadDate, retryDate } = useDailyLogs()

  useEffect(() => {
    if (dateKey) {
      loadDate(dateKey)
    }
  }, [loadDate, dateKey])

  const dateState = selectDateState({ dates }, dateKey)
  const retry = useCallback(() => {
    if (dateKey) {
      retryDate(dateKey)
    }
  }, [retryDate, dateKey])

  return { dateState, retry }
}
