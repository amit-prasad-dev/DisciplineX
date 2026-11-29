import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createProfileController } from './profileController.js'

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const SAMPLE_PROFILE = {
  timeZone: 'Asia/Kolkata',
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
}

describe('createProfileController', () => {
  it('contains no firebase/* imports and validates uid', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'src/features/profile/profileController.js'),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"]firebase\//)

    expect(() =>
      createProfileController({
        uid: 'bad/uid',
        service: { ensureProfile: async () => ({}) },
      }),
    ).toThrowError(/Invalid uid/)
  })

  it('starts in idle, handles existing found profile, and preserves snapshot identity between changes', async () => {
    const service = {
      ensureProfile: vi.fn(async () => ({
        status: 'found',
        profile: SAMPLE_PROFILE,
      })),
    }
    const controller = createProfileController({
      uid: 'owner-uid-999',
      service,
      getNow: () => '2026-05-01T08:00:00.000Z',
      defaultTimeZone: 'Asia/Kolkata',
    })

    const idle = controller.getState()
    expect(idle).toEqual({
      status: 'idle',
      profile: null,
      problem: null,
      error: null,
    })
    expect(Object.isFrozen(idle)).toBe(true)
    expect(controller.getState()).toBe(idle)

    controller.start()
    const loading = controller.getState()
    expect(loading).not.toBe(idle)
    expect(loading.status).toBe('loading')
    expect(controller.getState()).toBe(loading)

    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('ready')
    })
    const ready = controller.getState()
    expect(ready).not.toBe(loading)
    expect(ready).toEqual({
      status: 'ready',
      profile: SAMPLE_PROFILE,
      problem: null,
      error: null,
    })
    expect(controller.getState()).toBe(ready)
  })

  it('handles missing-then-created profile and ignores double start() calls', async () => {
    const service = {
      ensureProfile: vi.fn(async () => ({
        status: 'created',
        profile: SAMPLE_PROFILE,
      })),
    }
    const controller = createProfileController({ uid: 'owner-1', service })

    controller.start()
    controller.start()
    expect(service.ensureProfile).toHaveBeenCalledTimes(1)

    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('ready')
    })
    expect(controller.getState().profile).toEqual(SAMPLE_PROFILE)
  })

  it('sets problem: "invalid" when stored profile is unreadable', async () => {
    const service = {
      ensureProfile: vi.fn(async () => ({
        status: 'invalid',
        reason: 'invalid-time-zone',
      })),
    }
    const controller = createProfileController({ uid: 'owner-1', service })

    controller.start()
    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('ready')
    })
    expect(controller.getState()).toEqual({
      status: 'ready',
      profile: null,
      problem: 'invalid',
      error: null,
    })
  })

  it('maps load errors neutrally without uid or raw SDK text, and retry runs only from error state', async () => {
    const uid = 'secret-owner-uid-123'
    const rawDetail = `INTERNAL_FAIL_${uid}_XYZ`
    const service = {
      ensureProfile: vi.fn().mockRejectedValueOnce({
        code: 'unavailable',
        message: rawDetail,
      }),
    }
    const controller = createProfileController({ uid, service })

    controller.start()
    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('error')
    })

    const errState = controller.getState()
    expect(errState.error).toBe(
      "Couldn't load your habits right now. Check your connection and try again.",
    )
    expect(JSON.stringify(errState)).not.toContain(uid)
    expect(JSON.stringify(errState)).not.toContain(rawDetail)

    service.ensureProfile.mockResolvedValueOnce({
      status: 'found',
      profile: SAMPLE_PROFILE,
    })
    controller.retry()
    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('ready')
    })
    expect(service.ensureProfile).toHaveBeenCalledTimes(2)

    controller.retry()
    expect(service.ensureProfile).toHaveBeenCalledTimes(2)
  })

  it('stop() ignores late promise results, and restart after stop() works cleanly', async () => {
    const deferred = createDeferred()
    const service = {
      ensureProfile: vi.fn().mockReturnValueOnce(deferred.promise),
    }
    const controller = createProfileController({ uid: 'owner-1', service })

    controller.start()
    const loadingState = controller.getState()
    controller.stop()

    deferred.resolve({ status: 'found', profile: SAMPLE_PROFILE })
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getState()).toBe(loadingState)

    service.ensureProfile.mockResolvedValueOnce({
      status: 'created',
      profile: SAMPLE_PROFILE,
    })
    controller.start()
    await vi.waitFor(() => {
      expect(controller.getState().status).toBe('ready')
    })
    expect(controller.getState().profile).toEqual(SAMPLE_PROFILE)
  })
})
