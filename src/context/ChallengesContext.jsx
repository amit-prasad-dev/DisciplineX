import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createChallengesController } from '../features/challenges/challengesController.js'
import { getChallengesService } from '../services/challenges/challengesServiceInstance.js'
import { ChallengesContext } from './challengesContext.js'

/**
 * Thin React provider binding the async Firestore challenges controller to context.
 */
export function ChallengesProvider({ uid, children }) {
  const [controller] = useState(() =>
    createChallengesController({ uid, service: getChallengesService() }),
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
      challenges: snapshot.challenges,
      invalid: snapshot.invalid,
      loadError: snapshot.loadError,
      slowLoad: snapshot.slowLoad,
      isSaving: snapshot.isSaving,
      unconfirmedMessage: snapshot.unconfirmedMessage,
      retry: controller.retry,
      createChallenge: controller.createChallenge,
      extendChallenge: controller.extendChallenge,
      abandonChallenge: controller.abandonChallenge,
    }),
    [snapshot, controller],
  )

  return (
    <ChallengesContext.Provider value={value}>
      {children}
    </ChallengesContext.Provider>
  )
}
