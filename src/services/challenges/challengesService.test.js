import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createChallenge } from '../../features/challenges/challengeOperations.js'
import { createHabit } from '../../features/habits/habitOperations.js'
import { challengeToDocument } from './challengeDocument.js'
import { createChallengesService } from './challengesService.js'

const TODAY = '2026-11-01'

function makeChallenge({ id, title = 'Challenge', createdAt = '2026-11-01T08:00:00.000Z' }) {
  const habitRes = createHabit(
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
    { id: 'habit1', now: '2026-10-01T00:00:00.000Z' },
  )
  expect(habitRes.ok).toBe(true)

  const chalRes = createChallenge(
    {
      title,
      description: null,
      startDate: TODAY,
      durationDays: 30,
      successRule: { type: 'allDays' },
      linkedHabitIds: ['habit1'],
    },
    { id, now: createdAt, todayKey: TODAY, habits: [habitRes.habit] },
  )
  expect(chalRes.ok).toBe(true)
  return chalRes.challenge
}

function createHarness(snapshotDocs = []) {
  const fakeDb = { kind: 'fake-db' }
  const fns = {
    collection: vi.fn((db, ...segments) => ({
      db,
      path: segments.join('/'),
    })),
    doc: vi.fn((arg1, ...segments) => {
      if (segments.length === 0) {
        return { id: 'generated-chal-id', ref: arg1 }
      }
      return { db: arg1, path: segments.join('/') }
    }),
    getDocs: vi.fn(async () => ({ docs: snapshotDocs })),
    setDoc: vi.fn(async () => {}),
  }

  const service = createChallengesService({ db: fakeDb, fns })
  return { fakeDb, fns, service }
}

describe('createChallengesService', () => {
  it('newChallengeId allocates an id under users/{uid}/challenges', () => {
    const { fakeDb, fns, service } = createHarness()
    const id = service.newChallengeId('owner1')
    expect(id).toBe('generated-chal-id')
    expect(fns.collection).toHaveBeenCalledWith(
      fakeDb,
      'users',
      'owner1',
      'challenges',
    )
  })

  it('loadAllChallenges reads users/{uid}/challenges once, sorts by createdAt then id, and isolates malformed docs', async () => {
    const cLate = makeChallenge({
      id: 'cLate',
      createdAt: '2026-11-02T08:00:00.000Z',
    })
    const cTieB = makeChallenge({
      id: 'cTieB',
      createdAt: '2026-11-01T08:00:00.000Z',
    })
    const cTieA = makeChallenge({
      id: 'cTieA',
      createdAt: '2026-11-01T08:00:00.000Z',
    })

    const docs = [
      { id: 'cLate', data: () => challengeToDocument(cLate) },
      { id: 'cTieB', data: () => challengeToDocument(cTieB) },
      {
        id: 'cBad',
        data: () => ({
          ...challengeToDocument(cTieA),
          title: '   SECRET_TITLE   ',
        }),
      },
      { id: 'cTieA', data: () => challengeToDocument(cTieA) },
    ]

    const { fakeDb, fns, service } = createHarness(docs)
    const loaded = await service.loadAllChallenges('owner1')

    expect(fns.getDocs).toHaveBeenCalledTimes(1)
    expect(fns.getDocs).toHaveBeenCalledWith({
      db: fakeDb,
      path: 'users/owner1/challenges',
    })
    expect(loaded.challenges.map((c) => c.id)).toEqual([
      'cTieA',
      'cTieB',
      'cLate',
    ])
    expect(loaded.invalid).toEqual([{ id: 'cBad', reason: 'invalid-title' }])
    expect(JSON.stringify(loaded.invalid)).not.toContain('SECRET_TITLE')
  })

  it('saveChallenge validates before writing and calls full setDoc without merge at users/{uid}/challenges/{id}', async () => {
    const challenge = makeChallenge({ id: 'chal1' })
    const { fakeDb, fns, service } = createHarness()

    await service.saveChallenge('owner1', challenge)

    expect(fns.doc).toHaveBeenCalledWith(
      fakeDb,
      'users',
      'owner1',
      'challenges',
      'chal1',
    )
    expect(fns.setDoc).toHaveBeenCalledTimes(1)
    expect(fns.setDoc.mock.calls[0]).toHaveLength(2)
    expect(fns.setDoc.mock.calls[0][0]).toEqual({
      db: fakeDb,
      path: 'users/owner1/challenges/chal1',
    })
    expect(fns.setDoc.mock.calls[0][1]).toEqual(challengeToDocument(challenge))

    const badChallenge = { ...challenge, title: '   ' }
    await expect(
      service.saveChallenge('owner1', badChallenge),
    ).rejects.toMatchObject({
      code: 'invalid-challenge-document',
    })
    expect(fns.setDoc).toHaveBeenCalledTimes(1)
  })

  it.each(['', '   ', 'uid/slash', 'uid space', null, undefined])(
    'rejects invalid uid (%s) with code "invalid-argument-local"',
    async (badUid) => {
      const { service } = createHarness()
      const challenge = makeChallenge({ id: 'chal1' })

      expect(() => service.newChallengeId(badUid)).toThrow()
      await expect(service.loadAllChallenges(badUid)).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
      await expect(service.saveChallenge(badUid, challenge)).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
    },
  )

  it('exposes no delete method and references no firebase, where, query, deleteDoc, updateDoc, or merge in service files', () => {
    const { service } = createHarness()
    expect(Object.keys(service).sort()).toEqual([
      'loadAllChallenges',
      'newChallengeId',
      'saveChallenge',
    ])

    const serviceSource = readFileSync(
      path.resolve(
        process.cwd(),
        'src/services/challenges/challengesService.js',
      ),
      'utf8',
    )
    const instanceSource = readFileSync(
      path.resolve(
        process.cwd(),
        'src/services/challenges/challengesServiceInstance.js',
      ),
      'utf8',
    )

    expect(serviceSource).not.toMatch(/firebase/)
    expect(serviceSource).not.toMatch(
      /\bwhere\b|\bquery\b|deleteDoc|updateDoc|\bmerge\b/,
    )
    expect(instanceSource).not.toMatch(
      /\bwhere\b|\bquery\b|deleteDoc|updateDoc|\bmerge\b/,
    )
  })
})
