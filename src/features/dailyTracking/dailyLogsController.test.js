import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createHabit } from '../habits/habitOperations.js'
import {
  createDailyLogsController,
  selectDateState,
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
  return status === 'archived' ? { ...res.habit, status: 'archived' } : res.habit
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
  loadDailyLogsImpl,
  saveDailyLogImpl,
} = {}) {
  const timerHarness = createFakeTimers()
  const service = {
    loadDailyLogs: vi.fn(
      loadDailyLogsImpl ?? (async () => ({ logs: [], invalid: [] })),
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
      loadDailyLogs: async () => ({ logs: [], invalid: [] }),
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

  it('returns stable frozen snapshots and synthetic loading state for unrequested dates', async () => {
    const log1 = makeLog({ habitId: 'habit1' })
    const deferred = createDeferred()
    const { controller, service } = createHarness()
    service.loadDailyLogs.mockReturnValueOnce(deferred.promise)

    const initial = controller.getState()
    expect(initial).toEqual({
      dates: {},
      isSaving: false,
      status: 'active',
      unconfirmedMessage: null,
    })
    expect(Object.isFrozen(initial)).toBe(true)
    expect(controller.getState()).toBe(initial)

    const unrequestedA = selectDateState(initial, TODAY)
    const unrequestedB = selectDateState(initial, YESTERDAY)
    expect(unrequestedA.status).toBe('loading')
    expect(unrequestedA).toBe(unrequestedB)
    expect(Object.isFrozen(unrequestedA)).toBe(true)

    controller.start()
    controller.loadDate(TODAY)
    const loadingSnapshot = controller.getState()
    expect(loadingSnapshot).not.toBe(initial)
    expect(loadingSnapshot.dates[TODAY].status).toBe('loading')
    expect(controller.getState()).toBe(loadingSnapshot)

    deferred.resolve({
      logs: [log1],
      invalid: [{ id: '2026-11-29_bad', reason: 'invalid-date', leaked: 'SECRET' }],
    })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    const readySnapshot = controller.getState()
    expect(readySnapshot).not.toBe(loadingSnapshot)
    expect(controller.getState()).toBe(readySnapshot)

    const dateState = selectDateState(readySnapshot, TODAY)
    expect(dateState.logsByHabitId).toEqual({ habit1: log1 })
    expect(dateState.invalid).toEqual([
      { id: '2026-11-29_bad', reason: 'invalid-date' },
    ])
    expect(JSON.stringify(dateState.invalid)).not.toContain('SECRET')
  })

  it('queues loadDate called before start(), flushes on start(), and ignores duplicate start() or loadDate()', async () => {
    const { controller, service } = createHarness()

    controller.loadDate(TODAY)
    controller.loadDate(TODAY)
    expect(service.loadDailyLogs).not.toHaveBeenCalled()

    controller.start()
    controller.start()
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })
    expect(service.loadDailyLogs).toHaveBeenCalledTimes(1)
    expect(service.loadDailyLogs).toHaveBeenCalledWith(
      'secret-owner-uid-999',
      TODAY,
    )

    // Calling loadDate when already ready is a no-op
    controller.loadDate(TODAY)
    expect(service.loadDailyLogs).toHaveBeenCalledTimes(1)

    // Calling loadDate while already loading is also a no-op
    const deferred = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(deferred.promise)
    controller.loadDate(YESTERDAY)
    controller.loadDate(YESTERDAY)
    expect(service.loadDailyLogs).toHaveBeenCalledTimes(2)
    expect(() => controller.loadDate('2026-02-29')).toThrow()
  })

  it('sets slowLoad after slowLoadMs while loading and clears it when load finishes', async () => {
    const deferred = createDeferred()
    const { controller, service, timerHarness } = createHarness({
      slowLoadMs: 10000,
    })
    service.loadDailyLogs.mockReturnValueOnce(deferred.promise)

    controller.start()
    controller.loadDate(TODAY)
    expect(selectDateState(controller.getState(), TODAY).slowLoad).toBe(false)
    expect(timerHarness.pendingCount()).toBe(1)

    timerHarness.fireNext()
    expect(selectDateState(controller.getState(), TODAY).slowLoad).toBe(true)

    deferred.resolve({ logs: [], invalid: [] })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    expect(selectDateState(controller.getState(), TODAY).slowLoad).toBe(false)
    expect(timerHarness.pendingCount()).toBe(0)
  })

  it('sets neutral loadError without uid/raw error, retries only from loadError with new generation & timer, and ignores stale results', async () => {
    const { controller, service, timerHarness, uid } = createHarness()
    const rawDetail = `INTERNAL_ERR_${uid}_SECRET`

    service.loadDailyLogs.mockRejectedValueOnce({
      code: 'unavailable',
      message: rawDetail,
    })

    controller.start()
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('loadError')
    })

    const errDateState = selectDateState(controller.getState(), TODAY)
    expect(errDateState.loadError).toBe(
      "Couldn't load your habits right now. Check your connection and try again.",
    )
    expect(errDateState.loadError).not.toContain(uid)
    expect(errDateState.loadError).not.toContain(rawDetail)

    // Retry starts a fresh generation and slow-load timer, clearing slowLoad on subsequent retry
    const gen1Deferred = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(gen1Deferred.promise)
    controller.retryDate(TODAY)
    expect(selectDateState(controller.getState(), TODAY).status).toBe('loading')
    expect(timerHarness.pendingCount()).toBe(1)

    timerHarness.fireNext()
    expect(selectDateState(controller.getState(), TODAY).slowLoad).toBe(true)

    gen1Deferred.reject({ code: 'unavailable', message: 'fail' })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('loadError')
    })

    const gen2Deferred = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(gen2Deferred.promise)
    controller.retryDate(TODAY)
    expect(selectDateState(controller.getState(), TODAY).slowLoad).toBe(false)
    expect(timerHarness.pendingCount()).toBe(1)

    gen2Deferred.resolve({ logs: [makeLog({ habitId: 'habitFresh' })], invalid: [] })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })
    expect(service.loadDailyLogs).toHaveBeenCalledTimes(3)

    // retryDate when ready must be a no-op
    controller.retryDate(TODAY)
    expect(service.loadDailyLogs).toHaveBeenCalledTimes(3)
  })

  it('ignores older generation load result when a newer loadDate supersedes it after loadError', async () => {
    const { controller, service, timerHarness } = createHarness()
    service.loadDailyLogs.mockRejectedValueOnce({ code: 'unavailable' })
    controller.start()
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('loadError')
    })

    // First retry fails slowly? Wait: to get two overlapping loads cleanly on the same date, trigger permission-denied reload while an older load?
    // Even simpler: simulate an in-flight load before stop(), or use retryDate then stop() & start():
    const oldGen = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(oldGen.promise)
    controller.retryDate(TODAY)
    expect(timerHarness.pendingCount()).toBe(1)

    controller.stop()
    controller.start()
    const freshGen = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(freshGen.promise)
    controller.loadDate(TODAY)

    // Resolving oldGen now must NOT overwrite freshGen's loading state or timer
    oldGen.resolve({ logs: [makeLog({ habitId: 'staleHabit' })], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(selectDateState(controller.getState(), TODAY).status).toBe('loading')
    expect(timerHarness.pendingCount()).toBe(1)

    const freshLog = makeLog({ habitId: 'freshHabit' })
    freshGen.resolve({ logs: [freshLog], invalid: [] })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })
    expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({
      freshHabit: freshLog,
    })
  })

  it('stop() notifies subscribers once after resetting snapshot, returns stable snapshot, clears cache/queue, and keeps status active on restart', async () => {
    const { controller, service, timerHarness } = createHarness()
    const log1 = makeLog({ habitId: 'habit1' })
    service.loadDailyLogs.mockResolvedValueOnce({ logs: [log1], invalid: [] })

    controller.start()
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    // Start an in-flight load on YESTERDAY and an in-flight save on TODAY before calling stop()
    const pendingLoad = createDeferred()
    service.loadDailyLogs.mockReturnValueOnce(pendingLoad.promise)
    controller.loadDate(YESTERDAY)

    const pendingSave = createDeferred()
    service.saveDailyLog.mockReturnValueOnce(pendingSave.promise)
    const savePromise = controller.saveLog({
      habit: makeHabit({ id: 'habit1' }),
      dateKey: TODAY,
      input: { completed: false },
    })

    await vi.waitFor(() => {
      expect(service.saveDailyLog).toHaveBeenCalledTimes(1)
    })

    const subscriber = vi.fn()
    controller.subscribe(subscriber)

    controller.stop()

    expect(subscriber).toHaveBeenCalledTimes(1)
    const stoppedState = controller.getState()
    expect(stoppedState).toEqual({
      dates: {},
      isSaving: false,
      status: 'active',
      unconfirmedMessage: null,
    })
    expect(controller.getState()).toBe(stoppedState)
    expect(timerHarness.pendingCount()).toBe(0)

    // Calling stop() again when already reset does not re-notify
    controller.stop()
    expect(subscriber).toHaveBeenCalledTimes(1)

    // Pending save resolves neutrally without turning stopped controller unconfirmed
    const saveOutcome = await savePromise
    expect(saveOutcome.ok).toBe(false)
    expect(saveOutcome.errors.form).toBeTruthy()
    expect(controller.getState().status).toBe('active')

    // Late settles after stop change nothing
    pendingLoad.resolve({ logs: [makeLog({ date: YESTERDAY })], invalid: [] })
    pendingSave.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState()).toBe(stoppedState)

    // Later start() begins clean with status 'active' and reloads TODAY (was cleared from cache)
    service.loadDailyLogs.mockResolvedValueOnce({ logs: [], invalid: [] })
    controller.start()
    expect(controller.getState().status).toBe('active')
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })
    expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({})
  })

  it('saveLog creates and updates only that date cache, respects clock skew, and handles changed: false and domain errors cleanly', async () => {
    const numericHabit = makeHabit({
      id: 'habitNum1',
      name: 'Deep Work',
      targetType: 'numeric',
      targetValue: 60,
      targetUnit: 'mins',
    })
    const existingYesterdayLog = makeLog({
      habitId: 'habitNum1',
      date: YESTERDAY,
      completed: true,
      value: 60,
      nameSnapshot: 'Deep Work',
      targetTypeSnapshot: 'numeric',
      targetValueSnapshot: 60,
      targetUnitSnapshot: 'mins',
      updatedAt: '2026-11-28T20:00:00.000Z',
    })
    const futureSkewedTodayLog = makeLog({
      habitId: 'habitNum1',
      date: TODAY,
      completed: false,
      value: 20,
      nameSnapshot: 'Old Name',
      targetTypeSnapshot: 'numeric',
      targetValueSnapshot: 60,
      targetUnitSnapshot: 'mins',
      createdAt: '2026-11-29T06:00:00.000Z',
      updatedAt: '2026-11-29T18:00:00.000Z',
    })

    const { controller, service } = createHarness({
      now: '2026-11-29T10:00:00.000Z',
      todayKey: TODAY,
    })

    service.loadDailyLogs
      .mockResolvedValueOnce({ logs: [futureSkewedTodayLog], invalid: [] })
      .mockResolvedValueOnce({ logs: [existingYesterdayLog], invalid: [] })

    controller.start()
    controller.loadDate(TODAY)
    controller.loadDate(YESTERDAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
      expect(selectDateState(controller.getState(), YESTERDAY).status).toBe('ready')
    })

    // Domain validation failure returns errors without calling service or taking lock
    const badRes = await controller.saveLog({
      habit: numericHabit,
      dateKey: TODAY,
      input: { value: -5 },
    })
    expect(badRes.ok).toBe(false)
    expect(badRes.errors.value).toBeTruthy()
    expect(service.saveDailyLog).not.toHaveBeenCalled()
    expect(controller.getState().isSaving).toBe(false)

    // Unchanged save returns changed: false without writing
    const sameRes = await controller.saveLog({
      habit: { ...numericHabit, targetValue: 60 },
      dateKey: YESTERDAY,
      input: { value: 60 },
    })
    expect(sameRes).toEqual({
      ok: true,
      log: existingYesterdayLog,
      changed: false,
    })
    expect(service.saveDailyLog).not.toHaveBeenCalled()

    // Update with clock skew preserves nameSnapshot, createdAt, and max(now, existing.updatedAt), modifying only TODAY
    const yesterdayBefore = controller.getState().dates[YESTERDAY]
    const updRes = await controller.saveLog({
      habit: { ...numericHabit, name: 'Renamed Habit' },
      dateKey: TODAY,
      input: { value: 60 },
    })
    expect(updRes.ok).toBe(true)
    expect(updRes.changed).toBe(true)
    expect(updRes.log.createdAt).toBe('2026-11-29T06:00:00.000Z')
    expect(updRes.log.nameSnapshot).toBe('Old Name')
    expect(updRes.log.updatedAt).toBe('2026-11-29T18:00:00.000Z')
    expect(service.saveDailyLog).toHaveBeenCalledWith(
      'secret-owner-uid-999',
      updRes.log,
    )
    expect(
      selectDateState(controller.getState(), TODAY).logsByHabitId.habitNum1,
    ).toEqual(updRes.log)
    expect(controller.getState().dates[YESTERDAY]).toBe(yesterdayBefore)

    // Create brand-new boolean log on TODAY
    const boolHabit = makeHabit({ id: 'habitBool2', name: 'Walk' })
    const createRes = await controller.saveLog({
      habit: boolHabit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(createRes.ok).toBe(true)
    expect(createRes.changed).toBe(true)
    expect(
      selectDateState(controller.getState(), TODAY).logsByHabitId.habitBool2,
    ).toEqual(createRes.log)
  })

  it('refuses saveLog when date is not ready or when another save is already in flight', async () => {
    const deferredLoad = createDeferred()
    const { controller, service } = createHarness()
    service.loadDailyLogs.mockReturnValueOnce(deferredLoad.promise)

    const habit = makeHabit()
    controller.start()
    controller.loadDate(TODAY)

    // Loading state -> refused
    const notReadyRes = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(notReadyRes).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })

    // Unrequested date -> refused
    const unrequestedRes = await controller.saveLog({
      habit,
      dateKey: YESTERDAY,
      input: { completed: true },
    })
    expect(unrequestedRes.ok).toBe(false)

    deferredLoad.resolve({ logs: [], invalid: [] })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    // Single-flight lock while save is pending
    const deferredSave = createDeferred()
    service.saveDailyLog.mockReturnValueOnce(deferredSave.promise)

    const firstPromise = controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    await vi.waitFor(() => {
      expect(controller.getState().isSaving).toBe(true)
    })

    const secondRes = await controller.saveLog({
      habit: makeHabit({ id: 'habit2', name: 'Second' }),
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(secondRes).toEqual({
      ok: false,
      errors: { form: 'Another save is in progress. Please wait a moment.' },
    })
    expect(service.saveDailyLog).toHaveBeenCalledTimes(1)

    deferredSave.resolve()
    await expect(firstPromise).resolves.toMatchObject({ ok: true, changed: true })
  })

  it('handles definite failure without changing cache, and permission-denied reloads date while refusing saves until ready', async () => {
    const { controller, service, uid } = createHarness()
    controller.start()
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    const habit = makeHabit()
    service.saveDailyLog.mockRejectedValueOnce({
      code: 'invalid-argument',
      message: `RAW_ERR_${uid}`,
    })

    const defErr = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(defErr).toEqual({
      ok: false,
      errors: {
        form: "Couldn't save your change. Nothing was saved — please try again.",
      },
    })
    expect(controller.getState().status).toBe('active')
    expect(controller.getState().isSaving).toBe(false)
    expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({})

    // permission-denied drops cache, shows multi-tab reload error, reloads date, and blocks save while reloading
    const reloadDeferred = createDeferred()
    service.saveDailyLog.mockRejectedValueOnce({ code: 'permission-denied' })
    service.loadDailyLogs.mockReturnValueOnce(reloadDeferred.promise)

    const permErr = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(permErr).toEqual({
      ok: false,
      errors: {
        form: "Couldn't save your change. If this page is open in another tab, reload and try again.",
      },
    })
    expect(selectDateState(controller.getState(), TODAY).status).toBe('loading')

    const whileReloading = await controller.saveLog({
      habit,
      dateKey: TODAY,
      input: { completed: true },
    })
    expect(whileReloading).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })

    const freshLog = makeLog({ habitId: 'habit1', completed: false })
    reloadDeferred.resolve({ logs: [freshLog], invalid: [] })
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })
    expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({
      habit1: freshLog,
    })
  })

  it.each([
    ['unavailable error', { code: 'unavailable' }],
    ['uncoded plain error', new Error('RAW_INTERNAL_TEXT')],
  ])(
    'transitions to unconfirmed on ambiguous save %s, leaves cache untouched, and blocks subsequent saves',
    async (_label, err) => {
      const { controller, service, uid } = createHarness()
      controller.start()
      controller.loadDate(TODAY)
      await vi.waitFor(() => {
        expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
      })

      service.saveDailyLog.mockRejectedValueOnce(err)
      const res = await controller.saveLog({
        habit: makeHabit(),
        dateKey: TODAY,
        input: { completed: true },
      })

      expect(res).toEqual({
        ok: false,
        errors: {
          form: "Couldn't confirm the last save. Reload the page to see what was saved.",
        },
      })
      expect(controller.getState().status).toBe('unconfirmed')
      expect(controller.getState().unconfirmedMessage).toBe(
        "Couldn't confirm the last save. Reload the page to see what was saved.",
      )
      expect(JSON.stringify(controller.getState())).not.toContain(uid)
      expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({})

      const subsequent = await controller.saveLog({
        habit: makeHabit({ id: 'habit2' }),
        dateKey: TODAY,
        input: { completed: true },
      })
      expect(subsequent.ok).toBe(false)
      expect(service.saveDailyLog).toHaveBeenCalledTimes(1)
    },
  )

  it('transitions to unconfirmed on save timeout and ignores late settle afterwards', async () => {
    const { controller, service, timerHarness } = createHarness({
      saveTimeoutMs: 15000,
    })
    controller.start()
    controller.loadDate(TODAY)
    await vi.waitFor(() => {
      expect(selectDateState(controller.getState(), TODAY).status).toBe('ready')
    })

    const deferredSave = createDeferred()
    service.saveDailyLog.mockReturnValueOnce(deferredSave.promise)

    const savePromise = controller.saveLog({
      habit: makeHabit(),
      dateKey: TODAY,
      input: { completed: true },
    })

    await vi.waitFor(() => {
      expect(timerHarness.pendingCount()).toBe(1)
    })

    timerHarness.fireNext()
    const res = await savePromise
    expect(res).toEqual({
      ok: false,
      errors: {
        form: "Couldn't confirm the last save. Reload the page to see what was saved.",
      },
    })
    expect(controller.getState().status).toBe('unconfirmed')
    expect(selectDateState(controller.getState(), TODAY).logsByHabitId).toEqual({})

    // Late settle after timeout changes nothing
    const unconfirmedSnapshot = controller.getState()
    deferredSave.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState()).toBe(unconfirmedSnapshot)
  })
})
