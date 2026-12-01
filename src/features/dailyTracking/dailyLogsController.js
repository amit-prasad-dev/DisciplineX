import {
  isAmbiguousFirestoreError,
  mapFirestoreError,
  SAVE_TIMEOUT_ERROR_CODE,
} from '../../services/firebase/firestoreErrors.js'
import { DEFAULT_TIME_ZONE, getLocalDateKey } from '../../utils/date.js'
import { saveDailyLog as applySaveDailyLog } from './dailyLogOperations.js'

const EMPTY_LOGS_BY_DATE = Object.freeze({})
const EMPTY_LOGS_BY_HABIT = Object.freeze({})
const EMPTY_LIST = Object.freeze([])

const IDLE_HISTORY = Object.freeze({
  status: 'idle',
  logsByDate: EMPTY_LOGS_BY_DATE,
  invalid: EMPTY_LIST,
  loadError: null,
  slowLoad: false,
})

const UNCONFIRMED_SAVE_MESSAGE =
  "Couldn't confirm the last save. Reload the page to see what was saved."
const STILL_LOADING_MESSAGE = 'Your data is still loading. Please wait a moment.'
const NOT_READY_MESSAGE = 'Reload the page to continue.'
const SAVE_IN_FLIGHT_MESSAGE =
  'Another save is in progress. Please wait a moment.'
const PERMISSION_DENIED_CONFLICT_MESSAGE =
  "Couldn't save your change. If this page is open in another tab, reload and try again."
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

function buildHistory(fields) {
  return Object.freeze({
    status: fields.status,
    logsByDate: fields.logsByDate,
    invalid: fields.invalid,
    loadError: fields.loadError,
    slowLoad: fields.slowLoad,
  })
}

function buildSnapshot(fields) {
  return Object.freeze({
    history: fields.history,
    isSaving: fields.isSaving,
    status: fields.status,
    unconfirmedMessage: fields.unconfirmedMessage,
  })
}

function buildLogsByDateMap(logs) {
  const grouped = {}
  for (const log of logs) {
    if (
      !log ||
      typeof log.date !== 'string' ||
      typeof log.habitId !== 'string'
    ) {
      continue
    }
    if (!Object.hasOwn(grouped, log.date)) {
      grouped[log.date] = {}
    }
    grouped[log.date][log.habitId] = log
  }

  const frozenDates = {}
  for (const dateKey of Object.keys(grouped)) {
    frozenDates[dateKey] = Object.freeze(grouped[dateKey])
  }
  return Object.freeze(frozenDates)
}

/**
 * Select the full history state object from a dailyLogs controller snapshot.
 */
export function selectHistory(state) {
  if (state && state.history && typeof state.history === 'object') {
    return state.history
  }
  return IDLE_HISTORY
}

/**
 * Select the cached `{ [habitId]: log }` map for `dateKey`, or a single shared
 * frozen empty map when that date has no stored logs.
 */
export function selectDateLogs(state, dateKey) {
  const history = selectHistory(state)
  if (
    history.logsByDate &&
    typeof dateKey === 'string' &&
    Object.hasOwn(history.logsByDate, dateKey)
  ) {
    return history.logsByDate[dateKey]
  }
  return EMPTY_LOGS_BY_HABIT
}

/**
 * Derive the page-facing per-date view state from the shared session history
 * without triggering network reads. Maps `'idle'` to `'loading'`.
 */
export function selectDateViewState(state, dateKey) {
  const history = selectHistory(state)
  return {
    status: history.status === 'idle' ? 'loading' : history.status,
    logsByHabitId: selectDateLogs(state, dateKey),
    invalid: history.invalid,
    loadError: history.loadError,
    slowLoad: history.slowLoad,
  }
}

/**
 * Create a framework-free controller that loads the entire `dailyLogs` collection
 * once per session into one shared cache and persists single-flight updates.
 */
export function createDailyLogsController({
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
    typeof service.loadAllDailyLogs !== 'function' ||
    typeof service.saveDailyLog !== 'function'
  ) {
    throw new Error(
      'createDailyLogsController requires a service with loadAllDailyLogs and saveDailyLog.',
    )
  }

  let state = buildSnapshot({
    history: IDLE_HISTORY,
    isSaving: false,
    status: 'active',
    unconfirmedMessage: null,
  })

  const listeners = new Set()
  const pendingStopHandlers = new Set()

  let active = false
  let disposed = false
  let sessionId = 0
  let historyGeneration = 0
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
      history: 'history' in patch ? patch.history : state.history,
      isSaving: 'isSaving' in patch ? patch.isSaving : state.isSaving,
      status: 'status' in patch ? patch.status : state.status,
      unconfirmedMessage:
        'unconfirmedMessage' in patch
          ? patch.unconfirmedMessage
          : state.unconfirmedMessage,
    }

    const unchanged =
      nextFields.history === state.history &&
      nextFields.isSaving === state.isSaving &&
      nextFields.status === state.status &&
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

  function isCurrentHistoryLoad(targetSession, targetGeneration) {
    return (
      !disposed &&
      active &&
      targetSession === sessionId &&
      targetGeneration === historyGeneration
    )
  }

  async function beginLoadHistory(extraTopPatch = {}) {
    historyGeneration += 1
    const currentGen = historyGeneration
    const currentSession = sessionId

    clearSlowLoadTimer()

    // Preserve previous logsByDate & invalid during reloads so there is no empty flash.
    updateState({
      ...extraTopPatch,
      history: buildHistory({
        status: 'loading',
        logsByDate: state.history.logsByDate,
        invalid: state.history.invalid,
        loadError: null,
        slowLoad: false,
      }),
    })

    slowLoadTimerId = timers.setTimeout(() => {
      slowLoadTimerId = null
      if (!isCurrentHistoryLoad(currentSession, currentGen)) {
        return
      }
      if (state.history.status === 'loading' && !state.history.slowLoad) {
        updateState({
          history: buildHistory({
            ...state.history,
            slowLoad: true,
          }),
        })
      }
    }, slowLoadMs)

    try {
      const result = await service.loadAllDailyLogs(uid)
      if (!isCurrentHistoryLoad(currentSession, currentGen)) {
        return
      }
      clearSlowLoadTimer()

      const logsArray = Array.isArray(result?.logs) ? result.logs : []
      const logsByDate = buildLogsByDateMap(logsArray)
      const invalid = Array.isArray(result?.invalid)
        ? Object.freeze(
            result.invalid.map((item) =>
              Object.freeze({ id: item.id, reason: item.reason }),
            ),
          )
        : EMPTY_LIST

      updateState({
        history: buildHistory({
          status: 'ready',
          logsByDate,
          invalid,
          loadError: null,
          slowLoad: false,
        }),
      })
    } catch (error) {
      if (!isCurrentHistoryLoad(currentSession, currentGen)) {
        return
      }
      clearSlowLoadTimer()

      updateState({
        history: buildHistory({
          status: 'loadError',
          logsByDate: state.history.logsByDate,
          invalid: state.history.invalid,
          loadError: mapFirestoreError(error, { action: 'load' }).message,
          slowLoad: false,
        }),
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

    if (state.status !== 'active' || state.unconfirmedMessage !== null) {
      updateState({ status: 'active', unconfirmedMessage: null })
    }

    if (
      state.history.status !== 'loading' &&
      state.history.status !== 'ready'
    ) {
      beginLoadHistory()
    }
  }

  function retry() {
    if (disposed || !active) {
      return
    }

    if (state.history.status !== 'loadError') {
      return
    }

    beginLoadHistory()
  }

  function stop() {
    disposed = true
    active = false
    sessionId += 1
    historyGeneration += 1
    saveGeneration += 1
    inFlightSave = false

    clearSlowLoadTimer()
    clearSaveTimer()

    updateState({
      history: IDLE_HISTORY,
      isSaving: false,
      status: 'active',
      unconfirmedMessage: null,
    })

    for (const resolveStop of [...pendingStopHandlers]) {
      resolveStop()
    }
    pendingStopHandlers.clear()
  }

  async function saveLog({ habit, dateKey, input } = {}) {
    if (disposed || !active) {
      return { ok: false, errors: { form: NOT_READY_MESSAGE } }
    }

    if (state.status === 'unconfirmed') {
      return {
        ok: false,
        errors: { form: state.unconfirmedMessage ?? UNCONFIRMED_SAVE_MESSAGE },
      }
    }

    if (state.history.status === 'idle' || state.history.status === 'loading') {
      return { ok: false, errors: { form: STILL_LOADING_MESSAGE } }
    }

    if (state.history.status !== 'ready') {
      return { ok: false, errors: { form: NOT_READY_MESSAGE } }
    }

    if (inFlightSave) {
      return { ok: false, errors: { form: SAVE_IN_FLIGHT_MESSAGE } }
    }

    const existingDateLogs = selectDateLogs(state, dateKey)
    const existingLog =
      habit &&
      typeof habit.id === 'string' &&
      Object.hasOwn(existingDateLogs, habit.id)
        ? existingDateLogs[habit.id]
        : null

    let domainResult
    try {
      domainResult = applySaveDailyLog(
        {
          habit,
          dateKey,
          existingLog,
          input,
        },
        {
          todayKey: getTodayKey(),
          now: getNow(),
        },
      )
    } catch {
      return { ok: false, errors: { form: GENERIC_SAVE_FAILURE_MESSAGE } }
    }

    if (!domainResult.ok) {
      return { ok: false, errors: domainResult.errors }
    }

    if (!domainResult.changed) {
      return { ok: true, log: domainResult.log, changed: false }
    }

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
      .then(() => service.saveDailyLog(uid, domainResult.log))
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
      const latestDateLogs = selectDateLogs(state, dateKey)
      const nextDateLogs = Object.freeze({
        ...latestDateLogs,
        [domainResult.log.habitId]: domainResult.log,
      })
      const nextLogsByDate = Object.freeze({
        ...state.history.logsByDate,
        [dateKey]: nextDateLogs,
      })

      updateState({
        history: buildHistory({
          ...state.history,
          logsByDate: nextLogsByDate,
        }),
        isSaving: false,
      })

      return { ok: true, log: domainResult.log, changed: true }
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
      beginLoadHistory({ isSaving: false })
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
    stop,
    getState,
    subscribe,
    retry,
    saveLog,
  }
}
