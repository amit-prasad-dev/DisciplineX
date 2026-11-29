import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { saveDailyLog as buildDomainLog } from '../../features/dailyTracking/dailyLogOperations.js'
import { createHabit } from '../../features/habits/habitOperations.js'
import { dailyLogToDocument } from './dailyLogDocument.js'
import { createDailyLogsService } from './dailyLogsService.js'

const DATE = '2026-11-29'
const NOW = '2026-11-29T09:00:00.000Z'

function makeLog({ habitId, name = 'Run', value = null, completed = true }) {
  const isNumeric = value !== null
  const habitRes = createHabit(
    {
      name,
      description: '',
      category: 'Fitness',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-11-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: isNumeric ? 'numeric' : 'boolean',
      targetValue: isNumeric ? 5 : undefined,
      targetUnit: isNumeric ? 'km' : null,
    },
    { id: habitId, now: '2026-11-01T00:00:00.000Z' },
  )
  expect(habitRes.ok).toBe(true)

  const logRes = buildDomainLog(
    {
      habit: habitRes.habit,
      dateKey: DATE,
      input: isNumeric ? { value } : { completed },
    },
    { todayKey: DATE, now: NOW },
  )
  expect(logRes.ok).toBe(true)
  return logRes.log
}

function createFakeFirestoreHarness(snapshotDocs = []) {
  const fakeDb = { kind: 'fake-db' }
  const fns = {
    collection: vi.fn((db, ...segments) => ({
      db,
      path: segments.join('/'),
    })),
    doc: vi.fn((db, ...segments) => ({
      db,
      path: segments.join('/'),
    })),
    where: vi.fn((field, op, value) => ({ kind: 'where', field, op, value })),
    query: vi.fn((target, ...constraints) => ({
      kind: 'query',
      target,
      constraints,
    })),
    getDocs: vi.fn(async () => ({ docs: snapshotDocs })),
    setDoc: vi.fn(async () => {}),
  }

  const service = createDailyLogsService({ db: fakeDb, fns })
  return { fakeDb, fns, service }
}

describe('createDailyLogsService', () => {
  it('loadDailyLogs queries users/{uid}/dailyLogs where date == dateKey, sorts valid logs by habitId, and isolates malformed docs', async () => {
    const logB = makeLog({ habitId: 'habitB' })
    const logA = makeLog({ habitId: 'habitA', value: 5 })

    const docs = [
      { id: `${DATE}_habitB`, data: () => dailyLogToDocument(logB) },
      {
        id: `${DATE}_wrongId`,
        data: () => ({
          ...dailyLogToDocument(logA),
          nameSnapshot: 'SECRET_BAD_NAME',
        }),
      },
      {
        id: `${DATE}_habitBad`,
        data: () => ({
          ...dailyLogToDocument(makeLog({ habitId: 'habitBad' })),
          nameSnapshot: '   ',
        }),
      },
      { id: `${DATE}_habitA`, data: () => dailyLogToDocument(logA) },
    ]

    const { fakeDb, fns, service } = createFakeFirestoreHarness(docs)
    const loaded = await service.loadDailyLogs('owner1', DATE)

    expect(fns.collection).toHaveBeenCalledWith(
      fakeDb,
      'users',
      'owner1',
      'dailyLogs',
    )
    expect(fns.where).toHaveBeenCalledWith('date', '==', DATE)
    expect(fns.query).toHaveBeenCalledWith(
      { db: fakeDb, path: 'users/owner1/dailyLogs' },
      { kind: 'where', field: 'date', op: '==', value: DATE },
    )
    expect(loaded.logs.map((l) => l.habitId)).toEqual(['habitA', 'habitB'])
    expect(loaded.invalid).toEqual([
      { id: `${DATE}_wrongId`, reason: 'id-mismatch' },
      { id: `${DATE}_habitBad`, reason: 'invalid-name-snapshot' },
    ])
    expect(JSON.stringify(loaded.invalid)).not.toContain('SECRET_BAD_NAME')
  })

  it('saveDailyLog writes full setDoc without merge to users/{uid}/dailyLogs/{date}_{habitId}', async () => {
    const log = makeLog({ habitId: 'habit1' })
    const { fakeDb, fns, service } = createFakeFirestoreHarness()

    await service.saveDailyLog('owner1', log)

    expect(fns.doc).toHaveBeenCalledWith(
      fakeDb,
      'users',
      'owner1',
      'dailyLogs',
      `${DATE}_habit1`,
    )
    expect(fns.setDoc).toHaveBeenCalledTimes(1)
    expect(fns.setDoc.mock.calls[0]).toHaveLength(2)
    expect(fns.setDoc.mock.calls[0][0]).toEqual({
      db: fakeDb,
      path: `users/owner1/dailyLogs/${DATE}_habit1`,
    })
    expect(fns.setDoc.mock.calls[0][1]).toEqual(dailyLogToDocument(log))
  })

  it('saveDailyLog validates the mapped document before calling setDoc and throws code "invalid-daily-log-document"', async () => {
    const badLog = {
      ...makeLog({ habitId: 'habit1' }),
      nameSnapshot: '   ',
    }
    const { fns, service } = createFakeFirestoreHarness()

    let caught = null
    try {
      await service.saveDailyLog('owner1', badLog)
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught.code).toBe('invalid-daily-log-document')
    expect(caught.message).toMatch(/invalid-name-snapshot/)
    expect(fns.setDoc).not.toHaveBeenCalled()
  })

  it('propagates Firestore errors from loadDailyLogs and saveDailyLog unchanged', async () => {
    const { fns, service } = createFakeFirestoreHarness()
    fns.getDocs.mockRejectedValueOnce({ code: 'unavailable' })
    await expect(service.loadDailyLogs('owner1', DATE)).rejects.toEqual({
      code: 'unavailable',
    })

    const log = makeLog({ habitId: 'habit1' })
    fns.setDoc.mockRejectedValueOnce({ code: 'permission-denied' })
    await expect(service.saveDailyLog('owner1', log)).rejects.toEqual({
      code: 'permission-denied',
    })
  })

  it.each(['', '   ', 'uid/slash', 'uid space', null, undefined])(
    'rejects invalid uid (%s) with code "invalid-argument-local"',
    async (badUid) => {
      const { service } = createFakeFirestoreHarness()
      const log = makeLog({ habitId: 'habit1' })

      await expect(service.loadDailyLogs(badUid, DATE)).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
      await expect(service.saveDailyLog(badUid, log)).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
    },
  )

  it.each(['2026-02-29', '2026/11/29', '', null])(
    'rejects invalid dateKey (%s) in loadDailyLogs with code "invalid-argument-local"',
    async (badDate) => {
      const { service } = createFakeFirestoreHarness()
      await expect(
        service.loadDailyLogs('owner1', badDate),
      ).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
    },
  )

  it.each([
    { habitId: 'bad_id' },
    { habitId: 'bad-id' },
    { date: '2026-02-29' },
  ])('rejects invalid id fields (%o) in saveDailyLog with "invalid-argument-local"', async (patch) => {
    const { service } = createFakeFirestoreHarness()
    const badLog = { ...makeLog({ habitId: 'habit1' }), ...patch }
    await expect(service.saveDailyLog('owner1', badLog)).rejects.toMatchObject({
      code: 'invalid-argument-local',
    })
  })

  it('exposes no delete method and references no firebase, deleteDoc, updateDoc, or merge in service files', () => {
    const { service } = createFakeFirestoreHarness()
    expect(Object.keys(service).sort()).toEqual([
      'loadDailyLogs',
      'saveDailyLog',
    ])

    const serviceSource = readFileSync(
      path.resolve(process.cwd(), 'src/services/dailyLogs/dailyLogsService.js'),
      'utf8',
    )
    const instanceSource = readFileSync(
      path.resolve(
        process.cwd(),
        'src/services/dailyLogs/dailyLogsServiceInstance.js',
      ),
      'utf8',
    )

    expect(serviceSource).not.toMatch(/firebase/)
    expect(serviceSource).not.toMatch(/deleteDoc|updateDoc|\bmerge\b/)
    expect(instanceSource).not.toMatch(/deleteDoc|updateDoc|\bmerge\b/)
  })
})
