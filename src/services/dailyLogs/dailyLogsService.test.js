import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { saveDailyLog as buildDomainLog } from '../../features/dailyTracking/dailyLogOperations.js'
import { createHabit } from '../../features/habits/habitOperations.js'
import { dailyLogToDocument } from './dailyLogDocument.js'
import { createDailyLogsService } from './dailyLogsService.js'

const DATE = '2026-11-29'

function makeLog({
  habitId,
  date = DATE,
  name = 'Run',
  value = null,
  completed = true,
}) {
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
      dateKey: date,
      input: isNumeric ? { value } : { completed },
    },
    { todayKey: date, now: `${date}T09:00:00.000Z` },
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
    getDocs: vi.fn(async () => ({ docs: snapshotDocs })),
    setDoc: vi.fn(async () => {}),
  }

  const service = createDailyLogsService({ db: fakeDb, fns })
  return { fakeDb, fns, service }
}

describe('createDailyLogsService', () => {
  it('loadAllDailyLogs reads users/{uid}/dailyLogs once with no query/where, sorts by date then habitId, and isolates malformed docs', async () => {
    const logB30 = makeLog({ habitId: 'habitB', date: '2026-11-30' })
    const logA30 = makeLog({ habitId: 'habitA', date: '2026-11-30', value: 5 })
    const logC29 = makeLog({ habitId: 'habitC', date: '2026-11-29' })
    const logA29 = makeLog({ habitId: 'habitA', date: '2026-11-29' })

    const docs = [
      { id: '2026-11-30_habitB', data: () => dailyLogToDocument(logB30) },
      {
        id: `${DATE}_wrongId`,
        data: () => ({
          ...dailyLogToDocument(logA29),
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
      { id: '2026-11-29_habitC', data: () => dailyLogToDocument(logC29) },
      { id: '2026-11-30_habitA', data: () => dailyLogToDocument(logA30) },
      { id: '2026-11-29_habitA', data: () => dailyLogToDocument(logA29) },
    ]

    const { fakeDb, fns, service } = createFakeFirestoreHarness(docs)
    const loaded = await service.loadAllDailyLogs('owner1')

    expect(fns.collection).toHaveBeenCalledWith(
      fakeDb,
      'users',
      'owner1',
      'dailyLogs',
    )
    expect(fns.getDocs).toHaveBeenCalledTimes(1)
    expect(fns.getDocs).toHaveBeenCalledWith({
      db: fakeDb,
      path: 'users/owner1/dailyLogs',
    })
    expect(loaded.logs.map((l) => `${l.date}_${l.habitId}`)).toEqual([
      '2026-11-29_habitA',
      '2026-11-29_habitC',
      '2026-11-30_habitA',
      '2026-11-30_habitB',
    ])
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

  it('propagates Firestore errors from loadAllDailyLogs and saveDailyLog unchanged', async () => {
    const { fns, service } = createFakeFirestoreHarness()
    fns.getDocs.mockRejectedValueOnce({ code: 'unavailable' })
    await expect(service.loadAllDailyLogs('owner1')).rejects.toEqual({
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

      await expect(service.loadAllDailyLogs(badUid)).rejects.toMatchObject({
        code: 'invalid-argument-local',
      })
      await expect(service.saveDailyLog(badUid, log)).rejects.toMatchObject({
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

  it('exposes no delete method and references no firebase, where, query, deleteDoc, updateDoc, or merge in service files', () => {
    const { service } = createFakeFirestoreHarness()
    expect(Object.keys(service).sort()).toEqual([
      'loadAllDailyLogs',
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
    expect(serviceSource).not.toMatch(
      /\bwhere\b|\bquery\b|deleteDoc|updateDoc|\bmerge\b/,
    )
    expect(instanceSource).not.toMatch(
      /\bwhere\b|\bquery\b|deleteDoc|updateDoc|\bmerge\b/,
    )
  })
})
