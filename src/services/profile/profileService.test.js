import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { isAmbiguousFirestoreError } from '../firebase/firestoreErrors.js'
import { createProfile, profileToDocument } from './profileDocument.js'
import { createProfileService } from './profileService.js'

const NOW = '2026-05-01T08:00:00.000Z'

function makeStoredProfileDoc(overrides = {}) {
  return {
    ...profileToDocument(createProfile({ now: NOW, timeZone: 'Asia/Kolkata' })),
    ...overrides,
  }
}

function createFakeProfileHarness({
  getDocImpl,
  txGetImpl,
} = {}) {
  const fakeDb = { kind: 'fake-db' }
  const txSetSpy = vi.fn()
  const txGetSpy = vi.fn(
    txGetImpl ?? (async () => ({ exists: () => false, data: () => undefined })),
  )

  const fns = {
    doc: vi.fn((db, ...segments) => ({ db, path: segments.join('/') })),
    getDoc: vi.fn(
      getDocImpl ?? (async () => ({ exists: () => false, data: () => undefined })),
    ),
    runTransaction: vi.fn(async (_db, callback) =>
      callback({
        get: txGetSpy,
        set: txSetSpy,
      }),
    ),
  }

  const service = createProfileService({ db: fakeDb, fns })
  return { fakeDb, fns, txGetSpy, txSetSpy, service }
}

describe('createProfileService', () => {
  it('getProfile returns missing, found, or invalid cleanly', async () => {
    const missingHarness = createFakeProfileHarness()
    await expect(missingHarness.service.getProfile('owner-1')).resolves.toEqual({
      status: 'missing',
    })
    expect(missingHarness.fns.doc).toHaveBeenCalledWith(
      missingHarness.fakeDb,
      'users',
      'owner-1',
      'profile',
      'main',
    )

    const validDoc = makeStoredProfileDoc()
    const foundHarness = createFakeProfileHarness({
      getDocImpl: async () => ({ exists: () => true, data: () => validDoc }),
    })
    await expect(foundHarness.service.getProfile('owner-1')).resolves.toEqual({
      status: 'found',
      profile: {
        timeZone: 'Asia/Kolkata',
        createdAt: NOW,
        updatedAt: NOW,
      },
    })

    const invalidHarness = createFakeProfileHarness({
      getDocImpl: async () => ({
        exists: () => true,
        data: () => ({ ...validDoc, timeZone: 'bad/tz' }),
      }),
    })
    await expect(invalidHarness.service.getProfile('owner-1')).resolves.toEqual({
      status: 'invalid',
      reason: 'invalid-time-zone',
    })
  })

  it('ensureProfile creates profile/main once via transaction when missing (exact path, schemaVersion 1, no merge)', async () => {
    const { fakeDb, fns, txGetSpy, txSetSpy, service } = createFakeProfileHarness()

    const result = await service.ensureProfile('owner-1', {
      now: NOW,
      defaultTimeZone: 'Asia/Kolkata',
    })

    expect(result).toEqual({
      status: 'created',
      profile: {
        timeZone: 'Asia/Kolkata',
        createdAt: NOW,
        updatedAt: NOW,
      },
    })
    expect(fns.getDoc).toHaveBeenCalledTimes(1)
    expect(fns.runTransaction).toHaveBeenCalledTimes(1)
    expect(txGetSpy).toHaveBeenCalledTimes(1)
    expect(txSetSpy).toHaveBeenCalledTimes(1)
    expect(txSetSpy.mock.calls[0]).toHaveLength(2)
    expect(txSetSpy.mock.calls[0][0]).toEqual({
      db: fakeDb,
      path: 'users/owner-1/profile/main',
    })
    expect(txSetSpy.mock.calls[0][1]).toEqual(makeStoredProfileDoc())
  })

  it('ensureProfile does NOT start a transaction when existing valid doc is found via getDoc', async () => {
    const existing = makeStoredProfileDoc({ timeZone: 'UTC' })
    const { fns, txSetSpy, service } = createFakeProfileHarness({
      getDocImpl: async () => ({ exists: () => true, data: () => existing }),
    })

    const result = await service.ensureProfile('owner-1', {
      now: '2026-05-10T08:00:00.000Z',
      defaultTimeZone: 'Asia/Kolkata',
    })

    expect(result).toEqual({
      status: 'found',
      profile: {
        timeZone: 'UTC',
        createdAt: NOW,
        updatedAt: NOW,
      },
    })
    expect(fns.runTransaction).not.toHaveBeenCalled()
    expect(txSetSpy).not.toHaveBeenCalled()
  })

  it('ensureProfile returns invalid and does NOT start a transaction or write when existing doc is invalid', async () => {
    const badExisting = makeStoredProfileDoc({ timeZone: 'Not/RealZone' })
    const { fns, txSetSpy, service } = createFakeProfileHarness({
      getDocImpl: async () => ({ exists: () => true, data: () => badExisting }),
    })

    const result = await service.ensureProfile('owner-1', {
      now: NOW,
      defaultTimeZone: 'Asia/Kolkata',
    })

    expect(result).toEqual({
      status: 'invalid',
      reason: 'invalid-time-zone',
    })
    expect(fns.runTransaction).not.toHaveBeenCalled()
    expect(txSetSpy).not.toHaveBeenCalled()
  })

  it('ensureProfile returns found and does not overwrite when doc appears between getDoc and transaction', async () => {
    const racedDoc = makeStoredProfileDoc({ timeZone: 'America/New_York' })
    const { fns, txSetSpy, service } = createFakeProfileHarness({
      getDocImpl: async () => ({ exists: () => false }),
      txGetImpl: async () => ({ exists: () => true, data: () => racedDoc }),
    })

    const result = await service.ensureProfile('owner-1', {
      now: '2026-05-05T08:00:00.000Z',
      defaultTimeZone: 'Asia/Kolkata',
    })

    expect(result).toEqual({
      status: 'found',
      profile: {
        timeZone: 'America/New_York',
        createdAt: NOW,
        updatedAt: NOW,
      },
    })
    expect(fns.runTransaction).toHaveBeenCalledTimes(1)
    expect(txSetSpy).not.toHaveBeenCalled()
  })

  it.each(['permission-denied', 'aborted'])(
    'retries the entire transaction exactly once on %s, succeeding if retry succeeds and propagating if retry fails',
    async (retriableCode) => {
      const retrySuccess = createFakeProfileHarness()
      retrySuccess.fns.runTransaction
        .mockRejectedValueOnce({ code: retriableCode })
        .mockImplementationOnce(async (_db, cb) =>
          cb({ get: retrySuccess.txGetSpy, set: retrySuccess.txSetSpy }),
        )

      const okRes = await retrySuccess.service.ensureProfile('owner-1', {
        now: NOW,
        defaultTimeZone: 'Asia/Kolkata',
      })
      expect(okRes.status).toBe('created')
      expect(retrySuccess.fns.runTransaction).toHaveBeenCalledTimes(2)

      const retryFails = createFakeProfileHarness()
      retryFails.fns.runTransaction
        .mockRejectedValueOnce({ code: retriableCode })
        .mockRejectedValueOnce({ code: retriableCode })

      await expect(
        retryFails.service.ensureProfile('owner-1', {
          now: NOW,
          defaultTimeZone: 'Asia/Kolkata',
        }),
      ).rejects.toEqual({ code: retriableCode })
      expect(retryFails.fns.runTransaction).toHaveBeenCalledTimes(2)
    },
  )

  it('propagates non-retriable transaction errors immediately without retry', async () => {
    const { fns, service } = createFakeProfileHarness()
    fns.runTransaction.mockRejectedValueOnce({ code: 'unavailable' })

    await expect(
      service.ensureProfile('owner-1', { now: NOW, defaultTimeZone: 'Asia/Kolkata' }),
    ).rejects.toEqual({ code: 'unavailable' })
    expect(fns.runTransaction).toHaveBeenCalledTimes(1)
  })

  it.each(['', '   ', 'uid/slash', 'uid space', null, undefined])(
    'rejects invalid uid (%s) with definite local error code',
    async (badUid) => {
      const { service } = createFakeProfileHarness()

      for (const promise of [
        service.getProfile(badUid),
        service.ensureProfile(badUid, { now: NOW, defaultTimeZone: 'Asia/Kolkata' }),
      ]) {
        try {
          await promise
          expect.unreachable()
        } catch (error) {
          expect(error.code).toBe('invalid-argument-local')
          expect(isAmbiguousFirestoreError(error)).toBe(false)
        }
      }
    },
  )

  it('exposes no delete or update methods, and neither service file references deleteDoc, updateDoc, or merge', () => {
    const { service } = createFakeProfileHarness()
    expect(Object.keys(service).sort()).toEqual(['ensureProfile', 'getProfile'])

    const serviceSource = readFileSync(
      path.resolve(process.cwd(), 'src/services/profile/profileService.js'),
      'utf8',
    )
    const instanceSource = readFileSync(
      path.resolve(
        process.cwd(),
        'src/services/profile/profileServiceInstance.js',
      ),
      'utf8',
    )

    expect(serviceSource).not.toMatch(/firebase/)
    for (const source of [serviceSource, instanceSource]) {
      expect(source).not.toMatch(/deleteDoc/)
      expect(source).not.toMatch(/updateDoc/)
      expect(source).not.toMatch(/merge\s*:/)
    }
  })
})
