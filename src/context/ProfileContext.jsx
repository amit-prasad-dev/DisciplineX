import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createProfileController } from '../features/profile/profileController.js'
import { getProfileService } from '../services/profile/profileServiceInstance.js'
import { ProfileContext } from './profileContext.js'

/**
 * Thin React provider binding the Firestore profile controller to context.
 * Note: todayKey in Dashboard/habits continues to use DEFAULT_TIME_ZONE;
 * nothing outside Settings reads this profile yet.
 */
export function ProfileProvider({ uid, children }) {
  const [controller] = useState(() =>
    createProfileController({ uid, service: getProfileService() }),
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
      status: snapshot.status,
      profile: snapshot.profile,
      problem: snapshot.problem,
      error: snapshot.error,
      retry: controller.retry,
    }),
    [snapshot, controller],
  )

  return (
    <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
  )
}
