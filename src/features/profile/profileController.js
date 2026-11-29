import { mapFirestoreError } from '../../services/firebase/firestoreErrors.js'
import { DEFAULT_TIME_ZONE } from '../../utils/date.js'

const defaultGetNow = () => new Date().toISOString()

function assertValidUid(uid) {
  if (
    typeof uid !== 'string' ||
    uid.length === 0 ||
    uid.includes('/') ||
    /\s/.test(uid)
  ) {
    const error = new Error(
      'Invalid uid: expected a non-empty string without spaces or "/".',
    )
    error.code = 'invalid-argument-local'
    throw error
  }
}

function buildSnapshot({ status, profile, problem, error }) {
  return Object.freeze({
    status,
    profile,
    problem,
    error,
  })
}

/**
 * Create a framework-free controller for loading/initializing the owner's
 * Firestore profile/main document with immutable useSyncExternalStore snapshots.
 */
export function createProfileController({
  uid,
  service,
  getNow = defaultGetNow,
  defaultTimeZone = DEFAULT_TIME_ZONE,
} = {}) {
  assertValidUid(uid)

  if (!service || typeof service.ensureProfile !== 'function') {
    throw new Error(
      'createProfileController requires a service with ensureProfile.',
    )
  }

  let state = buildSnapshot({
    status: 'idle',
    profile: null,
    problem: null,
    error: null,
  })

  const listeners = new Set()
  let active = false
  let disposed = false
  let sessionId = 0
  let loadGeneration = 0

  function notify() {
    for (const listener of [...listeners]) {
      listener()
    }
  }

  function updateState(patch) {
    const nextFields = {
      status: 'status' in patch ? patch.status : state.status,
      profile: 'profile' in patch ? patch.profile : state.profile,
      problem: 'problem' in patch ? patch.problem : state.problem,
      error: 'error' in patch ? patch.error : state.error,
    }

    const unchanged =
      nextFields.status === state.status &&
      nextFields.profile === state.profile &&
      nextFields.problem === state.problem &&
      nextFields.error === state.error

    if (unchanged) {
      return
    }

    state = buildSnapshot(nextFields)
    notify()
  }

  async function beginEnsure() {
    loadGeneration += 1
    const currentSession = sessionId
    const currentLoadId = loadGeneration

    updateState({
      status: 'loading',
      profile: null,
      problem: null,
      error: null,
    })

    try {
      const result = await service.ensureProfile(uid, {
        now: getNow(),
        defaultTimeZone,
      })

      if (
        disposed ||
        !active ||
        currentSession !== sessionId ||
        currentLoadId !== loadGeneration
      ) {
        return
      }

      if (result.status === 'invalid') {
        updateState({
          status: 'ready',
          profile: null,
          problem: 'invalid',
          error: null,
        })
        return
      }

      updateState({
        status: 'ready',
        profile: result.profile ?? null,
        problem: null,
        error: null,
      })
    } catch (error) {
      if (
        disposed ||
        !active ||
        currentSession !== sessionId ||
        currentLoadId !== loadGeneration
      ) {
        return
      }

      updateState({
        status: 'error',
        profile: null,
        problem: null,
        error: mapFirestoreError(error, { action: 'load' }).message,
      })
    }
  }

  function start() {
    if (active) {
      return
    }

    disposed = false
    active = true
    sessionId += 1
    beginEnsure()
  }

  function retry() {
    if (disposed || !active || state.status !== 'error') {
      return
    }
    beginEnsure()
  }

  function stop() {
    disposed = true
    active = false
    sessionId += 1
    loadGeneration += 1
  }

  function getState() {
    return state
  }

  function subscribe(listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return {
    start,
    retry,
    stop,
    getState,
    subscribe,
  }
}
