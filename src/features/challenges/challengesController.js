import {
  isAmbiguousFirestoreError,
  mapFirestoreError,
  SAVE_TIMEOUT_ERROR_CODE,
} from '../../services/firebase/firestoreErrors.js'
import { DEFAULT_TIME_ZONE, getLocalDateKey } from '../../utils/date.js'
import {
  abandonChallenge as applyAbandonChallenge,
  createChallengeInList,
  extendChallenge as applyExtendChallenge,
} from './challengeOperations.js'

const EMPTY_LIST = Object.freeze([])

const UNCONFIRMED_SAVE_MESSAGE =
  "Couldn't confirm the last save. Reload the page to see what was saved."
const STILL_LOADING_MESSAGE = 'Your data is still loading. Please wait a moment.'
const NOT_READY_MESSAGE = 'Reload the page to continue.'
const SAVE_IN_FLIGHT_MESSAGE =
  'Another save is in progress. Please wait a moment.'
const PERMISSION_DENIED_CONFLICT_MESSAGE =
  "Couldn't save your change. If this page is open in another tab, reload and try again."
const UNKNOWN_CHALLENGE_MESSAGE = "That challenge couldn't be found."
const GENERIC_SAVE_FAILURE_MESSAGE =
  "Couldn't save your change. Nothing was saved — please try again."

// Wrap global timers so calling them off this object never throws "Illegal invocation" in browsers.
const defaultTimers = Object.freeze({
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
})

const defaultGetNow = () => new Date().toISOString()
const defaultGetTodayKey = () => getLocalDateKey(new Date(), DEFAULT_TIME_ZONE)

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

function normalizeErrorCode(error) {
  if (!error || typeof error !== 'object' || typeof error.code !== 'string') {
    return ''
  }
  const trimmed = error.code.trim()
  return trimmed.startsWith('firestore/')
    ? trimmed.slice('firestore/'.length)
    : trimmed
}

function buildSnapshot(fields) {
  return Object.freeze({
    status: fields.status,
    challenges: fields.challenges,
    invalid: fields.invalid,
    loadError: fields.loadError,
    slowLoad: fields.slowLoad,
    isSaving: fields.isSaving,
    unconfirmedMessage: fields.unconfirmedMessage,
  })
}

const IDLE_SNAPSHOT = buildSnapshot({
  status: 'idle',
  challenges: EMPTY_LIST,
  invalid: EMPTY_LIST,
  loadError: null,
  slowLoad: false,
  isSaving: false,
  unconfirmedMessage: null,
})

/**
 * Create a framework-free controller for loading and mutating challenges
 * with immutable, referentially stable snapshots for useSyncExternalStore.
 */
export function createChallengesController({
  uid,
  service,
  getNow = defaultGetNow,
  getTodayKey = defaultGetTodayKey,
  timers = defaultTimers,
  saveTimeoutMs = 15000,
  slowLoadMs = 10000,
} = {}) {
  assertValidUid(uid)

  if (
    !service ||
    typeof service.newChallengeId !== 'function' ||
    typeof service.loadAllChallenges !== 'function' ||
    typeof service.saveChallenge !== 'function'
  ) {
    throw new Error(
      'createChallengesController requires a service with newChallengeId, loadAllChallenges, and saveChallenge.',
    )
  }

  let state = IDLE_SNAPSHOT

  const listeners = new Set()
  const pendingStopHandlers = new Set()

  let active = false
  let disposed = false
  let sessionId = 0
  let loadGeneration = 0
  let saveGeneration = 0
  let inFlightSave = false
  let slowLoadTimerId = null
  let activeSaveTimerId = null

  function notify() {
    for (const listener of [...listeners]) {
      listener()
    }
  }

  function updateState(patch) {
    const nextFields = {
      status: 'status' in patch ? patch.status : state.status,
      challenges:
        'challenges' in patch ? patch.challenges : state.challenges,
      invalid: 'invalid' in patch ? patch.invalid : state.invalid,
      loadError: 'loadError' in patch ? patch.loadError : state.loadError,
      slowLoad: 'slowLoad' in patch ? patch.slowLoad : state.slowLoad,
      isSaving: 'isSaving' in patch ? patch.isSaving : state.isSaving,
      unconfirmedMessage:
        'unconfirmedMessage' in patch
          ? patch.unconfirmedMessage
          : state.unconfirmedMessage,
    }

    const unchanged =
      nextFields.status === state.status &&
      nextFields.challenges === state.challenges &&
      nextFields.invalid === state.invalid &&
      nextFields.loadError === state.loadError &&
      nextFields.slowLoad === state.slowLoad &&
      nextFields.isSaving === state.isSaving &&
      nextFields.unconfirmedMessage === state.unconfirmedMessage

    if (unchanged) {
      return
    }

    state = buildSnapshot(nextFields)
    notify()
  }

  function clearSlowLoadTimer() {
    if (slowLoadTimerId !== null) {
      timers.clearTimeout(slowLoadTimerId)
      slowLoadTimerId = null
    }
  }

  function clearSaveTimer() {
    if (activeSaveTimerId !== null) {
      timers.clearTimeout(activeSaveTimerId)
      activeSaveTimerId = null
    }
  }

  function isCurrentLoad(targetSession, targetLoadId) {
    return (
      !disposed &&
      active &&
      targetSession === sessionId &&
      targetLoadId === loadGeneration
    )
  }

  async function beginLoad({ preserveData = false } = {}) {
    loadGeneration += 1
    const currentSession = sessionId
    const currentLoadId = loadGeneration

    clearSlowLoadTimer()
    updateState({
      status: 'loading',
      challenges: preserveData ? state.challenges : EMPTY_LIST,
      invalid: preserveData ? state.invalid : EMPTY_LIST,
      loadError: null,
      slowLoad: false,
      isSaving: false,
      unconfirmedMessage: null,
    })

    slowLoadTimerId = timers.setTimeout(() => {
      slowLoadTimerId = null
      if (!isCurrentLoad(currentSession, currentLoadId)) {
        return
      }
      if (state.status === 'loading' && !state.slowLoad) {
        updateState({ slowLoad: true })
      }
    }, slowLoadMs)

    try {
      const result = await service.loadAllChallenges(uid)
      if (!isCurrentLoad(currentSession, currentLoadId)) {
        return
      }
      clearSlowLoadTimer()

      const challenges = Array.isArray(result?.challenges)
        ? Object.freeze([...result.challenges])
        : EMPTY_LIST
      const invalid = Array.isArray(result?.invalid)
        ? Object.freeze(
            result.invalid.map((item) =>
              Object.freeze({ id: item.id, reason: item.reason }),
            ),
          )
        : EMPTY_LIST

      updateState({
        status: 'ready',
        challenges,
        invalid,
        loadError: null,
        slowLoad: false,
      })
    } catch (error) {
      if (!isCurrentLoad(currentSession, currentLoadId)) {
        return
      }
      clearSlowLoadTimer()

      updateState({
        status: 'loadError',
        challenges: preserveData ? state.challenges : EMPTY_LIST,
        invalid: preserveData ? state.invalid : EMPTY_LIST,
        loadError: mapFirestoreError(error, { action: 'load' }).message,
        slowLoad: false,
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
    inFlightSave = false
    beginLoad({ preserveData: false })
  }

  function retry() {
    if (disposed || !active || state.status !== 'loadError') {
      return
    }
    beginLoad({ preserveData: false })
  }

  function stop() {
    disposed = true
    active = false
    sessionId += 1
    loadGeneration += 1
    saveGeneration += 1
    inFlightSave = false

    clearSlowLoadTimer()
    clearSaveTimer()

    updateState(IDLE_SNAPSHOT)

    for (const resolveStop of [...pendingStopHandlers]) {
      resolveStop()
    }
    pendingStopHandlers.clear()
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

  function checkPreconditions() {
    if (disposed || !active) {
      return { ok: false, errors: { form: NOT_READY_MESSAGE } }
    }
    if (state.status === 'unconfirmed') {
      return {
        ok: false,
        errors: { form: state.unconfirmedMessage ?? UNCONFIRMED_SAVE_MESSAGE },
      }
    }
    if (state.status === 'idle' || state.status === 'loading') {
      return { ok: false, errors: { form: STILL_LOADING_MESSAGE } }
    }
    if (state.status !== 'ready') {
      return { ok: false, errors: { form: NOT_READY_MESSAGE } }
    }
    if (inFlightSave) {
      return { ok: false, errors: { form: SAVE_IN_FLIGHT_MESSAGE } }
    }
    return { ok: true }
  }

  async function persistChallenge({ nextChallenge, applyToList }) {
    inFlightSave = true
    saveGeneration += 1
    const currentSession = sessionId
    const currentSaveId = saveGeneration

    updateState({ isSaving: true })

    let stopHandler = null
    const stopPromise = new Promise((resolve) => {
      stopHandler = () => resolve({ kind: 'stopped' })
      pendingStopHandlers.add(stopHandler)
    })

    const timeoutPromise = new Promise((resolve) => {
      activeSaveTimerId = timers.setTimeout(() => {
        activeSaveTimerId = null
        resolve({
          kind: 'timeout',
          error: { code: SAVE_TIMEOUT_ERROR_CODE },
        })
      }, saveTimeoutMs)
    })

    const savePromise = Promise.resolve()
      .then(() => service.saveChallenge(uid, nextChallenge))
      .then(
        () => ({ kind: 'ok' }),
        (error) => ({ kind: 'error', error }),
      )

    const outcome = await Promise.race([savePromise, timeoutPromise, stopPromise])

    clearSaveTimer()
    if (stopHandler) {
      pendingStopHandlers.delete(stopHandler)
    }

    if (
      disposed ||
      !active ||
      currentSession !== sessionId ||
      currentSaveId !== saveGeneration ||
      outcome.kind === 'stopped'
    ) {
      return { ok: false, errors: { form: UNCONFIRMED_SAVE_MESSAGE } }
    }

    inFlightSave = false

    if (outcome.kind === 'ok') {
      updateState({
        challenges: Object.freeze(applyToList(state.challenges, nextChallenge)),
        isSaving: false,
      })
      return { ok: true, challenge: nextChallenge }
    }

    if (outcome.kind === 'timeout' || isAmbiguousFirestoreError(outcome.error)) {
      updateState({
        status: 'unconfirmed',
        isSaving: false,
        unconfirmedMessage: UNCONFIRMED_SAVE_MESSAGE,
      })
      return {
        ok: false,
        errors: { form: UNCONFIRMED_SAVE_MESSAGE },
      }
    }

    if (normalizeErrorCode(outcome.error) === 'permission-denied') {
      beginLoad({ preserveData: true })
      return {
        ok: false,
        errors: { form: PERMISSION_DENIED_CONFLICT_MESSAGE },
      }
    }

    updateState({ isSaving: false })
    return {
      ok: false,
      errors: {
        form: mapFirestoreError(outcome.error, { action: 'save' }).message,
      },
    }
  }

  async function createChallenge({ input, habits } = {}) {
    const check = checkPreconditions()
    if (!check.ok) {
      return check
    }

    const now = getNow()
    const todayKey = getTodayKey()
    const invalidCount = state.invalid.length

    let validation
    try {
      validation = createChallengeInList(state.challenges, input, {
        id: '__validation__',
        now,
        todayKey,
        habits,
        invalidCount,
      })
    } catch {
      return { ok: false, errors: { form: GENERIC_SAVE_FAILURE_MESSAGE } }
    }

    if (!validation.ok) {
      return { ok: false, errors: validation.errors }
    }

    let created
    try {
      const nextId = service.newChallengeId(uid)
      created = createChallengeInList(state.challenges, input, {
        id: nextId,
        now,
        todayKey,
        habits,
        invalidCount,
      })
    } catch {
      return { ok: false, errors: { form: GENERIC_SAVE_FAILURE_MESSAGE } }
    }

    if (!created.ok) {
      return { ok: false, errors: created.errors }
    }

    return persistChallenge({
      nextChallenge: created.challenge,
      applyToList: (list, saved) => [...list, saved],
    })
  }

  async function extendChallenge(challengeId, { newEndDate } = {}) {
    const check = checkPreconditions()
    if (!check.ok) {
      return check
    }

    const index = state.challenges.findIndex((c) => c.id === challengeId)
    if (index === -1) {
      return { ok: false, errors: { form: UNKNOWN_CHALLENGE_MESSAGE } }
    }

    const existing = state.challenges[index]
    let res
    try {
      res = applyExtendChallenge(
        existing,
        { newEndDate },
        { now: getNow(), todayKey: getTodayKey() },
      )
    } catch {
      return { ok: false, errors: { form: GENERIC_SAVE_FAILURE_MESSAGE } }
    }

    if (!res.ok) {
      return { ok: false, errors: res.errors }
    }

    if (res.challenge === existing) {
      return { ok: true, challenge: res.challenge }
    }

    return persistChallenge({
      nextChallenge: res.challenge,
      applyToList: (list, saved) =>
        list.map((item) => (item.id === saved.id ? saved : item)),
    })
  }

  async function abandonChallenge(challengeId) {
    const check = checkPreconditions()
    if (!check.ok) {
      return check
    }

    const index = state.challenges.findIndex((c) => c.id === challengeId)
    if (index === -1) {
      return { ok: false, errors: { form: UNKNOWN_CHALLENGE_MESSAGE } }
    }

    const existing = state.challenges[index]
    let res
    try {
      res = applyAbandonChallenge(existing, { now: getNow() })
    } catch {
      return { ok: false, errors: { form: GENERIC_SAVE_FAILURE_MESSAGE } }
    }

    if (!res.ok) {
      return { ok: false, errors: res.errors }
    }

    if (res.challenge === existing) {
      return { ok: true, challenge: res.challenge }
    }

    return persistChallenge({
      nextChallenge: res.challenge,
      applyToList: (list, saved) =>
        list.map((item) => (item.id === saved.id ? saved : item)),
    })
  }

  return {
    start,
    stop,
    getState,
    subscribe,
    retry,
    createChallenge,
    extendChallenge,
    abandonChallenge,
  }
}
