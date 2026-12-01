import { useContext, useMemo } from 'react'
import { DailyLogsContext } from '../context/dailyLogsContext.js'
import { selectDateViewState } from '../features/dailyTracking/dailyLogsController.js'

export function useDailyLogs() {
  const context = useContext(DailyLogsContext)
  if (!context) {
    throw new Error('useDailyLogs must be used within a DailyLogsProvider')
  }
  return context
}

/**
 * Derive a single date's view state (`{ dateState, retry }`) from the shared
 * session history cache without issuing per-date loads.
 * Kept named `useDailyLogsDate` to avoid churn on DailyTrackerPage and DashboardPage.
 */
export function useDailyLogsDate(dateKey) {
  const { history, retry } = useDailyLogs()

  const dateState = useMemo(
    () => selectDateViewState({ history }, dateKey),
    [history, dateKey],
  )

  return { dateState, retry }
}
