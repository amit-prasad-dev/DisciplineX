import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createHabit } from '../habits/habitOperations.js'
import { MAX_CHALLENGES } from './challengeConstants.js'
import { createChallenge } from './challengeOperations.js'
import { createChallengesController } from './challengesController.js'

const TODAY = '2026-11-01'
const NOW = '2026-11-01T08:00:00.000Z'
const LATER_NOW = '2026-11-05T10:00:00.000Z'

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

function makeHabit(id = 'habit1') {
  const res = createHabit(
    {
      name: 'Run',
      description: '',
      category: 'Fitness',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-10-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      targetUnit: null,
    },
    { id, now: '2026-10-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  return res.habit
}

function makeChallenge(id = 'c1', overrides = {}) {
  const habit = makeHabit('habit1')
  const res = createChallenge(
    {
      title: 'Challenge Title',
      description: null,
      startDate: TODAY,
      durationDays: 10,
      successRule: { type: 'allDays' },
      linkedHabitIds: ['habit1'],
      ...overrides,
    },
    { id, now: NOW, todayKey: TODAY, habits: [habit] },
  )
  expect(res.ok).toBe(true)
  return res.challenge
}

function createHarness({
  uid = 'secret-owner-uid-999',
  now = NOW,
  todayKey = TODAY,
  saveTimeoutMs = 15000,
  slowLoadMs = 10000,
} = {}) {
  let nextIdNum = 1
  const timerHarness = createFakeTimers()
  const service = {
    newChallengeId: vi.fn(() => `new-chal-${nextIdNum++}`),
    loadAllChallenges: vi.fn(async () => ({ challenges: [], invalid: [] })),
    saveChallenge: vi.fn(async () => {}),
  }

  let currentNow = now
  const controller = createChallengesController({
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

describe('createChallengesController', () => {
  it('validates uid and contains no react or firebase imports', () => {
    const fakeService = {
      newChallengeId: () => 'c1',
      loadAllChallenges: async () => ({ challenges: [], invalid: [] }),
      saveChallenge: async () => {},
    }
    expect(() =>
      createChallengesController({ uid: 'bad/uid', service: fakeService }),
    ).toThrow(/Invalid uid/)
    expect(() =>
      createChallengesController({ uid: '', service: fakeService }),
    ).toThrow(/Invalid uid/)

    const source = readFileSync(
      path.resolve(
        process.cwd(),
        'src/features/challenges/challengesController.js',
      ),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:firebase\/|react)/)
  })

  it('loads once on start(), returns frozen snapshots with stable identity, passes invalid docs, and start() twice is a no-op', async () => {
    const c1 = makeChallenge('c1')
    const deferred = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllChallenges.mockReturnValueOnce(deferred.promise)

    const initial = controller.getState()
    expect(controller.getState()).toBe(initial)
    expect(Object.isFrozen(initial)).toBe(true)
    expect(initial.status).toBe('idle')

    controller.start()
    controller.start()
    expect(service.loadAllChallenges).toHaveBeenCalledTimes(1)
    expect(controller.getState().status).toBe('loading')

    deferred.resolve({
      challenges: [c1],
      invalid: [{ id: 'bad1', reason: 'invalid-title' }],
    })
    await Promise.resolve()
    await Promise.resolve()

    const ready = controller.getState()
    expect(ready).not.toBe(initial)
    expect(controller.getState()).toBe(ready)
    expect(ready).toEqual({
      status: 'ready',
      challenges: [c1],
      invalid: [{ id: 'bad1', reason: 'invalid-title' }],
      loadError: null,
      slowLoad: false,
      isSaving: false,
      unconfirmedMessage: null,
    })
  })

  it('handles load failure cleanly without leaking uid/raw errors and allows retry() only from loadError', async () => {
    const c1 = makeChallenge('c1')
    const { controller, service, uid } = createHarness()
    service.loadAllChallenges
      .mockRejectedValueOnce({ code: 'unavailable', message: `RAW ${uid}` })
      .mockResolvedValueOnce({ challenges: [c1], invalid: [] })

    // retry() before start is a no-op
    controller.retry()
    expect(service.loadAllChallenges).not.toHaveBeenCalled()

    controller.start()
    // retry() while loading is a no-op
    controller.retry()
    expect(service.loadAllChallenges).toHaveBeenCalledTimes(1)

    await Promise.resolve()
    await Promise.resolve()

    const failed = controller.getState()
    expect(failed.status).toBe('loadError')
    expect(failed.loadError).toBeTruthy()
    expect(JSON.stringify(failed)).not.toContain(uid)
    expect(JSON.stringify(failed)).not.toContain('RAW')

    controller.retry()
    expect(service.loadAllChallenges).toHaveBeenCalledTimes(2)
    await Promise.resolve()
    await Promise.resolve()

    expect(controller.getState().status).toBe('ready')
    // retry() when ready is a no-op
    controller.retry()
    expect(service.loadAllChallenges).toHaveBeenCalledTimes(2)
  })

  it('sets slowLoad after slowLoadMs and clears on settle or stop()', async () => {
    const deferred = createDeferred()
    const { controller, service, timerHarness } = createHarness({
      slowLoadMs: 10000,
    })
    service.loadAllChallenges.mockReturnValueOnce(deferred.promise)

    controller.start()
    expect(timerHarness.pendingCount()).toBe(1)
    timerHarness.fireNext()
    expect(controller.getState().slowLoad).toBe(true)

    deferred.resolve({ challenges: [], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().slowLoad).toBe(false)
    expect(controller.getState().status).toBe('ready')

    // stop() clears timer and ignores late result; restart works cleanly
    const lateLoad = createDeferred()
    const restartLoad = createDeferred()
    const h2 = createHarness({ slowLoadMs: 10000 })
    h2.service.loadAllChallenges
      .mockReturnValueOnce(lateLoad.promise)
      .mockReturnValueOnce(restartLoad.promise)

    h2.controller.start()
    expect(h2.timerHarness.pendingCount()).toBe(1)
    h2.controller.stop()
    expect(h2.timerHarness.pendingCount()).toBe(0)
    expect(h2.controller.getState().status).toBe('idle')

    lateLoad.reject({ code: 'unavailable' })
    await Promise.resolve()
    expect(h2.controller.getState().status).toBe('idle')

    h2.controller.start()
    restartLoad.resolve({ challenges: [makeChallenge('c2')], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(h2.controller.getState().status).toBe('ready')
    expect(h2.controller.getState().challenges).toHaveLength(1)
  })

  it('handles createChallenge, 50-challenge cap counting invalid docs, domain refusals, unknown ids, and state preconditions', async () => {
    const habit = makeHabit('habit1')
    const existing = makeChallenge('cExisting')
    const deferredLoad = createDeferred()
    const { controller, service, setNow } = createHarness()
    service.loadAllChallenges.mockReturnValueOnce(deferredLoad.promise)

    const validInput = {
      title: 'Read Daily',
      description: 'Read 20 pages',
      startDate: TODAY,
      durationDays: 30,
      successRule: { type: 'allDays' },
      linkedHabitIds: ['habit1'],
    }

    // Refused before start
    expect(
      await controller.createChallenge({ input: validInput, habits: [habit] }),
    ).toEqual({
      ok: false,
      errors: { form: 'Reload the page to continue.' },
    })

    // Refused while loading
    controller.start()
    expect(
      await controller.createChallenge({ input: validInput, habits: [habit] }),
    ).toEqual({
      ok: false,
      errors: { form: 'Your data is still loading. Please wait a moment.' },
    })

    deferredLoad.resolve({
      challenges: [existing],
      invalid: [],
    })
    await Promise.resolve()
    await Promise.resolve()

    // Domain refusal -> no lock, no id generation, no write
    const invalidRes = await controller.createChallenge({
      input: { ...validInput, title: '   ' },
      habits: [habit],
    })
    expect(invalidRes.ok).toBe(false)
    expect(invalidRes.errors.title).toBeTruthy()
    expect(service.newChallengeId).not.toHaveBeenCalled()
    expect(service.saveChallenge).not.toHaveBeenCalled()

    // Unknown id in extend/abandon -> neutral errors.form, no write
    expect(
      await controller.extendChallenge('missing-id', {
        newEndDate: '2026-11-20',
      }),
    ).toEqual({
      ok: false,
      errors: { form: "That challenge couldn't be found." },
    })
    expect(await controller.abandonChallenge('missing-id')).toEqual({
      ok: false,
      errors: { form: "That challenge couldn't be found." },
    })

    // Create succeeds and appends only the new item
    setNow(LATER_NOW)
    const createRes = await controller.createChallenge({
      input: validInput,
      habits: [habit],
    })
    expect(createRes.ok).toBe(true)
    expect(createRes.challenge.id).toBe('new-chal-1')
    expect(service.saveChallenge).toHaveBeenCalledTimes(1)
    expect(controller.getState().challenges).toHaveLength(2)
    expect(controller.getState().challenges[0]).toBe(existing)

    // Cap of 50 counting invalid docs
    const hCap = createHarness()
    hCap.service.loadAllChallenges.mockResolvedValueOnce({
      challenges: Array.from({ length: MAX_CHALLENGES - 2 }, (_, idx) =>
        makeChallenge(`c${idx}`),
      ),
      invalid: [
        { id: 'bad1', reason: 'invalid-title' },
        { id: 'bad2', reason: 'invalid-title' },
      ],
    })
    hCap.controller.start()
    await Promise.resolve()
    await Promise.resolve()

    expect(
      await hCap.controller.createChallenge({
        input: validInput,
        habits: [habit],
      }),
    ).toEqual({
      ok: false,
      errors: { form: "You've reached the limit of 50 challenges." },
    })
    expect(hCap.service.saveChallenge).not.toHaveBeenCalled()
  })

  it('single-flight locks saves, replaces only updated challenge on extend/abandon, and skips no-change abandon', async () => {
    const c1 = makeChallenge('c1')
    const c2 = makeChallenge('c2')
    const { controller, service, setNow } = createHarness()
    service.loadAllChallenges.mockResolvedValueOnce({
      challenges: [c1, c2],
      invalid: [],
    })

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const pendingSave = createDeferred()
    service.saveChallenge.mockReturnValueOnce(pendingSave.promise)
    setNow(LATER_NOW)

    const extendPromise = controller.extendChallenge('c1', {
      newEndDate: '2026-11-20',
    })
    expect(controller.getState().isSaving).toBe(true)

    // Second save refused while in flight
    expect(await controller.abandonChallenge('c2')).toEqual({
      ok: false,
      errors: { form: 'Another save is in progress. Please wait a moment.' },
    })

    pendingSave.resolve()
    const extRes = await extendPromise
    expect(extRes.ok).toBe(true)
    expect(controller.getState().isSaving).toBe(false)
    expect(controller.getState().challenges[0]).toBe(extRes.challenge)
    expect(controller.getState().challenges[1]).toBe(c2)

    // Abandon c2 -> replaces only c2
    const abRes = await controller.abandonChallenge('c2')
    expect(abRes.ok).toBe(true)
    expect(abRes.challenge.status).toBe('abandoned')
    expect(controller.getState().challenges[0]).toBe(extRes.challenge)
    expect(controller.getState().challenges[1]).toBe(abRes.challenge)

    // No-change abandon when already abandoned writes nothing
    const noChange = await controller.abandonChallenge('c2')
    expect(noChange.ok).toBe(true)
    expect(noChange.challenge).toBe(abRes.challenge)
    expect(service.saveChallenge).toHaveBeenCalledTimes(2)
  })

  it('definite failure preserves state and unlocks; permission-denied triggers reload keeping previous data visible and ignores older load results', async () => {
    const c1 = makeChallenge('c1')
    const reloadDeferred = createDeferred()
    const { controller, service, uid } = createHarness()
    service.loadAllChallenges
      .mockResolvedValueOnce({ challenges: [c1], invalid: [] })
      .mockReturnValueOnce(reloadDeferred.promise)

    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const beforeChallenges = controller.getState().challenges

    // Definite non-permission-denied error
    service.saveChallenge.mockRejectedValueOnce({
      code: 'invalid-argument',
      message: `SECRET_ERR ${uid}`,
    })
    const errRes = await controller.abandonChallenge('c1')
    expect(errRes.ok).toBe(false)
    expect(JSON.stringify(errRes)).not.toContain(uid)
    expect(JSON.stringify(errRes)).not.toContain('SECRET_ERR')
    expect(controller.getState().isSaving).toBe(false)
    expect(controller.getState().status).toBe('ready')
    expect(controller.getState().challenges).toBe(beforeChallenges)

    // permission-denied triggers automatic full reload while keeping old challenges visible
    service.saveChallenge.mockRejectedValueOnce({ code: 'permission-denied' })
    const permRes = await controller.abandonChallenge('c1')
    expect(permRes).toEqual({
      ok: false,
      errors: {
        form: "Couldn't save your change. If this page is open in another tab, reload and try again.",
      },
    })
    expect(controller.getState().status).toBe('loading')
    expect(controller.getState().isSaving).toBe(false)
    expect(controller.getState().challenges).toBe(beforeChallenges)

    // Save refused while reloading
    expect(await controller.abandonChallenge('c1')).toEqual({
      ok: false,
      errors: { form: 'Your data is still loading. Please wait a moment.' },
    })

    // Resolve reload -> updates list
    const updatedFromServer = { ...c1, status: 'abandoned' }
    reloadDeferred.resolve({ challenges: [updatedFromServer], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().status).toBe('ready')
    expect(controller.getState().challenges).toEqual([updatedFromServer])
  })

  it('enters unconfirmed on ambiguous save errors and timeouts, refusing later saves and ignoring late settlements', async () => {
    const c1 = makeChallenge('c1')
    const { controller, service, timerHarness } = createHarness({
      saveTimeoutMs: 15000,
    })
    service.loadAllChallenges.mockResolvedValueOnce({
      challenges: [c1],
      invalid: [],
    })
    controller.start()
    await Promise.resolve()
    await Promise.resolve()

    // Ambiguous failure
    service.saveChallenge.mockRejectedValueOnce({ code: 'unavailable' })
    const ambRes = await controller.abandonChallenge('c1')
    expect(ambRes.ok).toBe(false)
    expect(controller.getState().status).toBe('unconfirmed')
    expect(controller.getState().unconfirmedMessage).toBe(
      "Couldn't confirm the last save. Reload the page to see what was saved.",
    )
    expect(controller.getState().challenges).toEqual([c1])

    // Subsequent saves blocked
    expect(await controller.abandonChallenge('c1')).toEqual({
      ok: false,
      errors: {
        form: "Couldn't confirm the last save. Reload the page to see what was saved.",
      },
    })
    expect(service.saveChallenge).toHaveBeenCalledTimes(1)

    // Timeout case with hung save + late settle
    const hTimeout = createHarness({ saveTimeoutMs: 15000 })
    hTimeout.service.loadAllChallenges.mockResolvedValueOnce({
      challenges: [c1],
      invalid: [],
    })
    hTimeout.controller.start()
    await Promise.resolve()
    await Promise.resolve()

    const hungSave = createDeferred()
    hTimeout.service.saveChallenge.mockReturnValueOnce(hungSave.promise)
    const pSave = hTimeout.controller.abandonChallenge('c1')
    expect(hTimeout.timerHarness.pendingCount()).toBe(1)

    hTimeout.timerHarness.fireNext()
    const timeoutRes = await pSave
    expect(timeoutRes.ok).toBe(false)
    expect(hTimeout.controller.getState().status).toBe('unconfirmed')

    // Late settle ignored
    hungSave.resolve()
    await Promise.resolve()
    expect(hTimeout.controller.getState().challenges).toEqual([c1])
    expect(timerHarness.pendingCount()).toBe(0)
  })

  it('ignores older load generation results after stop/start restart', async () => {
    const gen1 = createDeferred()
    const gen2 = createDeferred()
    const { controller, service } = createHarness()
    service.loadAllChallenges
      .mockReturnValueOnce(gen1.promise)
      .mockReturnValueOnce(gen2.promise)

    const staleChal = makeChallenge('cStale')
    const freshChal = makeChallenge('cFresh')

    controller.start()
    controller.stop()
    controller.start()

    gen1.resolve({ challenges: [staleChal], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().status).toBe('loading')
    expect(controller.getState().challenges).toEqual([])

    gen2.resolve({ challenges: [freshChal], invalid: [] })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState().status).toBe('ready')
    expect(controller.getState().challenges).toEqual([freshChal])
  })
})
