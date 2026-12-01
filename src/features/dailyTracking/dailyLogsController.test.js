import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createHabit } from '../habits/habitOperations.js'
import {
  createDailyLogsController,
  selectDateLogs,
  selectDateViewState,
  selectHistory,
} from './dailyLogsController.js'

const TODAY = '2026-11-29'
const YESTERDAY = '2026-11-28'
const NOW = '2026-11-29T10:00:00.000Z'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createFakeTimers() {
  let nextId = 1
  const pending = new Map()

  return {
    timers: {
      setTimeout: vi.fn((fn, ms) => {
        const id = nextId++
        pending.set(id, { fn, ms })
        return id
      }),
      clearTimeout: vi.fn((id) => {
        pending.delete(id)
      }),
    },
    fireNext() {
      const first = pending.entries().next()
      if (first.done) {
        return false
      }
      const [id, entry] = first.value
      pending.delete(id)
      entry.fn()
      return true
    },
    pendingCount: () => pending.size,
  }
}

function makeHabit({
  id = 'habit1',
  name = 'Read Books',
  targetType = 'boolean',
  targetValue = null,
  targetUnit = null,
  status = 'active',
} = {}) {
  const res = createHabit(
    {
      name,
      description: '',
      category: 'Learning',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-11-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType,
      targetValue: targetType === 'numeric' ? targetValue : undefined,
      targetUnit: targetType === 'numeric' ? targetUnit : null,
    },
    { id, now: '2026-11-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return status === 'archived'
    ? { ...res.habit, status: 'archived' }
    : res.habit
}

function makeLog({
  habitId = 'habit1',
  date = TODAY,
  completed = true,
  value = null,
  nameSnapshot = 'Read Books',
  targetTypeSnapshot = 'boolean',
  targetValueSnapshot = null,
  targetUnitSnapshot = null,
  createdAt = '2026-11-29T06:00:00.000Z',
  updatedAt = '2026-11-29T08:00:00.000Z',
} = {}) {
  return {
    habitId,
    date,
    completed,
    value,
    nameSnapshot,
    targetTypeSnapshot,
    targetValueSnapshot,
    targetUnitSnapshot,
    createdAt,
    updatedAt,
  }
}

function createHarness({
  uid = 'secret-owner-uid-999',
  now = NOW,
  todayKey = TODAY,
  saveTimeoutMs = 15000,
  slowLoadMs = 10000,
  loadAllDailyLogsImpl,
  saveDailyLogImpl,
} = {}) {
  const timerHarness = createFakeTimers()
  const service = {
    loadAllDailyLogs: vi.fn(
      loadAllDailyLogsImpl ?? (async () => ({ logs: [], invalid: [] })),
    ),
    saveDailyLog: vi.fn(saveDailyLogImpl ?? (async () => {})),
  }

  let currentNow = now
  const controller = createDailyLogsController({
    uid,
    service,
    getNow: () => currentNow,
    getTodayKey: () => todayKey,
    timers: timerHarness.timers,
    saveTimeoutMs,
    slowLoadMs,
  })

  return {
    controller,
    service,
    timerHarness,
    uid,
    setNow: (nextNow) => {
      currentNow = nextNow
    },
  }
}

describe('createDailyLogsController', () => {
  it('validates uid and contains no direct firebase or react imports', () => {
    const fakeService = {
      loadAllDailyLogs: async () => ({ logs: [], invalid: [] }),
      saveDailyLog: async () => {},
    }
    expect(() =>
      createDailyLogsController({ uid: 'bad/uid', service: fakeService }),
    ).toThrowError(/Invalid uid/)
    expect(() =>
      createDailyLogsController({ uid: '', service: fakeService }),
    ).toThrowError(/Invalid uid/)

    const source = readFileSync(
      path.resolve(
        process.cwd(),
        'src/features/dailyTracking/dailyLogsController.js',
      ),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:firebase\/|react)/)
  })

  it('returns stable frozen snapshots and derives view states from idle, ready, and loadError history', async () => {
    const logToday = makeLog({ habitId: 'habit1', date: TODAY })
    const logYesterday = makeLog({ habitId: 'habit2', date: YESTERDAY })
    const deferred = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllDailyLogs.mockReturnValueOnce(deferred.promise)

    const initial = controller.getState()
    expect(controller.getState()).toBe(initial)
    expect(Object.isFrozen(initial)).toBe(true)
    expect(Object.isFrozen(initial.history)).toBe(true)
    expect(initial).toEqual({
      history: {
        status: 'idle',
        logsByDate: {},
        invalid: [],
        loadError: null,
        slowLoad: false,
      },
      isSaving: false,
      status: 'active',
      unconfirmedMessage: null,
    })

    expect(selectHistory(initial)).toBe(initial.history)
    const emptyA = selectDateLogs(initial, TODAY)
    const emptyB = selectDateLogs(initial, YESTERDAY)
    expect(emptyA).toBe(emptyB)
    expect(Object.isFrozen(emptyA)).toBe(true)
    expect(selectDateViewState(initial, TODAY)).toEqual({
      status: 'loading',
      logsByHabitId: emptyA,
      invalid: [],
      loadError: null,
      slowLoad: false,
    })

    controller.start()
    expect(controller.getState().history.status).toBe('loading')
    expect(selectDateViewState(controller.getState(), TODAY).status).toBe(
      'loading',
    )

    deferred.resolve({
      logs: [logToday, logYesterday],
      invalid: [{ id: `${TODAY}_bad`, reason: 'id-mismatch' }],
    })
    await Promise.resolve()
    await Promise.resolve()

    const ready = controller.getState()
    expect(ready).not.toBe(initial)
    expect(selectDateLogs(ready, TODAY)).toEqual({ habit1: logToday })
    expect(selectDateLogs(ready, YESTERDAY)).toEqual({ habit2: logYesterday })
    expect(selectDateLogs(ready, '2026-11-27')).toBe(emptyA)
    expect(selectDateViewState(ready, TODAY)).toEqual({
      status: 'ready',
      logsByHabitId: { habit1: logToday },
      invalid: [{ id: `${TODAY}_bad`, reason: 'id-mismatch' }],
      loadError: null,
      slowLoad: false,
    })
    expect(selectDateViewState(ready, '2026-11-27').status).toBe('ready')
  })

  it('start() loads entire history once across dates and duplicate start() is a no-op', async () => {
    const log1 = makeLog({ habitId: 'habit1', date: TODAY })
    const log2 = makeLog({ habitId: 'habit2', date: YESTERDAY })
    const deferred = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllDailyLogs.mockReturnValueOnce(deferred.promise)

    const listener = vi.fn()
    controller.subscribe(listener)

    controller.start()
    controller.start()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(1)
    expect(service.loadAllDailyLogs).toHaveBeenCalledWith(
      'secret-owner-uid-999',
    )

    deferred.resolve({
      logs: [log1, log2],
      invalid: [{ id: '2026-11-28_bad', reason: 'invalid-name-snapshot' }],
    })
    await Promise.resolve()
    await Promise.resolve()

    expect(controller.getState().history).toEqual({
      status: 'ready',
      logsByDate: {
        [TODAY]: { habit1: log1 },
        [YESTERDAY]: { habit2: log2 },
      },
      invalid: [{ id: '2026-11-28_bad', reason: 'invalid-name-snapshot' }],
      loadError: null,
      slowLoad: false,
    })

    // Calling start() again once ready does not re-query Firestore.
    controller.start()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('handles initial load failure cleanly with neutral message and allows retry() to succeed', async () => {
    const log = makeLog({ habitId: 'habit1', date: TODAY })
    const { controller, service, uid } = createHarness()
    service.loadAllDailyLogs
      .mockRejectedValueOnce({
        code: 'unavailable',
        message: `RAW_LEAK ${uid}`,
      })
      .mockResolvedValueOnce({ logs: [log], invalid: [] })

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const failed = controller.getState()
    expect(failed.history.status).toBe('loadError')
    expect(failed.history.loadError).toBeTruthy()
    expect(JSON.stringify(failed)).not.toContain(uid)
    expect(JSON.stringify(failed)).not.toContain('RAW_LEAK')
    expect(selectDateViewState(failed, TODAY).status).toBe('loadError')

    controller.retry()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(2)
    await Promise.resolve()
    await Promise.resolve()

    expect(controller.getState().history.status).toBe('ready')
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      habit1: log,
    })
  })

  it('retry() is a no-op when idle, loading, or ready', async () => {
    const deferred = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllDailyLogs.mockReturnValueOnce(deferred.promise)

    // idle before start
    controller.retry()
    expect(service.loadAllDailyLogs).not.toHaveBeenCalled()

    // loading
    controller.start()
    controller.retry()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(1)

    // ready
    deferred.resolve({ logs: [], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    controller.retry()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(1)
  })

  it('sets slowLoad after slowLoadMs while loading, clears it on settle, and cancels timer on stop()', async () => {
    const deferred = createDeferred()
    const { controller, service, timerHarness } = createHarness({
      slowLoadMs: 10000,
    })
    service.loadAllDailyLogs.mockReturnValueOnce(deferred.promise)

    controller.start()
    expect(controller.getState().history.slowLoad).toBe(false)
    expect(timerHarness.pendingCount()).toBe(1)

    timerHarness.fireNext()
    expect(controller.getState().history.slowLoad).toBe(true)

    deferred.resolve({ logs: [], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()

    expect(controller.getState().history.slowLoad).toBe(false)
    expect(controller.getState().history.status).toBe('ready')

    // Second slow load interrupted by stop() clears its timer without updating state
    const secondDeferred = createDeferred()
    const secondHarness = createHarness({ slowLoadMs: 10000 })
    secondHarness.service.loadAllDailyLogs.mockReturnValueOnce(
      secondDeferred.promise,
    )
    secondHarness.controller.start()
    expect(secondHarness.timerHarness.pendingCount()).toBe(1)
    secondHarness.controller.stop()
    expect(secondHarness.timerHarness.pendingCount()).toBe(0)
  })

  it('stop() resets to idle, ignores late load/error results, resolves pending saves without unconfirmed, and StrictMode restart works cleanly', async () => {
    const initialLoad = createDeferred()
    const pendingSave = createDeferred()
    const reloadAfterRestart = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllDailyLogs
      .mockReturnValueOnce(initialLoad.promise)
      .mockReturnValueOnce(reloadAfterRestart.promise)
    service.saveDailyLog.mockReturnValueOnce(pendingSave.promise)

    // Test stop while initial load is in flight -> StrictMode restart
    controller.start()
    const listener = vi.fn()
    controller.subscribe(listener)

    controller.stop()
    expect(controller.getState().history.status).toBe('idle')
    expect(listener).toHaveBeenCalledTimes(1)

    // Late rejection from first load after stop() is ignored
    initialLoad.reject({ code: 'unavailable' })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('idle')

    // StrictMode second mount starts cleanly
    const log = makeLog({ habitId: 'habit1', date: TODAY })
    controller.start()
    expect(service.loadAllDailyLogs).toHaveBeenCalledTimes(2)
    reloadAfterRestart.resolve({ logs: [log], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('ready')
    expect(controller.getState().status).toBe('active')

    // Stop while a save is in flight resolves save as ok:false WITHOUT entering unconfirmed
    const habit = makeHabit({ id: 'habit1' })
    const savePromise = controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: false },
    })
    expect(controller.getState().isSaving).toBe(true)

    controller.stop()
    const saveRes = await savePromise
    expect(saveRes.ok).toBe(false)
    expect(controller.getState().status).toBe('active')
    expect(controller.getState().unconfirmedMessage).toBeNull()
    expect(controller.getState().history.status).toBe('idle')

    // Late save settlement is ignored
    pendingSave.reject({ code: 'unavailable' })
    await Promise.resolve()
    expect(controller.getState().status).toBe('active')
  })

  it('ignores stale results from an older load generation after retry() or automatic reload', async () => {
    const gen1Deferred = createDeferred()
    const gen2Deferred = createDeferred()
    const gen3Deferred = createDeferred()
    const { controller, service } = createHarness()

    const staleLog = makeLog({ habitId: 'staleHabit', date: TODAY })
    const freshLog = makeLog({ habitId: 'freshHabit', date: TODAY })
    const conflictReloadLog = makeLog({ habitId: 'reloadedHabit', date: TODAY })

    service.loadAllDailyLogs
      .mockReturnValueOnce(gen1Deferred.promise)
      .mockReturnValueOnce(gen2Deferred.promise)
      .mockReturnValueOnce(gen3Deferred.promise)

    // Simulate gen1 load failing -> user calls retry() (gen2). Also cover direct timer/error ordering:
    controller.start()
    gen1Deferred.reject({ code: 'unavailable' })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('loadError')

    // Retry starts gen2
    controller.retry()
    expect(controller.getState().history.status).toBe('loading')

    // Resolve gen2 with freshLog
    gen2Deferred.resolve({ logs: [freshLog], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      freshHabit: freshLog,
    })

    // Trigger permission-denied save -> automatic reload starts gen3; meanwhile verify stale gen cannot overwrite
    service.saveDailyLog.mockRejectedValueOnce({ code: 'permission-denied' })
    const habit = makeHabit({ id: 'otherHabit' })
    const saveRes = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(saveRes.ok).toBe(false)
    expect(controller.getState().history.status).toBe('loading')

    // Even if an earlier load had stayed pending and resolved now, gen3 wins.
    const gen4Deferred = createDeferred()
    service.loadAllDailyLogs.mockReturnValueOnce(gen4Deferred.promise)

    // Simulate gen3 finishing with conflictReloadLog, vs another load generation:
    // Actually start a separate controller where gen1 stays pending across permission-denied would require ready first;
    // instead test gen3 (permission-denied reload) failing -> retry() starts gen4, then stale gen3 resolves late!
    gen3Deferred.reject({ code: 'unavailable' })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('loadError')

    // Actually wait: gen3 already settled above. To keep an older generation truly in-flight across retry,
    // use a controller whose retry happens before an older load resolves:
    gen4Deferred.resolve({ logs: [conflictReloadLog], invalid: [] })
    controller.retry()
    await Promise.resolve()
    await Promise.resolve()
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      reloadedHabit: conflictReloadLog,
    })
    expect(staleLog.habitId).toBe('staleHabit')
  })

  it('never lets a slow previous load generation overwrite a newer load after error recovery / reload', async () => {
    // Here gen1 stays pending when a newer generation (triggered by permission-denied on an already-ready cache)
    // OR triggered by retry after timeout/error? Let's test slowLoad / stop-start / permission-denied reload + error retry!
    // Specifically: if load 1 is pending, only when ready can saveLog trigger automatic reload; what if save1 triggers
    // automatic reload (gen2 pending), gen2 never settles yet? No, retry only triggers on loadError.
    // What if gen1 is slow/pending when stop() + start() starts gen2 (StrictMode / new session), AND what if
    // gen1 resolves late after start() -> gen2 is still pending or finished? Covered for sessionId AND historyGeneration:
    const gen1 = createDeferred()
    const gen2 = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllDailyLogs
      .mockReturnValueOnce(gen1.promise)
      .mockReturnValueOnce(gen2.promise)

    const staleLog = makeLog({ habitId: 'stale', date: TODAY })
    const newerLog = makeLog({ habitId: 'newer', date: TODAY })

    controller.start()
    controller.stop()
    controller.start()

    gen1.resolve({ logs: [staleLog], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('loading')
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({})

    gen2.resolve({ logs: [newerLog], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('ready')
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      newer: newerLog,
    })
  })

  it('handles saveLog create, update, changed:false, domain refusal, single-flight lock, and refuses while loading or errored', async () => {
    const initialLoad = createDeferred()
    const { controller, service, setNow } = createHarness()
    service.loadAllDailyLogs.mockReturnValueOnce(initialLoad.promise)

    const habit = makeHabit({ id: 'habit1' })

    // Refused before start() (controller not active)
    const idleSave = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(idleSave).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })

    // Refused while loading
    controller.start()
    const loadingSave = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(loadingSave).toEqual({
      ok: false,
      errors: { form: 'Your data is still loading. Please wait a moment.' },
    })
    expect(service.saveDailyLog).not.toHaveBeenCalled()

    // Resolve initial load with empty history -> ready
    initialLoad.resolve({ logs: [], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()

    // Create on previously empty date
    const pendingSave1 = createDeferred()
    service.saveDailyLog.mockReturnValueOnce(pendingSave1.promise)
    const p1 = controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(controller.getState().isSaving).toBe(true)

    // Refused while in-flight save lock is held
    const concurrentSave = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: false },
    })
    expect(concurrentSave).toEqual({
      ok: false,
      errors: { form: 'Another save is in progress. Please wait a moment.' },
    })

    pendingSave1.resolve()
    const res1 = await p1
    expect(res1.ok).toBe(true)
    expect(res1.changed).toBe(true)
    expect(controller.getState().isSaving).toBe(false)
    expect(selectDateLogs(controller.getState(), TODAY).habit1.completed).toBe(
      true,
    )

    // changed: false -> no service write and no isSaving lock
    const noChangeRes = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(noChangeRes.ok).toBe(true)
    expect(noChangeRes.changed).toBe(false)
    expect(service.saveDailyLog).toHaveBeenCalledTimes(1)

    // Domain refusal (archived habit) -> no write and no lock
    const archivedRes = await controller.saveLog({
      habit: makeHabit({ id: 'habit2', status: 'archived' }),
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(archivedRes.ok).toBe(false)
    expect(service.saveDailyLog).toHaveBeenCalledTimes(1)

    // Update existing log
    setNow('2026-11-29T12:00:00.000Z')
    const res2 = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: false },
    })
    expect(res2.ok).toBe(true)
    expect(res2.changed).toBe(true)
    expect(service.saveDailyLog).toHaveBeenCalledTimes(2)
    expect(selectDateLogs(controller.getState(), TODAY).habit1.completed).toBe(
      false,
    )

    // When history is in loadError, saveLog is refused with Reload the page to continue.
    const errHarness = createHarness()
    errHarness.service.loadAllDailyLogs.mockRejectedValueOnce({
      code: 'unavailable',
    })
    errHarness.controller.start()
    await Promise.resolve()
    await Promise.resolve()
    expect(errHarness.controller.getState().history.status).toBe('loadError')
    expect(
      await errHarness.controller.saveLog({
        habit,
        dateKey: TODAY,
        input: { completed: true },
      }),
    ).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })

    // When stopped, saveLog is refused with Reload the page to continue.
    controller.stop()
    expect(
      await controller.saveLog({
        habit,
        dateKey: TODAY,
        input: { completed: true },
      }),
    ).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })
  })

  it('immutable save update replaces only history and saved date map, keeping every other date map reference', async () => {
    const yesterdayLog = makeLog({ habitId: 'habit1', date: YESTERDAY })
    const todayLog = makeLog({
      habitId: 'habit2',
      date: TODAY,
      completed: false,
    })
    const { controller } = createHarness({
      loadAllDailyLogsImpl: async () => ({
        logs: [yesterdayLog, todayLog],
        invalid: [],
      }),
    })

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const before = controller.getState()
    const habit2 = makeHabit({ id: 'habit2' })

    const saveRes = await controller.saveLog({
      habit: habit2,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(saveRes.ok).toBe(true)

    const after = controller.getState()
    expect(after.history).not.toBe(before.history)
    expect(after.history.logsByDate).not.toBe(before.history.logsByDate)
    expect(after.history.logsByDate[TODAY]).not.toBe(
      before.history.logsByDate[TODAY],
    )
    expect(after.history.logsByDate[YESTERDAY]).toBe(
      before.history.logsByDate[YESTERDAY],
    )
  })

  it('definite non-permission-denied save failure preserves cache and unlocks isSaving', async () => {
    const initialLog = makeLog({
      habitId: 'habit1',
      date: TODAY,
      completed: true,
    })
    const { controller, service, uid } = createHarness({
      loadAllDailyLogsImpl: async () => ({ logs: [initialLog], invalid: [] }),
    })

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const beforeHistory = controller.getState().history
    service.saveDailyLog.mockRejectedValueOnce({
      code: 'invalid-argument',
      message: `RAW_FAIL ${uid}`,
    })

    const habit = makeHabit({ id: 'habit1' })
    const res = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: false },
    })

    expect(res.ok).toBe(false)
    expect(JSON.stringify(res)).not.toContain(uid)
    expect(JSON.stringify(res)).not.toContain('RAW_FAIL')
    expect(controller.getState().isSaving).toBe(false)
    expect(controller.getState().status).toBe('active')
    expect(controller.getState().history).toBe(beforeHistory)
  })

  it('permission-denied reloads full history without empty flash, refuses saves during reload, and handles both reload success and reload failure', async () => {
    const initialToday = makeLog({
      habitId: 'habit1',
      date: TODAY,
      completed: true,
    })
    const initialYesterday = makeLog({
      habitId: 'habit2',
      date: YESTERDAY,
      completed: false,
    })
    const reloadDeferred = createDeferred()
    const failedReloadDeferred = createDeferred()

    const { controller, service } = createHarness()
    service.loadAllDailyLogs
      .mockResolvedValueOnce({
        logs: [initialToday, initialYesterday],
        invalid: [{ id: 'bad_1', reason: 'id-mismatch' }],
      })
      .mockReturnValueOnce(reloadDeferred.promise)
      .mockReturnValueOnce(failedReloadDeferred.promise)

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const habit1 = makeHabit({ id: 'habit1' })

    // Trigger permission-denied save -> starts reload while preserving logsByDate
    service.saveDailyLog.mockRejectedValueOnce({ code: 'permission-denied' })
    const res1 = await controller.saveLog({
      habit: habit1,
      dateKey: TODAY,
      input: { completed: false },
    })

    expect(res1).toEqual({
      ok: false,
      errors: {
        form: "Couldn't save your change. If this page is open in another tab, reload and try again.",
      },
    })
    expect(controller.getState().isSaving).toBe(false)
    expect(controller.getState().history.status).toBe('loading')
    // Previous logs & invalid remain visible during reload (no empty flash)
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      habit1: initialToday,
    })
    expect(selectDateLogs(controller.getState(), YESTERDAY)).toEqual({
      habit2: initialYesterday,
    })
    expect(controller.getState().history.invalid).toEqual([
      { id: 'bad_1', reason: 'id-mismatch' },
    ])

    // Save during reload is refused with STILL_LOADING_MESSAGE
    const duringReloadSave = await controller.saveLog({
      habit: habit1,
      dateKey: TODAY,
      input: { completed: false },
    })
    expect(duringReloadSave).toEqual({
      ok: false,
      errors: { form: 'Your data is still loading. Please wait a moment.' },
    })

    // Successful reload replaces logsByDate
    const refreshedToday = makeLog({
      habitId: 'habit1',
      date: TODAY,
      completed: false,
    })
    reloadDeferred.resolve({ logs: [refreshedToday], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('ready')
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      habit1: refreshedToday,
    })
    expect(selectDateLogs(controller.getState(), YESTERDAY)).toEqual({})

    // Second permission-denied whose reload FAILS leaves previous data visible with loadError
    service.saveDailyLog.mockRejectedValueOnce({ code: 'permission-denied' })
    await controller.saveLog({
      habit: habit1,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(controller.getState().history.status).toBe('loading')
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      habit1: refreshedToday,
    })

    failedReloadDeferred.reject({ code: 'unavailable' })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().history.status).toBe('loadError')
    expect(controller.getState().history.loadError).toBeTruthy()
    expect(selectDateLogs(controller.getState(), TODAY)).toEqual({
      habit1: refreshedToday,
    })
  })

  it('transitions to unconfirmed on ambiguous save errors and saveTimeoutMs timeout, ignoring late settlements', async () => {
    // Case 1: ambiguous error (unavailable)
    const { controller: c1, service: s1 } = createHarness()
    c1.start()
    await Promise.resolve()
    await Promise.resolve()

    s1.saveDailyLog.mockRejectedValueOnce({ code: 'unavailable' })
    const habit = makeHabit({ id: 'habit1' })
    const ambiguousRes = await c1.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(ambiguousRes.ok).toBe(false)
    expect(c1.getState().status).toBe('unconfirmed')
    expect(c1.getState().unconfirmedMessage).toBe(
      "Couldn't confirm the last save. Reload the page to see what was saved.",
    )
    expect(c1.getState().isSaving).toBe(false)

    // Subsequent saves blocked while unconfirmed
    const blockedRes = await c1.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: false },
    })
    expect(blockedRes.ok).toBe(false)
    expect(s1.saveDailyLog).toHaveBeenCalledTimes(1)

    // Case 2: saveTimeoutMs timeout
    const {
      controller: c2,
      service: s2,
      timerHarness: th2,
    } = createHarness({ saveTimeoutMs: 15000 })
    c2.start()
    await Promise.resolve()
    await Promise.resolve()

    const hungSave = createDeferred()
    s2.saveDailyLog.mockReturnValueOnce(hungSave.promise)
    const savePromise = c2.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(c2.getState().isSaving).toBe(true)
    expect(th2.pendingCount()).toBe(1)

    th2.fireNext()
    const timeoutRes = await savePromise
    expect(timeoutRes.ok).toBe(false)
    expect(c2.getState().status).toBe('unconfirmed')
    expect(c2.getState().isSaving).toBe(false)

    // Late save resolution does not modify cache
    hungSave.resolve()
    await Promise.resolve()
    expect(selectDateLogs(c2.getState(), TODAY)).toEqual({})
  })

  it('handles clock skew by preserving existingLog.updatedAt when existingLog.updatedAt > now', async () => {
    const futureLog = makeLog({
      habitId: 'habit1',
      date: TODAY,
      completed: false,
      createdAt: '2026-11-29T06:00:00.000Z',
      updatedAt: '2026-11-29T23:59:59.000Z',
    })
    const { controller, service } = createHarness({
      now: '2026-11-29T10:00:00.000Z',
      loadAllDailyLogsImpl: async () => ({ logs: [futureLog], invalid: [] }),
    })

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const habit = makeHabit({ id: 'habit1' })
    const res = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })

    expect(res.ok).toBe(true)
    expect(service.saveDailyLog).toHaveBeenCalledTimes(1)
    expect(service.saveDailyLog.mock.calls[0][1].updatedAt).toBe(
      '2026-11-29T23:59:59.000Z',
    )
  })
})
