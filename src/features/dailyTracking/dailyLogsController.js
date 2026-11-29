import {
  isAmbiguousFirestoreError,
  mapFirestoreError,
  SAVE_TIMEOUT_ERROR_CODE,
} from '../../services/firebase/firestoreErrors.js'
import { DEFAULT_TIME_ZONE, getLocalDateKey, parseDateKey } from '../../utils/date.js'
import { saveDailyLog as applySaveDailyLog } from './dailyLogOperations.js'

const EMPTY_DATES = Object.freeze({})
const EMPTY_LOGS_BY_HABIT = Object.freeze({})
const EMPTY_LIST = Object.freeze([])

const SYNTHETIC_LOADING_DATE_STATE = Object.freeze({
  status: 'loading',
  logsByHabitId: EMPTY_LOGS_BY_HABIT,
  invalid: EMPTY_LIST,
  loadError: null,
  slowLoad: false,
})

const UNCONFIRMED_SAVE_MESSAGE =
  "Couldn't confirm the last save. Reload the page to see what was saved."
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

function buildDateEntry(fields) {
  return Object.freeze({
    status: fields.status,
    logsByHabitId: fields.logsByHabitId,
    invalid: fields.invalid,
    loadError: fields.loadError,
    slowLoad: fields.slowLoad,
  })
}

function buildSnapshot(fields) {
  return Object.freeze({
    dates: fields.dates,
    isSaving: fields.isSaving,
    status: fields.status,
    unconfirmedMessage: fields.unconfirmedMessage,
  })
}

/**
 * Select the cached state for dateKey, or a shared frozen loading placeholder
 * when that date has not been requested yet.
 */
export function selectDateState(state, dateKey) {
  if (
    state &&
    state.dates &&
    typeof dateKey === 'string' &&
    Object.hasOwn(state.dates, dateKey)
  ) {
    return state.dates[dateKey]
  }
  return SYNTHETIC_LOADING_DATE_STATE
}

/**
 * Create a framework-free controller for loading and caching daily logs per dateKey
 * and persisting single-flight writes with immutable useSyncExternalStore snapshots.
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
    typeof service.loadDailyLogs !== 'function' ||
    typeof service.saveDailyLog !== 'function'
  ) {
    throw new Error(
      'createDailyLogsController requires a service with loadDailyLogs and saveDailyLog.',
    )
  }

  let state = buildSnapshot({
    dates: EMPTY_DATES,
    isSaving: false,
    status: 'active',
    unconfirmedMessage: null,
  })

  const listeners = new Set()
  const queuedDates = new Set()
  const perDateLoadGenerations = new Map()
  const slowLoadTimersByDate = new Map()
  const pendingStopHandlers = new Set()

  let active = false
  let disposed = false
  let sessionId = 0
  let saveGeneration = 0
  let inFlightSave = false
  let activeSaveTimerId = null

  function notify() {
    for (const listener of [...listeners]) {
      listener()
    }
  }

  function updateState(patch) {
    const nextFields = {
      dates: 'dates' in patch ? patch.dates : state.dates,
      isSaving: 'isSaving' in patch ? patch.isSaving : state.isSaving,
      status: 'status' in patch ? patch.status : state.status,
      unconfirmedMessage:
        'unconfirmedMessage' in patch
          ? patch.unconfirmedMessage
          : state.unconfirmedMessage,
    }

    const unchanged =
      nextFields.dates === state.dates &&
      nextFields.isSaving === state.isSaving &&
      nextFields.status === state.status &&
      nextFields.unconfirmedMessage === state.unconfirmedMessage

    if (unchanged) {
      return
    }

    state = buildSnapshot(nextFields)
    notify()
  }

  function updateDateEntry(dateKey, entry, topLevelPatch = {}) {
    const nextDates = Object.freeze({
      ...state.dates,
      [dateKey]: entry,
    })
    updateState({ ...topLevelPatch, dates: nextDates })
  }

  function clearSlowLoadTimerForDate(dateKey) {
    const existingTimerId = slowLoadTimersByDate.get(dateKey)
    if (existingTimerId !== undefined && existingTimerId !== null) {
      timers.clearTimeout(existingTimerId)
      slowLoadTimersByDate.delete(dateKey)
    }
  }

  function clearAllSlowLoadTimers() {
    for (const timerId of slowLoadTimersByDate.values()) {
      if (timerId !== undefined && timerId !== null) {
        timers.clearTimeout(timerId)
      }
    }
    slowLoadTimersByDate.clear()
  }

  function clearSaveTimer() {
    if (activeSaveTimerId !== null) {
      timers.clearTimeout(activeSaveTimerId)
      activeSaveTimerId = null
    }
  }

  function isCurrentDateLoad(dateKey, targetSession, targetGeneration) {
    return (
      !disposed &&
      active &&
      targetSession === sessionId &&
      perDateLoadGenerations.get(dateKey) === targetGeneration
    )
  }

  async function beginLoadDate(dateKey, extraTopPatch = {}) {
    const nextGen = (perDateLoadGenerations.get(dateKey) ?? 0) + 1
    perDateLoadGenerations.set(dateKey, nextGen)
    const currentSession = sessionId

    clearSlowLoadTimerForDate(dateKey)

    updateDateEntry(
      dateKey,
      buildDateEntry({
        status: 'loading',
        logsByHabitId: EMPTY_LOGS_BY_HABIT,
        invalid: EMPTY_LIST,
        loadError: null,
        slowLoad: false,
      }),
      extraTopPatch,
    )

    const timerId = timers.setTimeout(() => {
      slowLoadTimersByDate.delete(dateKey)
      if (!isCurrentDateLoad(dateKey, currentSession, nextGen)) {
        return
      }
      const existing = state.dates[dateKey]
      if (existing && existing.status === 'loading' && !existing.slowLoad) {
        updateDateEntry(
          dateKey,
          buildDateEntry({
            ...existing,
            slowLoad: true,
          }),
        )
      }
    }, slowLoadMs)
    slowLoadTimersByDate.set(dateKey, timerId)

    try {
      const result = await service.loadDailyLogs(uid, dateKey)
      if (!isCurrentDateLoad(dateKey, currentSession, nextGen)) {
        return
      }
      clearSlowLoadTimerForDate(dateKey)

      const logsArray = Array.isArray(result?.logs) ? result.logs : []
      const logsByHabitIdMap = {}
      for (const log of logsArray) {
        if (log && typeof log.habitId === 'string') {
          logsByHabitIdMap[log.habitId] = log
        }
      }

      const invalid = Array.isArray(result?.invalid)
        ? Object.freeze(
            result.invalid.map((item) =>
              Object.freeze({ id: item.id, reason: item.reason }),
            ),
          )
        : EMPTY_LIST

      updateDateEntry(
        dateKey,
        buildDateEntry({
          status: 'ready',
          logsByHabitId: Object.freeze(logsByHabitIdMap),
          invalid,
          loadError: null,
          slowLoad: false,
        }),
      )
    } catch (error) {
      if (!isCurrentDateLoad(dateKey, currentSession, nextGen)) {
        return
      }
      clearSlowLoadTimerForDate(dateKey)

      updateDateEntry(
        dateKey,
        buildDateEntry({
          status: 'loadError',
          logsByHabitId: EMPTY_LOGS_BY_HABIT,
          invalid: EMPTY_LIST,
          loadError: mapFirestoreError(error, { action: 'load' }).message,
          slowLoad: false,
        }),
      )
    }
  }

  function loadDate(dateKey) {
    parseDateKey(dateKey)

    if (!active) {
      queuedDates.add(dateKey)
      return
    }

    const existing = state.dates[dateKey]
    if (
      existing &&
      (existing.status === 'loading' || existing.status === 'ready')
    ) {
      return
    }

    beginLoadDate(dateKey)
  }

  function retryDate(dateKey) {
    parseDateKey(dateKey)

    if (disposed || !active) {
      return
    }

    const existing = state.dates[dateKey]
    if (!existing || existing.status !== 'loadError') {
      return
    }

    beginLoadDate(dateKey)
  }

  function start() {
    if (active) {
      return
    }

    disposed = false
    active = true
    sessionId += 1
    inFlightSave = false

    const pendingDates = [...queuedDates]
    queuedDates.clear()

    if (state.status !== 'active' || state.unconfirmedMessage !== null) {
      updateState({ status: 'active', unconfirmedMessage: null })
    }

    for (const dateKey of pendingDates) {
      const existing = state.dates[dateKey]
      if (
        !existing ||
        (existing.status !== 'loading' && existing.status !== 'ready')
      ) {
        beginLoadDate(dateKey)
      }
    }
  }

  function stop() {
    disposed = true
    active = false
    sessionId += 1
    saveGeneration += 1
    inFlightSave = false

    queuedDates.clear()
    perDateLoadGenerations.clear()
    clearAllSlowLoadTimers()
    clearSaveTimer()

    updateState({
      dates: EMPTY_DATES,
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

    const dateEntry =
      typeof dateKey === 'string' && Object.hasOwn(state.dates, dateKey)
        ? state.dates[dateKey]
        : null

    if (!dateEntry || dateEntry.status !== 'ready') {
      return { ok: false, errors: { form: NOT_READY_MESSAGE } }
    }

    if (inFlightSave) {
      return { ok: false, errors: { form: SAVE_IN_FLIGHT_MESSAGE } }
    }

    const existingLog =
      habit && typeof habit.id === 'string' && Object.hasOwn(dateEntry.logsByHabitId, habit.id)
        ? dateEntry.logsByHabitId[habit.id]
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
      const latestEntry = state.dates[dateKey]
      const nextLogsMap = Object.freeze({
        ...(latestEntry?.logsByHabitId ?? EMPTY_LOGS_BY_HABIT),
        [domainResult.log.habitId]: domainResult.log,
      })

      updateDateEntry(
        dateKey,
        buildDateEntry({
          status: latestEntry?.status ?? 'ready',
          logsByHabitId: nextLogsMap,
          invalid: latestEntry?.invalid ?? EMPTY_LIST,
          loadError: latestEntry?.loadError ?? null,
          slowLoad: latestEntry?.slowLoad ?? false,
        }),
        { isSaving: false },
      )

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
      beginLoadDate(dateKey, { isSaving: false })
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
    loadDate,
    retryDate,
    saveLog,
  }
}
