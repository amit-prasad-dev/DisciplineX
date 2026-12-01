import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createDailyLogsController } from '../features/dailyTracking/dailyLogsController.js'
import { getDailyLogsService } from '../services/dailyLogs/dailyLogsServiceInstance.js'
import { DailyLogsContext } from './dailyLogsContext.js'

/**
 * Thin React provider binding the async shared-history dailyLogs controller to context.
 */
export function DailyLogsProvider({ uid, children }) {
  const [controller] = useState(() =>
    createDailyLogsController({ uid, service: getDailyLogsService() }),
  )
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
  )

  useEffect(() => {
    controller.start()
    return () => controller.stop()
  }, [controller])

  const value = useMemo(
    () => ({
      history: snapshot.history,
      isSaving: snapshot.isSaving,
      status: snapshot.status,
      unconfirmedMessage: snapshot.unconfirmedMessage,
      retry: controller.retry,
      saveLog: controller.saveLog,
    }),
    [snapshot, controller],
  )

  return (
    <DailyLogsContext.Provider value={value}>
      {children}
    </DailyLogsContext.Provider>
  )
}
