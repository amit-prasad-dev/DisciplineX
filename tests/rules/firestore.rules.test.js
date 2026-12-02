// Note: The owner-allowed tests below are what prove firestore.rules was
// actually loaded into the emulator, since "denied" assertions alone would also
// pass if no rules or empty default-deny rules were active.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parseOwnerUidFromRules } from '../../scripts/rulesConfig.js'
import { MAX_NUMERIC_VALUE } from '../../src/features/dailyTracking/dailyConstants.js'
import {
  buildDailyLogId,
  saveDailyLog as buildDomainDailyLog,
} from '../../src/features/dailyTracking/dailyLogOperations.js'
import {
  HABIT_FIELD_LIMITS,
  MAX_ARCHIVE_PERIODS,
} from '../../src/features/habits/habitConstants.js'
import {
  archiveHabit,
  createHabit,
  restoreHabit,
  updateHabitDetails,
  updateHabitScheduleOrTarget,
} from '../../src/features/habits/habitOperations.js'
import { addDaysToDateKey } from '../../src/utils/date.js'
import {
  dailyLogToDocument,
  documentToDailyLog,
} from '../../src/services/dailyLogs/dailyLogDocument.js'
import {
  abandonChallenge,
  createChallenge,
  extendChallenge,
} from '../../src/features/challenges/challengeOperations.js'
import {
  challengeToDocument,
  documentToChallenge,
} from '../../src/services/challenges/challengeDocument.js'
import {
  documentToHabit,
  habitToDocument,
} from '../../src/services/habits/habitDocument.js'
import {
  createProfile,
  documentToProfile,
  profileToDocument,
} from '../../src/services/profile/profileDocument.js'

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules')
const RULES_TEXT = readFileSync(RULES_PATH, 'utf8')
const OWNER_UID = parseOwnerUidFromRules(RULES_TEXT)
const OTHER_UID = 'fake-non-owner-uid-12345'
const PROJECT_ID = 'demo-disciplinex'

const CREATED_NOW = '2026-05-01T08:00:00.000Z'
const UPDATED_NOW = '2026-05-02T08:00:00.000Z'
const LATER_NOW = '2026-05-03T08:00:00.000Z'

function makeAppHabit(overrides = {}, id = 'habit-fixture-1') {
  const result = createHabit(
    {
      name: 'Morning Run',
      description: 'Quick aerobic session',
      category: 'Fitness',
      icon: 'run',
      targetTimeLabel: '6:00 AM',
      startDate: '2026-05-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      ...overrides,
    },
    { id, now: CREATED_NOW },
  )
  expect(result.ok).toBe(true)
  return result.habit
}

function makeAppDailyLog({
  habitOverrides = {},
  habitId = 'habitFixture1',
  dateKey = '2026-05-01',
  input = { completed: true },
  now = CREATED_NOW,
} = {}) {
  const habit = makeAppHabit(habitOverrides, habitId)
  const result = buildDomainDailyLog(
    { habit, dateKey, existingLog: null, input },
    { todayKey: dateKey, now },
  )
  expect(result.ok).toBe(true)
  return result.log
}

function makeValidDailyLogDoc(overrides = {}, options = {}) {
  return {
    ...dailyLogToDocument(makeAppDailyLog(options)),
    ...overrides,
  }
}

function makeValidHabitDoc(overrides = {}) {
  return {
    ...habitToDocument(makeAppHabit()),
    ...overrides,
  }
}

function makeValidProfileDoc(overrides = {}) {
  return {
    ...profileToDocument(
      createProfile({ now: CREATED_NOW, timeZone: 'Asia/Kolkata' }),
    ),
    ...overrides,
  }
}

function makeAppChallenge({
  id = 'chalFixture1',
  habitIds = ['habitFixture1'],
  overrides = {},
} = {}) {
  const habits = habitIds.map((habitId) => makeAppHabit({}, habitId))
  const res = createChallenge(
    {
      title: '30-Day Consistency',
      description: 'Stay steady every day',
      startDate: '2026-05-01',
      durationDays: 30,
      successRule: { type: 'allDays' },
      linkedHabitIds: habitIds,
      ...overrides,
    },
    { id, now: CREATED_NOW, todayKey: '2026-05-01', habits },
  )
  expect(res.ok).toBe(true)
  return res.challenge
}

function makeValidChallengeDoc(overrides = {}, options = {}) {
  const challenge = makeAppChallenge(options)
  const docPayload = challengeToDocument(challenge)
  expect(documentToChallenge(challenge.id, docPayload)).toEqual({
    ok: true,
    challenge,
  })
  return {
    ...docPayload,
    ...overrides,
  }
}

function makeHabitWithClosedPeriods(count, startDate = '2026-05-01') {
  let habit = makeAppHabit({ startDate })
  for (let i = 0; i < count; i += 1) {
    const archiveDate = addDaysToDateKey(startDate, i * 2)
    const restoreDate = addDaysToDateKey(startDate, i * 2 + 1)
    const archRes = archiveHabit(habit, {
      now: `${archiveDate}T08:00:00.000Z`,
      todayKey: archiveDate,
    })
    expect(archRes.ok).toBe(true)
    const restRes = restoreHabit(archRes.habit, {
      now: `${restoreDate}T08:00:00.000Z`,
      todayKey: restoreDate,
    })
    expect(restRes.ok).toBe(true)
    habit = restRes.habit
  }
  return habit
}

function makeVersion(overrides = {}) {
  return {
    effectiveFrom: '2026-05-01',
    frequencyType: 'daily',
    scheduledWeekdays: [],
    targetType: 'boolean',
    targetValue: null,
    targetUnit: null,
    ...overrides,
  }
}

function omitKey(obj, key) {
  const clone = { ...obj }
  delete clone[key]
  return clone
}

let testEnv

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: RULES_TEXT,
    },
  })
})

afterEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore()
  }
})

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup()
  }
})

describe('firestore.rules', () => {
  describe('fixture sync with app mapping', () => {
    it('valid habit fixture produced via createHabit + habitToDocument passes documentToHabit and emulator create', async () => {
      const domainHabit = makeAppHabit()
      const firestoreDoc = habitToDocument(domainHabit)
      expect(documentToHabit(domainHabit.id, firestoreDoc)).toEqual({
        ok: true,
        habit: domainHabit,
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/${domainHabit.id}`),
          firestoreDoc,
        ),
      )
    })

    it('valid profile fixture produced via createProfile + profileToDocument passes documentToProfile and emulator create', async () => {
      const domainProfile = createProfile({
        now: CREATED_NOW,
        timeZone: 'Asia/Kolkata',
      })
      const firestoreDoc = profileToDocument(domainProfile)
      expect(documentToProfile(firestoreDoc)).toEqual({
        ok: true,
        profile: domainProfile,
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/profile/main`), firestoreDoc),
      )
    })

    it('valid boolean dailyLog fixture produced via createHabit + saveDailyLog + dailyLogToDocument passes documentToDailyLog and emulator create', async () => {
      const domainLog = makeAppDailyLog()
      const logId = buildDailyLogId(domainLog.date, domainLog.habitId)
      const firestoreDoc = dailyLogToDocument(domainLog)

      expect(documentToDailyLog(logId, firestoreDoc)).toEqual({
        ok: true,
        log: domainLog,
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/dailyLogs/${logId}`), firestoreDoc),
      )
    })

    it('valid numeric dailyLog fixture (targetValueSnapshot 100000 and value 100000) via createHabit + saveDailyLog + dailyLogToDocument passes documentToDailyLog and emulator create', async () => {
      const domainLog = makeAppDailyLog({
        habitId: 'habitMax1',
        habitOverrides: {
          targetTimeLabel: null,
          targetType: 'numeric',
          targetValue: MAX_NUMERIC_VALUE,
          targetUnit: 'steps',
        },
        input: { value: MAX_NUMERIC_VALUE },
      })
      const logId = buildDailyLogId(domainLog.date, domainLog.habitId)
      const firestoreDoc = dailyLogToDocument(domainLog)

      expect(documentToDailyLog(logId, firestoreDoc)).toEqual({
        ok: true,
        log: domainLog,
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/dailyLogs/${logId}`), firestoreDoc),
      )
    })
  })

  describe('access control & baseline paths', () => {
    it.each(['habits', 'dailyLogs', 'challenges'])(
      'allows the owner to query (%s)',
      async (colName) => {
        const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
        await assertSucceeds(
          getDocs(collection(ownerDb, `users/${OWNER_UID}/${colName}`)),
        )
      },
    )

    it('allows the owner to read profile/main and denies listing profile or reading other profile doc ids', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/profile/main`),
          makeValidProfileDoc(),
        )
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/profile/other`),
          makeValidProfileDoc(),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(getDoc(doc(ownerDb, `users/${OWNER_UID}/profile/main`)))
      await assertFails(getDocs(collection(ownerDb, `users/${OWNER_UID}/profile`)))
      await assertFails(getDoc(doc(ownerDb, `users/${OWNER_UID}/profile/other`)))
    })

    it.each([
      ['profile', 'main', makeValidProfileDoc()],
      ['habits', 'seeded-1', makeValidHabitDoc()],
      ['dailyLogs', '2026-05-01_habitFixture1', makeValidDailyLogDoc()],
      ['challenges', 'seeded-1', makeValidChallengeDoc()],
    ])(
      'denies unauthenticated read, query, and write on %s',
      async (colName, docId, seededData) => {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(
            doc(ctx.firestore(), `users/${OWNER_UID}/${colName}/${docId}`),
            seededData,
          )
        })

        const unauthDb = testEnv.unauthenticatedContext().firestore()
        const docRef = doc(unauthDb, `users/${OWNER_UID}/${colName}/${docId}`)
        const colRef = collection(unauthDb, `users/${OWNER_UID}/${colName}`)

        await assertFails(getDoc(docRef))
        await assertFails(getDocs(colRef))
        await assertFails(setDoc(docRef, seededData))
      },
    )

    it('denies a signed-in non-owner on their own path (uid == path uid)', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OTHER_UID}/habits/h1`),
          makeValidHabitDoc(),
        )
      })

      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore()
      await assertFails(getDoc(doc(otherDb, `users/${OTHER_UID}/habits/h1`)))
      await assertFails(
        getDocs(collection(otherDb, `users/${OTHER_UID}/habits`)),
      )
      await assertFails(
        setDoc(
          doc(otherDb, `users/${OTHER_UID}/habits/h2`),
          makeValidHabitDoc(),
        ),
      )
    })

    it.each([
      ['profile', 'main', makeValidProfileDoc()],
      ['habits', 'h1', makeValidHabitDoc()],
      ['dailyLogs', '2026-05-01_habitFixture1', makeValidDailyLogDoc()],
      ['challenges', 'h1', makeValidChallengeDoc()],
    ])(
      'denies a signed-in non-owner on the owner %s collection',
      async (colName, docId, payload) => {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(
            doc(ctx.firestore(), `users/${OWNER_UID}/${colName}/${docId}`),
            payload,
          )
        })

        const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore()
        const newDocId =
          colName === 'dailyLogs' ? '2026-05-01_habitFixture2' : 'new-1'
        const writePayload =
          colName === 'dailyLogs'
            ? makeValidDailyLogDoc({ habitId: 'habitFixture2' })
            : payload

        await assertFails(
          getDoc(doc(otherDb, `users/${OWNER_UID}/${colName}/${docId}`)),
        )
        await assertFails(
          getDocs(collection(otherDb, `users/${OWNER_UID}/${colName}`)),
        )
        await assertFails(
          setDoc(
            doc(otherDb, `users/${OWNER_UID}/${colName}/${newDocId}`),
            writePayload,
          ),
        )
      },
    )

    it('denies the owner on another user path', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OTHER_UID}/habits/h1`),
          makeValidHabitDoc(),
        )
        await setDoc(
          doc(ctx.firestore(), `users/${OTHER_UID}/dailyLogs/2026-05-01_habitFixture1`),
          makeValidDailyLogDoc(),
        )
        await setDoc(
          doc(ctx.firestore(), `users/${OTHER_UID}/challenges/chal-1`),
          makeValidChallengeDoc(),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(getDoc(doc(ownerDb, `users/${OTHER_UID}/habits/h1`)))
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OTHER_UID}/habits/h2`),
          makeValidHabitDoc(),
        ),
      )
      await assertFails(
        getDoc(doc(ownerDb, `users/${OTHER_UID}/dailyLogs/2026-05-01_habitFixture1`)),
      )
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OTHER_UID}/dailyLogs/2026-05-01_habitFixture2`),
          makeValidDailyLogDoc({ habitId: 'habitFixture2' }),
        ),
      )
      await assertFails(
        getDoc(doc(ownerDb, `users/${OTHER_UID}/challenges/chal-1`)),
      )
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OTHER_UID}/challenges/chal-2`),
          makeValidChallengeDoc({}, { id: 'chal-2' }),
        ),
      )
    })

    it('denies the owner on unlisted subcollections under users/{uid}', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), `users/${OWNER_UID}/journals/j1`), {
          entry: 'Future',
        })
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(getDoc(doc(ownerDb, `users/${OWNER_UID}/journals/j1`)))
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/journals/j2`), {
          entry: 'Blocked',
        }),
      )
    })

    it('denies the owner on nested subcollections under users/{uid}/habits/{id}', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/h1/revisions/r1`),
          { note: 'Nested' },
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        getDoc(doc(ownerDb, `users/${OWNER_UID}/habits/h1/revisions/r1`)),
      )
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h1/revisions/r2`),
          { note: 'Blocked' },
        ),
      )
    })

    it('denies the owner on root-level collections and top-level users/{uid} document', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), 'habits/root-h1'),
          makeValidHabitDoc(),
        )
        await setDoc(doc(ctx.firestore(), `users/${OWNER_UID}`), {
          topLevel: true,
        })
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(getDoc(doc(ownerDb, 'habits/root-h1')))
      await assertFails(
        setDoc(doc(ownerDb, 'habits/root-h2'), makeValidHabitDoc()),
      )
      await assertFails(getDoc(doc(ownerDb, `users/${OWNER_UID}`)))
      await assertFails(setDoc(doc(ownerDb, `users/${OWNER_UID}`), { a: 1 }))
    })
  })

  describe('habits allowed writes', () => {
    it('allows creating a valid boolean habit and a valid numeric habit', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()

      const boolDoc = makeValidHabitDoc()
      await assertSucceeds(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/habits/h-bool`), boolDoc),
      )

      const numHabit = makeAppHabit({
        targetTimeLabel: null,
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon', 'wed', 'fri'],
        targetType: 'numeric',
        targetValue: 5,
        targetUnit: 'pages',
      })
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-num`),
          habitToDocument(numHabit),
        ),
      )
    })

    it('allows habit details edit on update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-edit`)
      const initial = makeAppHabit()

      await assertSucceeds(setDoc(ref, habitToDocument(initial)))
      const edited = updateHabitDetails(
        initial,
        { name: 'Evening Walk', description: null },
        { now: UPDATED_NOW },
      )
      expect(edited.ok).toBe(true)
      await assertSucceeds(setDoc(ref, habitToDocument(edited.habit)))
    })

    it('allows update where only updatedAt and status change (archive) and subsequent restore', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-archive`)
      const initial = makeAppHabit()

      await assertSucceeds(setDoc(ref, habitToDocument(initial)))

      const archived = archiveHabit(initial, {
        now: UPDATED_NOW,
        todayKey: '2026-05-02',
      })
      expect(archived.ok).toBe(true)
      await assertSucceeds(
        updateDoc(ref, {
          status: archived.habit.status,
          archivePeriods: archived.habit.archivePeriods,
          updatedAt: archived.habit.updatedAt,
        }),
      )

      const restored = restoreHabit(archived.habit, {
        now: LATER_NOW,
        todayKey: '2026-05-03',
      })
      expect(restored.ok).toBe(true)
      await assertSucceeds(
        updateDoc(ref, {
          status: restored.habit.status,
          archivePeriods: restored.habit.archivePeriods,
          updatedAt: restored.habit.updatedAt,
        }),
      )
    })

    it('allows appending a version and replacing the latest version in place', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-versions`)
      const initial = makeAppHabit()

      await assertSucceeds(setDoc(ref, habitToDocument(initial)))

      const appended = updateHabitScheduleOrTarget(
        initial,
        {
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon', 'thu'],
        },
        { todayKey: '2026-05-05', now: UPDATED_NOW },
      )
      expect(appended.ok).toBe(true)
      expect(appended.habit.versions).toHaveLength(2)
      await assertSucceeds(setDoc(ref, habitToDocument(appended.habit)))

      const replacedLatest = updateHabitScheduleOrTarget(
        appended.habit,
        {
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon', 'tue', 'thu'],
        },
        { todayKey: '2026-05-05', now: LATER_NOW },
      )
      expect(replacedLatest.ok).toBe(true)
      expect(replacedLatest.habit.versions).toHaveLength(2)
      await assertSucceeds(setDoc(ref, habitToDocument(replacedLatest.habit)))
    })

    it('allows updating versions[0] when the existing habit has only one version (not-yet-started habit)', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-single-v0`)
      const initial = makeAppHabit({ startDate: '2026-06-01' })

      await assertSucceeds(setDoc(ref, habitToDocument(initial)))

      const replaced = updateHabitScheduleOrTarget(
        initial,
        {
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon', 'wed'],
        },
        { todayKey: '2026-05-01', now: UPDATED_NOW },
      )
      expect(replaced.ok).toBe(true)
      expect(replaced.habit.versions).toHaveLength(1)
      expect(replaced.habit.versions[0]).not.toEqual(initial.versions[0])

      await assertSucceeds(setDoc(ref, habitToDocument(replaced.habit)))
    })

    it('allows creating a habit with a valid non-null endDate (endDate > startDate and endDate == startDate)', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()

      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-end-gt`),
          makeValidHabitDoc({
            startDate: '2026-05-01',
            endDate: '2026-05-10',
          }),
        ),
      )

      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-end-eq`),
          makeValidHabitDoc({
            startDate: '2026-05-01',
            endDate: '2026-05-01',
          }),
        ),
      )
    })

    it.each([
      ['name at max limit', { name: 'a'.repeat(HABIT_FIELD_LIMITS.nameMaxLength) }],
      [
        'description at max limit',
        { description: 'b'.repeat(HABIT_FIELD_LIMITS.descriptionMaxLength) },
      ],
      ['icon at max limit', { icon: 'c'.repeat(HABIT_FIELD_LIMITS.iconMaxLength) }],
      [
        'targetTimeLabel at max limit',
        { targetTimeLabel: 'd'.repeat(HABIT_FIELD_LIMITS.targetTimeLabelMaxLength) },
      ],
      [
        'targetUnit at max limit',
        {
          targetTimeLabel: null,
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: 1,
              targetUnit: 'u'.repeat(HABIT_FIELD_LIMITS.targetUnitMaxLength),
            }),
          ],
        },
      ],
      [
        'first version numeric targetValue at MAX_NUMERIC_VALUE (100000)',
        {
          targetTimeLabel: null,
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: MAX_NUMERIC_VALUE,
              targetUnit: 'steps',
            }),
          ],
        },
      ],
      [
        'last version numeric targetValue at MAX_NUMERIC_VALUE (100000)',
        {
          targetTimeLabel: null,
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              targetType: 'numeric',
              targetValue: MAX_NUMERIC_VALUE,
              targetUnit: 'steps',
            }),
          ],
        },
      ],
      [
        'versions at max limit (400)',
        {
          startDate: '2026-01-01',
          versions: Array.from({ length: 400 }, (_, i) =>
            makeVersion({
              effectiveFrom: i === 0 ? '2026-01-01' : '2026-05-01',
            }),
          ),
        },
      ],
    ])('allows habit with %s', async (_label, overrides) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-limit`),
          makeValidHabitDoc(overrides),
        ),
      )
    })
  })

  describe('habits create denials', () => {
    const tooManyVersions = Array.from({ length: 401 }, (_, i) =>
      makeVersion({ effectiveFrom: i === 0 ? '2026-01-01' : '2026-05-01' }),
    )

    it.each([
      ['missing required key', omitKey(makeValidHabitDoc(), 'updatedAt')],
      ['extra unknown key', makeValidHabitDoc({ extraField: 'nope' })],
      ['stored id key included', makeValidHabitDoc({ id: 'h-deny' })],
      ['wrong schemaVersion', makeValidHabitDoc({ schemaVersion: 2 })],
      ['name empty', makeValidHabitDoc({ name: '' })],
      [
        'name limit + 1',
        makeValidHabitDoc({
          name: 'a'.repeat(HABIT_FIELD_LIMITS.nameMaxLength + 1),
        }),
      ],
      ['description empty string', makeValidHabitDoc({ description: '' })],
      [
        'description limit + 1',
        makeValidHabitDoc({
          description: 'b'.repeat(HABIT_FIELD_LIMITS.descriptionMaxLength + 1),
        }),
      ],
      ['icon empty string', makeValidHabitDoc({ icon: '' })],
      [
        'icon limit + 1',
        makeValidHabitDoc({
          icon: 'c'.repeat(HABIT_FIELD_LIMITS.iconMaxLength + 1),
        }),
      ],
      ['targetTimeLabel empty string', makeValidHabitDoc({ targetTimeLabel: '' })],
      [
        'targetTimeLabel limit + 1',
        makeValidHabitDoc({
          targetTimeLabel: 'd'.repeat(
            HABIT_FIELD_LIMITS.targetTimeLabelMaxLength + 1,
          ),
        }),
      ],
      [
        'targetUnit empty string',
        makeValidHabitDoc({
          targetTimeLabel: null,
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: 5,
              targetUnit: '',
            }),
          ],
        }),
      ],
      [
        'targetUnit limit + 1',
        makeValidHabitDoc({
          targetTimeLabel: null,
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: 5,
              targetUnit: 'u'.repeat(HABIT_FIELD_LIMITS.targetUnitMaxLength + 1),
            }),
          ],
        }),
      ],
      ['bad category', makeValidHabitDoc({ category: 'Work' })],
      ['bad status', makeValidHabitDoc({ status: 'paused' })],
      ['status "archived" on create', makeValidHabitDoc({ status: 'archived' })],
      ['bad startDate format', makeValidHabitDoc({ startDate: '2026/05/01' })],
      ['bad endDate format', makeValidHabitDoc({ endDate: '05-10-2026' })],
      [
        'endDate before startDate',
        makeValidHabitDoc({ startDate: '2026-05-10', endDate: '2026-05-09' }),
      ],
      [
        'bad createdAt format',
        makeValidHabitDoc({
          createdAt: '2026-05-01T08:00:00Z',
          updatedAt: '2026-05-01T08:00:00Z',
        }),
      ],
      [
        'createdAt != updatedAt on create',
        makeValidHabitDoc({
          createdAt: CREATED_NOW,
          updatedAt: UPDATED_NOW,
        }),
      ],
      ['versions empty', makeValidHabitDoc({ versions: [] })],
      [
        'versions length 401 (> 400)',
        makeValidHabitDoc({
          startDate: '2026-01-01',
          versions: tooManyVersions,
        }),
      ],
      [
        'first version effectiveFrom != startDate',
        makeValidHabitDoc({
          startDate: '2026-05-01',
          versions: [makeVersion({ effectiveFrom: '2026-05-02' })],
        }),
      ],
      [
        'first version wrong keys',
        makeValidHabitDoc({ versions: [makeVersion({ extra: true })] }),
      ],
      [
        'first version bad frequencyType',
        makeValidHabitDoc({
          versions: [makeVersion({ frequencyType: 'weekly' })],
        }),
      ],
      [
        'first version bad targetType',
        makeValidHabitDoc({ versions: [makeVersion({ targetType: 'time' })] }),
      ],
      [
        'first version boolean with numeric targetValue',
        makeValidHabitDoc({
          versions: [makeVersion({ targetType: 'boolean', targetValue: 1 })],
        }),
      ],
      [
        'first version boolean with non-null targetUnit',
        makeValidHabitDoc({
          versions: [
            makeVersion({ targetType: 'boolean', targetUnit: 'pages' }),
          ],
        }),
      ],
      [
        'first version numeric without positive targetValue',
        makeValidHabitDoc({
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: 0,
              targetUnit: 'pages',
            }),
          ],
        }),
      ],
      [
        'first version numeric targetValue above MAX_NUMERIC_VALUE (100000.01)',
        makeValidHabitDoc({
          targetTimeLabel: null,
          versions: [
            makeVersion({
              targetType: 'numeric',
              targetValue: MAX_NUMERIC_VALUE + 0.01,
              targetUnit: 'pages',
            }),
          ],
        }),
      ],
      [
        'first version daily with weekdays',
        makeValidHabitDoc({
          versions: [
            makeVersion({ frequencyType: 'daily', scheduledWeekdays: ['mon'] }),
          ],
        }),
      ],
      [
        'first version selected_weekdays with empty scheduledWeekdays',
        makeValidHabitDoc({
          versions: [
            makeVersion({
              frequencyType: 'selected_weekdays',
              scheduledWeekdays: [],
            }),
          ],
        }),
      ],
      [
        'weekday element not in allowed list',
        makeValidHabitDoc({
          versions: [
            makeVersion({
              frequencyType: 'selected_weekdays',
              scheduledWeekdays: ['monday'],
            }),
          ],
        }),
      ],
      [
        'duplicate weekday in scheduledWeekdays',
        makeValidHabitDoc({
          versions: [
            makeVersion({
              frequencyType: 'selected_weekdays',
              scheduledWeekdays: ['mon', 'mon'],
            }),
          ],
        }),
      ],
      [
        'last version wrong keys',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({ effectiveFrom: '2026-05-02', extra: true }),
          ],
        }),
      ],
      [
        'last version bad frequencyType',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({ effectiveFrom: '2026-05-02', frequencyType: 'hourly' }),
          ],
        }),
      ],
      [
        'last version bad targetType',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({ effectiveFrom: '2026-05-02', targetType: 'time' }),
          ],
        }),
      ],
      [
        'last version boolean with targetValue',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              targetType: 'boolean',
              targetValue: 5,
            }),
          ],
        }),
      ],
      [
        'last version numeric without targetValue',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              targetType: 'numeric',
              targetValue: null,
              targetUnit: 'mins',
            }),
          ],
        }),
      ],
      [
        'last version numeric targetValue above MAX_NUMERIC_VALUE (100000.01)',
        makeValidHabitDoc({
          targetTimeLabel: null,
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              targetType: 'numeric',
              targetValue: MAX_NUMERIC_VALUE + 0.01,
              targetUnit: 'mins',
            }),
          ],
        }),
      ],
      [
        'last version daily with weekdays',
        makeValidHabitDoc({
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              frequencyType: 'daily',
              scheduledWeekdays: ['tue'],
            }),
          ],
        }),
      ],
      [
        'last version targetUnit 31 chars (> 30)',
        makeValidHabitDoc({
          targetTimeLabel: null,
          versions: [
            makeVersion(),
            makeVersion({
              effectiveFrom: '2026-05-02',
              targetType: 'numeric',
              targetValue: 5,
              targetUnit: 'u'.repeat(HABIT_FIELD_LIMITS.targetUnitMaxLength + 1),
            }),
          ],
        }),
      ],
    ])('denies habit create when %s', async (_label, invalidDoc) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/habits/h-bad`), invalidDoc),
      )
    })
  })

  describe('habits update & delete denials', () => {
    it('denies changing createdAt on habit update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-u1`)
      await assertSucceeds(setDoc(ref, makeValidHabitDoc()))

      await assertFails(
        updateDoc(ref, {
          createdAt: UPDATED_NOW,
          updatedAt: LATER_NOW,
        }),
      )
    })

    it('denies moving updatedAt backwards on habit update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-u2`)
      await assertSucceeds(setDoc(ref, makeValidHabitDoc()))

      await assertFails(
        updateDoc(ref, {
          updatedAt: '2026-04-30T08:00:00.000Z',
        }),
      )
    })

    it('denies shrinking versions on habit update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-u3`)
      const twoVersions = [
        makeVersion({ effectiveFrom: '2026-05-01' }),
        makeVersion({
          effectiveFrom: '2026-05-03',
          frequencyType: 'selected_weekdays',
          scheduledWeekdays: ['mon'],
        }),
      ]
      await assertSucceeds(
        setDoc(ref, makeValidHabitDoc({ versions: twoVersions })),
      )

      await assertFails(
        updateDoc(ref, {
          versions: [twoVersions[0]],
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies replacing versions[0] when 2 or more versions exist', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-u4`)
      const v0 = makeVersion({ effectiveFrom: '2026-05-01' })
      const v1 = makeVersion({
        effectiveFrom: '2026-05-03',
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['mon'],
      })
      await assertSucceeds(
        setDoc(ref, makeValidHabitDoc({ versions: [v0, v1] })),
      )

      const alteredV0 = makeVersion({
        effectiveFrom: '2026-05-01',
        frequencyType: 'selected_weekdays',
        scheduledWeekdays: ['fri'],
      })
      await assertFails(
        updateDoc(ref, {
          versions: [alteredV0, v1],
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies deleting a habit document for both owner and non-owner', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/h-del`),
          makeValidHabitDoc(),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore()

      await assertFails(deleteDoc(doc(ownerDb, `users/${OWNER_UID}/habits/h-del`)))
      await assertFails(deleteDoc(doc(otherDb, `users/${OWNER_UID}/habits/h-del`)))
    })
  })

  describe('habits archivePeriods rules', () => {
    it('allows creating a habit with empty archivePeriods and denies creating with non-empty archivePeriods', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const freshHabit = makeAppHabit({}, 'h-ap-create')
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/${freshHabit.id}`),
          habitToDocument(freshHabit),
        ),
      )

      const nonEmptyHabit = makeHabitWithClosedPeriods(1)
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-ap-create-bad`),
          habitToDocument(nonEmptyHabit),
        ),
      )
    })

    it('allows archive (open period), different-day restore (closed period), and same-day collapse', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-ap-flow`)
      const initial = makeAppHabit({}, 'h-ap-flow')

      await assertSucceeds(setDoc(ref, habitToDocument(initial)))

      const archived1 = archiveHabit(initial, {
        now: '2026-05-02T08:00:00.000Z',
        todayKey: '2026-05-02',
      })
      expect(archived1.ok).toBe(true)
      await assertSucceeds(setDoc(ref, habitToDocument(archived1.habit)))

      const restoredDiffDay = restoreHabit(archived1.habit, {
        now: '2026-05-04T08:00:00.000Z',
        todayKey: '2026-05-04',
      })
      expect(restoredDiffDay.ok).toBe(true)
      await assertSucceeds(setDoc(ref, habitToDocument(restoredDiffDay.habit)))

      const archivedSameDay = archiveHabit(restoredDiffDay.habit, {
        now: '2026-05-05T08:00:00.000Z',
        todayKey: '2026-05-05',
      })
      expect(archivedSameDay.ok).toBe(true)
      await assertSucceeds(setDoc(ref, habitToDocument(archivedSameDay.habit)))

      const collapsedSameDay = restoreHabit(archivedSameDay.habit, {
        now: '2026-05-05T09:00:00.000Z',
        todayKey: '2026-05-05',
      })
      expect(collapsedSameDay.ok).toBe(true)
      expect(collapsedSameDay.habit.archivePeriods).toHaveLength(1)
      await assertSucceeds(setDoc(ref, habitToDocument(collapsedSameDay.habit)))
    })

    it('allows updating archivePeriods up to 50 items and denies 51 items', async () => {
      const habit49 = makeHabitWithClosedPeriods(MAX_ARCHIVE_PERIODS - 1)
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/${habit49.id}`),
          habitToDocument(habit49),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/${habit49.id}`)

      const arch50 = archiveHabit(habit49, {
        now: '2026-09-01T08:00:00.000Z',
        todayKey: '2026-09-01',
      })
      expect(arch50.ok).toBe(true)
      expect(arch50.habit.archivePeriods).toHaveLength(50)
      await assertSucceeds(setDoc(ref, habitToDocument(arch50.habit)))

      const rest50 = restoreHabit(arch50.habit, {
        now: '2026-09-02T08:00:00.000Z',
        todayKey: '2026-09-02',
      })
      expect(rest50.ok).toBe(true)
      expect(rest50.habit.archivePeriods).toHaveLength(50)
      await assertSucceeds(setDoc(ref, habitToDocument(rest50.habit)))

      const overCapDoc = {
        ...habitToDocument(rest50.habit),
        archivePeriods: [
          ...habitToDocument(rest50.habit).archivePeriods,
          { from: '2026-09-05', to: null },
        ],
        status: 'archived',
        updatedAt: '2026-09-05T08:00:00.000Z',
      }
      await assertFails(setDoc(ref, overCapDoc))
    })

    it('allows updating only the last item of a 2-period habit and denies changing the first item', async () => {
      const twoPeriodsActive = makeHabitWithClosedPeriods(2)
      const closed0 = twoPeriodsActive.archivePeriods[0]
      const open1 = { from: '2026-05-03', to: null }
      const seededDoc = {
        ...habitToDocument(twoPeriodsActive),
        status: 'archived',
        archivePeriods: [closed0, open1],
        updatedAt: '2026-05-03T08:00:00.000Z',
      }

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/h-two-periods`),
          seededDoc,
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-two-periods`)

      const updatedLastOnly = {
        ...seededDoc,
        status: 'active',
        archivePeriods: [closed0, { from: '2026-05-03', to: '2026-05-05' }],
        updatedAt: '2026-05-05T08:00:00.000Z',
      }
      await assertSucceeds(setDoc(ref, updatedLastOnly))

      const alteredFirstAlso = {
        ...updatedLastOnly,
        archivePeriods: [
          { from: '2026-04-30', to: '2026-05-02' },
          { from: '2026-05-03', to: '2026-05-05' },
        ],
        updatedAt: '2026-05-06T08:00:00.000Z',
      }
      await assertFails(setDoc(ref, alteredFirstAlso))
    })

    it('denies shrinking archivePeriods by 2 on update', async () => {
      const twoClosed = makeHabitWithClosedPeriods(2)
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/h-ap-shrink`),
          habitToDocument(twoClosed),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/habits/h-ap-shrink`), {
          ...habitToDocument(twoClosed),
          archivePeriods: [],
          updatedAt: '2026-05-10T08:00:00.000Z',
        }),
      )
    })

    it('allows updating a legacy habit seeded without archivePeriods to add archivePeriods', async () => {
      const legacyHabit = makeAppHabit({}, 'h-legacy-ap')
      const legacyDocWithoutPeriods = omitKey(
        habitToDocument(legacyHabit),
        'archivePeriods',
      )

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/habits/h-legacy-ap`),
          legacyDocWithoutPeriods,
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const archived = archiveHabit(
        { ...legacyHabit, archivePeriods: [] },
        { now: UPDATED_NOW, todayKey: '2026-05-02' },
      )
      expect(archived.ok).toBe(true)
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/habits/h-legacy-ap`),
          habitToDocument(archived.habit),
        ),
      )
    })

    it.each([
      [
        'first period missing to key',
        () => ({
          archivePeriods: [{ from: '2026-05-01' }],
        }),
      ],
      [
        'last period missing from key',
        () => ({
          archivePeriods: [
            { from: '2026-05-01', to: '2026-05-02' },
            { to: null },
          ],
          status: 'archived',
        }),
      ],
      [
        'extra key inside first period',
        () => ({
          archivePeriods: [{ from: '2026-05-01', to: '2026-05-02', note: 'x' }],
        }),
      ],
      [
        'extra key inside last period',
        () => ({
          archivePeriods: [
            { from: '2026-05-01', to: '2026-05-02' },
            { from: '2026-05-03', to: '2026-05-04', reason: 'break' },
          ],
        }),
      ],
      [
        'bad from date shape in first period',
        () => ({
          archivePeriods: [{ from: '2026/05/01', to: null }],
          status: 'archived',
        }),
      ],
      [
        'bad to date shape in last period',
        () => ({
          archivePeriods: [
            { from: '2026-05-01', to: '2026-05-02' },
            { from: '2026-05-03', to: '05-04-2026' },
          ],
        }),
      ],
      [
        'to earlier than from',
        () => ({
          archivePeriods: [{ from: '2026-05-05', to: '2026-05-04' }],
        }),
      ],
      [
        'first item open when size >= 2',
        () => ({
          archivePeriods: [
            { from: '2026-05-01', to: null },
            { from: '2026-05-03', to: '2026-05-04' },
          ],
          status: 'archived',
        }),
      ],
      [
        'status active with open last period',
        () => ({
          archivePeriods: [{ from: '2026-05-01', to: null }],
          status: 'active',
        }),
      ],
    ])(
      'denies habit update when archivePeriods has %s',
      async (_label, buildOverrides) => {
        const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
        const base = makeAppHabit({}, 'h-ap-deny')
        const ref = doc(ownerDb, `users/${OWNER_UID}/habits/h-ap-deny`)
        await assertSucceeds(setDoc(ref, habitToDocument(base)))

        const badUpdateDoc = {
          ...habitToDocument(base),
          ...buildOverrides(),
          updatedAt: UPDATED_NOW,
        }
        await assertFails(setDoc(ref, badUpdateDoc))
      },
    )
  })

  describe('profile rules', () => {
    it('allows the owner to create and update users/{uid}/profile/main with unchanged createdAt', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/profile/main`)

      await assertSucceeds(setDoc(ref, makeValidProfileDoc()))
      await assertSucceeds(
        updateDoc(ref, {
          timeZone: 'UTC',
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('allows profile create with timeZone of 1 character', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/profile/main`),
          makeValidProfileDoc({ timeZone: 'Z' }),
        ),
      )
    })

    it('allows profile create with timeZone of 64 characters', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/profile/main`),
          makeValidProfileDoc({ timeZone: 'z'.repeat(64) }),
        ),
      )
    })

    it('denies profile writes under any doc id other than main', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/profile/secondary`),
          makeValidProfileDoc(),
        ),
      )
    })

    it.each([
      ['extra key', makeValidProfileDoc({ email: 'user@example.com' })],
      ['missing key', omitKey(makeValidProfileDoc(), 'timeZone')],
      ['wrong schemaVersion', makeValidProfileDoc({ schemaVersion: 2 })],
      ['wrong timeZone type', makeValidProfileDoc({ timeZone: 123 })],
      ['empty timeZone', makeValidProfileDoc({ timeZone: '' })],
      ['timeZone over 64 chars', makeValidProfileDoc({ timeZone: 'z'.repeat(65) })],
      ['bad createdAt format', makeValidProfileDoc({ createdAt: 'not-iso' })],
    ])('denies profile create with %s', async (_label, invalidProfile) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/profile/main`), invalidProfile),
      )
    })

    it('denies changing createdAt on profile update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/profile/main`)
      await assertSucceeds(setDoc(ref, makeValidProfileDoc()))

      await assertFails(
        updateDoc(ref, {
          createdAt: UPDATED_NOW,
          updatedAt: LATER_NOW,
        }),
      )
    })

    it('denies moving updatedAt backwards on profile update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/profile/main`)
      await assertSucceeds(
        setDoc(ref, makeValidProfileDoc({ updatedAt: UPDATED_NOW })),
      )

      await assertFails(
        updateDoc(ref, {
          timeZone: 'UTC',
          updatedAt: CREATED_NOW,
        }),
      )
    })

    it('denies deleting users/{uid}/profile/main even for the owner', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/profile/main`),
          makeValidProfileDoc(),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(deleteDoc(doc(ownerDb, `users/${OWNER_UID}/profile/main`)))
    })
  })

  describe('dailyLogs allowed reads & writes', () => {
    it('allows creating a boolean daily log with completed true and false', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()

      const trueDoc = makeValidDailyLogDoc({}, { habitId: 'habitBoolT', input: { completed: true } })
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitBoolT`),
          trueDoc,
        ),
      )

      const falseDoc = makeValidDailyLogDoc({}, { habitId: 'habitBoolF', input: { completed: false } })
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitBoolF`),
          falseDoc,
        ),
      )
    })

    it.each([
      ['below target', 2],
      ['at target', 5],
      ['above target', 8],
    ])('allows creating numeric daily log %s', async (_label, value) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const habitId = `habitNum${value}`
      const logDoc = makeValidDailyLogDoc(
        {},
        {
          habitId,
          habitOverrides: {
            targetTimeLabel: null,
            targetType: 'numeric',
            targetValue: 5,
            targetUnit: 'pages',
          },
          input: { value },
        },
      )

      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_${habitId}`),
          logDoc,
        ),
      )
    })

    it('allows toggling a boolean daily log false then true on update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitToggle1`,
      )

      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitToggle1' })),
      )
      await assertSucceeds(
        updateDoc(ref, { completed: false, updatedAt: UPDATED_NOW }),
      )
      await assertSucceeds(
        updateDoc(ref, { completed: true, updatedAt: LATER_NOW }),
      )
    })

    it('allows updating a numeric daily log value and recomputed completed flag', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitNumUpd1`,
      )
      const initialDoc = makeValidDailyLogDoc(
        {},
        {
          habitId: 'habitNumUpd1',
          habitOverrides: {
            targetTimeLabel: null,
            targetType: 'numeric',
            targetValue: 5,
            targetUnit: 'km',
          },
          input: { value: 2 },
        },
      )

      await assertSucceeds(setDoc(ref, initialDoc))
      await assertSucceeds(
        updateDoc(ref, {
          value: 5,
          completed: true,
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it.each([
      [
        'value and targetValueSnapshot at MAX_NUMERIC_VALUE (100000)',
        'habitMaxVal',
        {
          habitId: 'habitMaxVal',
          targetTypeSnapshot: 'numeric',
          targetValueSnapshot: MAX_NUMERIC_VALUE,
          targetUnitSnapshot: 'steps',
          value: MAX_NUMERIC_VALUE,
          completed: true,
        },
      ],
      [
        'nameSnapshot at max limit (80)',
        'habitMaxName',
        {
          habitId: 'habitMaxName',
          nameSnapshot: 'n'.repeat(HABIT_FIELD_LIMITS.nameMaxLength),
        },
      ],
      [
        'targetUnitSnapshot at max limit (30)',
        'habitMaxUnit',
        {
          habitId: 'habitMaxUnit',
          targetTypeSnapshot: 'numeric',
          targetValueSnapshot: 1,
          targetUnitSnapshot: 'u'.repeat(HABIT_FIELD_LIMITS.targetUnitMaxLength),
          value: 1,
          completed: true,
        },
      ],
    ])('allows daily log with %s', async (_label, habitId, overrides) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_${habitId}`),
          makeValidDailyLogDoc(overrides),
        ),
      )
    })

    it('allows the owner to query dailyLogs with where("date", "==", ...)', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitQ1`),
          makeValidDailyLogDoc({}, { habitId: 'habitQ1' }),
        ),
      )

      await assertSucceeds(
        getDocs(
          query(
            collection(ownerDb, `users/${OWNER_UID}/dailyLogs`),
            where('date', '==', '2026-05-01'),
          ),
        ),
      )
    })

    it('allows creating a numeric daily log with value 0 and completed false', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitZero1`),
          makeValidDailyLogDoc({
            habitId: 'habitZero1',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 10,
            targetUnitSnapshot: 'mins',
            value: 0,
            completed: false,
          }),
        ),
      )
    })

    it('allows creating a numeric daily log with decimal value 0.01', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitDec1`),
          makeValidDailyLogDoc({
            habitId: 'habitDec1',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 1,
            targetUnitSnapshot: 'km',
            value: 0.01,
            completed: false,
          }),
        ),
      )
    })

    it('allows creating a numeric daily log with decimal value 1.25', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitDec2`),
          makeValidDailyLogDoc({
            habitId: 'habitDec2',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 1,
            targetUnitSnapshot: 'km',
            value: 1.25,
            completed: true,
          }),
        ),
      )
    })

    it('allows creating a numeric daily log with targetUnitSnapshot null', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitNullUnit1`),
          makeValidDailyLogDoc({
            habitId: 'habitNullUnit1',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 5,
            targetUnitSnapshot: null,
            value: 5,
            completed: true,
          }),
        ),
      )
    })

    it('allows creating a daily log with a 1-character habitId', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_a`),
          makeValidDailyLogDoc({ habitId: 'a' }),
        ),
      )
    })

    it('allows creating a daily log with a 128-character habitId', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const longHabitId = 'a'.repeat(128)
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_${longHabitId}`),
          makeValidDailyLogDoc({ habitId: longHabitId }),
        ),
      )
    })

    it('allows updating a daily log to switch targetTypeSnapshot consistently', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitSwitchOk`,
      )
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitSwitchOk' })),
      )
      await assertSucceeds(
        updateDoc(ref, {
          targetTypeSnapshot: 'numeric',
          targetValueSnapshot: 10,
          targetUnitSnapshot: 'pages',
          value: 10,
          completed: true,
          updatedAt: UPDATED_NOW,
        }),
      )
    })
  })

  describe('dailyLogs create denials', () => {
    const validNumOverrides = {
      habitId: 'habitNumBad',
      targetTypeSnapshot: 'numeric',
      targetValueSnapshot: 10,
      targetUnitSnapshot: 'mins',
      value: 10,
      completed: true,
    }

    it.each([
      [
        'missing required key',
        '2026-05-01_habitFixture1',
        omitKey(makeValidDailyLogDoc(), 'updatedAt'),
      ],
      [
        'extra unknown key',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ note: 'extra' }),
      ],
      [
        'stored id key included',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ id: '2026-05-01_habitFixture1' }),
      ],
      [
        'wrong schemaVersion',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ schemaVersion: 2 }),
      ],
      [
        'habitId with underscore',
        '2026-05-01_habit_1',
        makeValidDailyLogDoc({ habitId: 'habit_1' }),
      ],
      [
        'habitId empty',
        '2026-05-01_',
        makeValidDailyLogDoc({ habitId: '' }),
      ],
      [
        'habitId 129 chars',
        `2026-05-01_${'a'.repeat(129)}`,
        makeValidDailyLogDoc({ habitId: 'a'.repeat(129) }),
      ],
      [
        'habitId with hyphen symbol',
        '2026-05-01_habit-1',
        makeValidDailyLogDoc({ habitId: 'habit-1' }),
      ],
      [
        'bad date format',
        '2026/05/01_habitFixture1',
        makeValidDailyLogDoc({ date: '2026/05/01' }),
      ],
      [
        'doc id not equal to date_habitId',
        '2026-05-01_otherHabit',
        makeValidDailyLogDoc(),
      ],
      [
        'completed not a boolean',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ completed: 'true' }),
      ],
      [
        'nameSnapshot empty',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ nameSnapshot: '' }),
      ],
      [
        'nameSnapshot 81 chars',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({
          nameSnapshot: 'n'.repeat(HABIT_FIELD_LIMITS.nameMaxLength + 1),
        }),
      ],
      [
        'bad targetTypeSnapshot',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ targetTypeSnapshot: 'time' }),
      ],
      [
        'boolean with non-null value',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ value: 1 }),
      ],
      [
        'boolean with non-null targetValueSnapshot',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ targetValueSnapshot: 1 }),
      ],
      [
        'boolean with non-null targetUnitSnapshot',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({ targetUnitSnapshot: 'mins' }),
      ],
      [
        'numeric with null value',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, value: null, completed: false }),
      ],
      [
        'numeric completed true while value < target',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, value: 5, completed: true }),
      ],
      [
        'numeric completed false while value >= target',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, value: 10, completed: false }),
      ],
      [
        'numeric value negative',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, value: -1, completed: false }),
      ],
      [
        'numeric value above MAX_NUMERIC_VALUE (100000.01)',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({
          ...validNumOverrides,
          value: MAX_NUMERIC_VALUE + 0.01,
          completed: true,
        }),
      ],
      [
        'numeric targetValueSnapshot zero',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, targetValueSnapshot: 0 }),
      ],
      [
        'numeric targetValueSnapshot above MAX_NUMERIC_VALUE (100000.01)',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({
          ...validNumOverrides,
          targetValueSnapshot: MAX_NUMERIC_VALUE + 0.01,
          value: MAX_NUMERIC_VALUE,
          completed: false,
        }),
      ],
      [
        'numeric targetUnitSnapshot empty string',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({ ...validNumOverrides, targetUnitSnapshot: '' }),
      ],
      [
        'numeric targetUnitSnapshot 31 chars',
        '2026-05-01_habitNumBad',
        makeValidDailyLogDoc({
          ...validNumOverrides,
          targetUnitSnapshot: 'u'.repeat(HABIT_FIELD_LIMITS.targetUnitMaxLength + 1),
        }),
      ],
      [
        'bad createdAt format',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({
          createdAt: '2026-05-01T08:00:00Z',
          updatedAt: '2026-05-01T08:00:00Z',
        }),
      ],
      [
        'createdAt != updatedAt on create',
        '2026-05-01_habitFixture1',
        makeValidDailyLogDoc({
          createdAt: CREATED_NOW,
          updatedAt: UPDATED_NOW,
        }),
      ],
    ])('denies daily log create when %s', async (_label, logId, invalidDoc) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/dailyLogs/${logId}`), invalidDoc),
      )
    })
  })

  describe('dailyLogs update & delete denials', () => {
    it('denies changing createdAt on daily log update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitU1`)
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitU1' })),
      )

      await assertFails(
        updateDoc(ref, { createdAt: UPDATED_NOW, updatedAt: LATER_NOW }),
      )
    })

    it('denies moving updatedAt backwards on daily log update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitU2`)
      await assertSucceeds(
        setDoc(
          ref,
          makeValidDailyLogDoc({}, { habitId: 'habitU2', now: UPDATED_NOW }),
        ),
      )

      await assertFails(
        updateDoc(ref, { completed: false, updatedAt: CREATED_NOW }),
      )
    })

    it('denies changing nameSnapshot on daily log update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitU3`)
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitU3' })),
      )

      await assertFails(
        updateDoc(ref, { nameSnapshot: 'Renamed', updatedAt: UPDATED_NOW }),
      )
    })

    it('denies changing date while keeping the same document id on update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitU4`)
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitU4' })),
      )

      await assertFails(
        updateDoc(ref, { date: '2026-05-02', updatedAt: UPDATED_NOW }),
      )
    })

    it('denies changing habitId while keeping the same document id on update', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitU5`)
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitU5' })),
      )

      await assertFails(
        updateDoc(ref, { habitId: 'habitOther', updatedAt: UPDATED_NOW }),
      )
    })

    it('denies updating a daily log with an invalid numeric value', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitUVal`,
      )
      await assertSucceeds(
        setDoc(
          ref,
          makeValidDailyLogDoc({
            habitId: 'habitUVal',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 5,
            targetUnitSnapshot: 'km',
            value: 5,
            completed: true,
          }),
        ),
      )

      await assertFails(
        updateDoc(ref, {
          value: -1,
          completed: false,
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies updating a daily log with a wrong completed flag for its numeric value', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitUComp`,
      )
      await assertSucceeds(
        setDoc(
          ref,
          makeValidDailyLogDoc({
            habitId: 'habitUComp',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 5,
            targetUnitSnapshot: 'km',
            value: 5,
            completed: true,
          }),
        ),
      )

      await assertFails(
        updateDoc(ref, {
          value: 2,
          completed: true,
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies updating a daily log with an extra unknown key', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitUExtra`,
      )
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitUExtra' })),
      )

      await assertFails(
        updateDoc(ref, {
          extraNote: 'disallowed',
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies updating a daily log to switch targetTypeSnapshot inconsistently', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitUSwitchBad`,
      )
      await assertSucceeds(
        setDoc(
          ref,
          makeValidDailyLogDoc({
            habitId: 'habitUSwitchBad',
            targetTypeSnapshot: 'numeric',
            targetValueSnapshot: 5,
            targetUnitSnapshot: 'km',
            value: 5,
            completed: true,
          }),
        ),
      )

      await assertFails(
        updateDoc(ref, {
          targetTypeSnapshot: 'boolean',
          updatedAt: UPDATED_NOW,
        }),
      )
    })

    it('denies updating a daily log when only updatedAt has a bad format while createdAt is valid', async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(
        ownerDb,
        `users/${OWNER_UID}/dailyLogs/2026-05-01_habitUBadUpd`,
      )
      await assertSucceeds(
        setDoc(ref, makeValidDailyLogDoc({}, { habitId: 'habitUBadUpd' })),
      )

      await assertFails(
        updateDoc(ref, {
          completed: false,
          updatedAt: '9999-05-02T08:00:00Z',
        }),
      )
    })

    it('denies deleting a daily log for both owner and non-owner', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/dailyLogs/2026-05-01_habitDel1`),
          makeValidDailyLogDoc({}, { habitId: 'habitDel1' }),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore()

      await assertFails(
        deleteDoc(
          doc(ownerDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitDel1`),
        ),
      )
      await assertFails(
        deleteDoc(
          doc(otherDb, `users/${OWNER_UID}/dailyLogs/2026-05-01_habitDel1`),
        ),
      )
    })
  })

  describe('challenges validation & immutability', () => {
    it.each([
      ['allDays with 1 habit', { id: 'cAll1', habitIds: ['h1'], overrides: { successRule: { type: 'allDays' }, durationDays: 1 } }],
      ['minPercent 50 with 20 linked habits', { id: 'cMin50', habitIds: Array.from({ length: 20 }, (_, i) => `h${i + 1}`), overrides: { successRule: { type: 'minPercent', percent: 50 }, durationDays: 365 } }],
      ['minPercent 100 with 80-char title and null description', { id: 'cMin100', habitIds: ['h1'], overrides: { title: 't'.repeat(80), description: null, successRule: { type: 'minPercent', percent: 100 } } }],
      ['300-char description', { id: 'cDesc300', habitIds: ['h1'], overrides: { description: 'd'.repeat(300) } }],
    ])('allows valid challenge creation (%s)', async (_label, options) => {
      const challengeDoc = makeValidChallengeDoc({}, options)
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertSucceeds(
        setDoc(
          doc(ownerDb, `users/${OWNER_UID}/challenges/${options.id}`),
          challengeDoc,
        ),
      )
      await assertSucceeds(
        getDoc(doc(ownerDb, `users/${OWNER_UID}/challenges/${options.id}`)),
      )
    })

    it('allows abandoning an active challenge', async () => {
      const challenge = makeAppChallenge({ id: 'cAbandon1' })
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cAbandon1`)

      await assertSucceeds(setDoc(ref, challengeToDocument(challenge)))

      const abandoned = abandonChallenge(challenge, { now: UPDATED_NOW }).challenge
      const abandonedDoc = challengeToDocument(abandoned)
      expect(documentToChallenge(challenge.id, abandonedDoc).ok).toBe(true)

      await assertSucceeds(setDoc(ref, abandonedDoc))
    })

    it('allows extending an active challenge once and twice in a row', async () => {
      const challenge = makeAppChallenge({
        id: 'cExtendChain',
        overrides: { startDate: '2026-05-01', durationDays: 10 },
      })
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cExtendChain`)

      await assertSucceeds(setDoc(ref, challengeToDocument(challenge)))

      const ext1 = extendChallenge(
        challenge,
        { newEndDate: '2026-05-20' },
        { now: UPDATED_NOW, todayKey: '2026-05-02' },
      ).challenge
      const ext1Doc = challengeToDocument(ext1)
      expect(documentToChallenge(challenge.id, ext1Doc).ok).toBe(true)
      await assertSucceeds(setDoc(ref, ext1Doc))

      const ext2 = extendChallenge(
        ext1,
        { newEndDate: '2026-05-30' },
        { now: LATER_NOW, todayKey: '2026-05-03' },
      ).challenge
      const ext2Doc = challengeToDocument(ext2)
      expect(documentToChallenge(challenge.id, ext2Doc).ok).toBe(true)
      await assertSucceeds(setDoc(ref, ext2Doc))
    })

    it.each([
      [
        'missing key (title)',
        () => {
          const doc = makeValidChallengeDoc()
          delete doc.title
          return doc
        },
      ],
      ['extra unknown key', () => makeValidChallengeDoc({ extraField: 'nope' })],
      ['stored id field inside document', () => makeValidChallengeDoc({ id: 'cBadId' })],
      ['wrong schemaVersion', () => makeValidChallengeDoc({ schemaVersion: 2 })],
      ['empty title', () => makeValidChallengeDoc({ title: '' })],
      ['title of 81 characters', () => makeValidChallengeDoc({ title: 'a'.repeat(81) })],
      ['empty string description', () => makeValidChallengeDoc({ description: '' })],
      [
        'description of 301 characters',
        () => makeValidChallengeDoc({ description: 'b'.repeat(301) }),
      ],
      ['bad startDate format', () => makeValidChallengeDoc({ startDate: '2026/05/01' })],
      ['bad endDate format', () => makeValidChallengeDoc({ endDate: '2026-05-3' })],
      [
        'endDate before startDate',
        () => makeValidChallengeDoc({ endDate: '2026-04-30' }),
      ],
      ['durationDays 0', () => makeValidChallengeDoc({ durationDays: 0 })],
      [
        'durationDays 366 on create',
        () =>
          makeValidChallengeDoc({
            durationDays: 366,
            endDate: addDaysToDateKey('2026-05-01', 365),
          }),
      ],
      ['durationDays 731', () => makeValidChallengeDoc({ durationDays: 731 })],
      ['bad status value', () => makeValidChallengeDoc({ status: 'completed' })],
      ['status abandoned on create', () => makeValidChallengeDoc({ status: 'abandoned' })],
      ['successRule wrong type', () => makeValidChallengeDoc({ successRule: { type: 'custom' } })],
      ['successRule non-map type', () => makeValidChallengeDoc({ successRule: 'allDays' })],
      [
        'successRule minPercent missing percent',
        () => makeValidChallengeDoc({ successRule: { type: 'minPercent' } }),
      ],
      [
        'successRule minPercent percent 49',
        () => makeValidChallengeDoc({ successRule: { type: 'minPercent', percent: 49 } }),
      ],
      [
        'successRule minPercent percent 101',
        () => makeValidChallengeDoc({ successRule: { type: 'minPercent', percent: 101 } }),
      ],
      [
        'successRule minPercent non-integer percent',
        () => makeValidChallengeDoc({ successRule: { type: 'minPercent', percent: 75.5 } }),
      ],
      [
        'successRule allDays extra key',
        () => makeValidChallengeDoc({ successRule: { type: 'allDays', percent: 80 } }),
      ],
      ['linkedHabitIds wrong type (non-list)', () => makeValidChallengeDoc({ linkedHabitIds: 'h1' })],
      ['linkedHabitIds empty', () => makeValidChallengeDoc({ linkedHabitIds: [] })],
      [
        'linkedHabitIds 21 items',
        () =>
          makeValidChallengeDoc({
            linkedHabitIds: Array.from({ length: 21 }, (_, i) => `h${i + 1}`),
          }),
      ],
      [
        'linkedHabitIds duplicates',
        () => makeValidChallengeDoc({ linkedHabitIds: ['h1', 'h1'] }),
      ],
      [
        'linkedHabitIds bad first id',
        () => makeValidChallengeDoc({ linkedHabitIds: ['bad_1', 'h2'] }),
      ],
      [
        'linkedHabitIds bad last id',
        () => makeValidChallengeDoc({ linkedHabitIds: ['h1', 'bad_2'] }),
      ],
      [
        'extensionHistory wrong type (non-list)',
        () => makeValidChallengeDoc({ extensionHistory: 'none' }),
      ],
      [
        'non-empty extensionHistory on create',
        () =>
          makeValidChallengeDoc({
            extensionHistory: [
              {
                previousEndDate: '2026-05-30',
                newEndDate: '2026-06-05',
                extendedAt: CREATED_NOW,
              },
            ],
          }),
      ],
      ['updatedAt != createdAt on create', () => makeValidChallengeDoc({ updatedAt: UPDATED_NOW })],
      ['bad createdAt format', () => makeValidChallengeDoc({ createdAt: '2026-05-01' })],
      ['bad updatedAt format', () => makeValidChallengeDoc({ createdAt: CREATED_NOW, updatedAt: '2026-05-01' })],
    ])('denies challenge create with %s', async (_label, buildDoc) => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      await assertFails(
        setDoc(doc(ownerDb, `users/${OWNER_UID}/challenges/cInvalidCreate`), buildDoc()),
      )
    })

    it.each([
      ['startDate', (base) => ({ ...base, startDate: '2026-05-02' })],
      ['title', (base) => ({ ...base, title: 'Changed Title' })],
      ['description', (base) => ({ ...base, description: 'Changed Desc' })],
      ['successRule', (base) => ({ ...base, successRule: { type: 'minPercent', percent: 80 } })],
      ['linkedHabitIds', (base) => ({ ...base, linkedHabitIds: ['habitFixture2'] })],
      ['createdAt', (base) => ({ ...base, createdAt: '2026-04-30T08:00:00.000Z' })],
      ['updatedAt moving backwards', (base) => ({ ...base, status: 'abandoned', updatedAt: '2026-04-30T08:00:00.000Z' })],
    ])('denies updating immutable field or timestamp regression (%s)', async (_label, mutateDoc) => {
      const challenge = makeAppChallenge({ id: 'cImm' })
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cImm`)
      const baseDoc = challengeToDocument(challenge)

      await assertSucceeds(setDoc(ref, baseDoc))
      await assertFails(
        setDoc(ref, {
          updatedAt: UPDATED_NOW,
          ...mutateDoc(baseDoc),
        }),
      )
    })

    it('denies extending or re-abandoning an already abandoned challenge, or flipping abandoned back to active', async () => {
      const challenge = makeAppChallenge({
        id: 'cAbandonedFrozen',
        overrides: { startDate: '2026-05-01', durationDays: 10 },
      })
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cAbandonedFrozen`)
      await assertSucceeds(setDoc(ref, challengeToDocument(challenge)))

      const abandoned = abandonChallenge(challenge, { now: UPDATED_NOW }).challenge
      await assertSucceeds(setDoc(ref, challengeToDocument(abandoned)))

      // Extend attempt on abandoned challenge
      await assertFails(
        updateDoc(ref, {
          endDate: '2026-05-20',
          durationDays: 20,
          extensionHistory: [
            {
              previousEndDate: '2026-05-10',
              newEndDate: '2026-05-20',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      )

      // Abandon-again touch on abandoned challenge
      await assertFails(updateDoc(ref, { updatedAt: LATER_NOW }))

      // Flipping status from abandoned back to active
      await assertFails(updateDoc(ref, { status: 'active', updatedAt: LATER_NOW }))
    })

    it.each([
      [
        'endDate changed without appending extensionHistory',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extensionHistory grown by 2 items at once',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-30',
          durationDays: 30,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
            },
            {
              previousEndDate: '2026-05-25',
              newEndDate: '2026-05-30',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extensionHistory shrunk',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extensionHistory prefix mutated',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            {
              ...ext1Doc.extensionHistory[0],
              extendedAt: LATER_NOW,
            },
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'previousEndDate not matching old endDate',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-19',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'newEndDate not matching new endDate',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-26',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'durationDays not increased on extend',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 20,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extension item missing extendedAt key',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extension item with extra key',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
              extra: true,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extension item with invalid extendedAt format',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-25',
              extendedAt: '2026-05-20',
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extension item with bad date format',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-25',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026/05/20',
              newEndDate: '2026-05-25',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
      [
        'extension item with newEndDate <= previousEndDate',
        (ext1Doc) => ({
          ...ext1Doc,
          endDate: '2026-05-20',
          durationDays: 25,
          extensionHistory: [
            ...ext1Doc.extensionHistory,
            {
              previousEndDate: '2026-05-20',
              newEndDate: '2026-05-20',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      ],
    ])('denies malformed extend transition (%s)', async (_label, buildNextDoc) => {
      const challenge = makeAppChallenge({
        id: 'cBadExtend',
        overrides: { startDate: '2026-05-01', durationDays: 10 },
      })
      const ext1 = extendChallenge(
        challenge,
        { newEndDate: '2026-05-20' },
        { now: UPDATED_NOW, todayKey: '2026-05-02' },
      ).challenge
      const ext1Doc = challengeToDocument(ext1)

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cBadExtend`)
      await assertSucceeds(setDoc(ref, challengeToDocument(challenge)))
      await assertSucceeds(setDoc(ref, ext1Doc))

      await assertFails(setDoc(ref, buildNextDoc(ext1Doc)))
    })

    it('denies mutating a middle item of extensionHistory on update', async () => {
      const challenge = makeAppChallenge({
        id: 'cMidMutate',
        overrides: { startDate: '2026-05-01', durationDays: 10 },
      })
      const ext1 = extendChallenge(
        challenge,
        { newEndDate: '2026-05-15' },
        { now: CREATED_NOW, todayKey: '2026-05-02' },
      ).challenge
      const ext2 = extendChallenge(
        ext1,
        { newEndDate: '2026-05-20' },
        { now: UPDATED_NOW, todayKey: '2026-05-02' },
      ).challenge
      const ext3 = extendChallenge(
        ext2,
        { newEndDate: '2026-05-25' },
        { now: UPDATED_NOW, todayKey: '2026-05-02' },
      ).challenge
      const ext3Doc = challengeToDocument(ext3)

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/challenges/cMidMutate`),
          ext3Doc,
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/cMidMutate`)

      await assertFails(
        setDoc(ref, {
          ...ext3Doc,
          endDate: '2026-05-30',
          durationDays: 30,
          extensionHistory: [
            ext3Doc.extensionHistory[0],
            {
              ...ext3Doc.extensionHistory[1],
              extendedAt: LATER_NOW,
            },
            ext3Doc.extensionHistory[2],
            {
              previousEndDate: '2026-05-25',
              newEndDate: '2026-05-30',
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      )
    })

    it('denies growing extensionHistory past 50 items', async () => {
      let current = makeAppChallenge({
        id: 'c51Ext',
        overrides: { startDate: '2026-05-01', durationDays: 10 },
      })
      for (let i = 1; i <= 50; i += 1) {
        current = extendChallenge(
          current,
          { newEndDate: addDaysToDateKey('2026-05-10', i) },
          { now: UPDATED_NOW, todayKey: '2026-05-02' },
        ).challenge
      }
      const doc50 = challengeToDocument(current)

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/challenges/c51Ext`),
          doc50,
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const ref = doc(ownerDb, `users/${OWNER_UID}/challenges/c51Ext`)
      const nextEnd = addDaysToDateKey('2026-05-10', 51)
      await assertFails(
        setDoc(ref, {
          ...doc50,
          endDate: nextEnd,
          durationDays: current.durationDays + 1,
          extensionHistory: [
            ...doc50.extensionHistory,
            {
              previousEndDate: current.endDate,
              newEndDate: nextEnd,
              extendedAt: LATER_NOW,
            },
          ],
          updatedAt: LATER_NOW,
        }),
      )
    })

    it('denies deleting a challenge for both owner and non-owner', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), `users/${OWNER_UID}/challenges/cDel1`),
          makeValidChallengeDoc({}, { id: 'cDel1' }),
        )
      })

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore()
      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore()

      await assertFails(
        deleteDoc(doc(ownerDb, `users/${OWNER_UID}/challenges/cDel1`)),
      )
      await assertFails(
        deleteDoc(doc(otherDb, `users/${OWNER_UID}/challenges/cDel1`)),
      )
    })
  })
})
