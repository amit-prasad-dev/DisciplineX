import { describe, expect, it } from 'vitest'
import { addDaysToDateKey } from '../../utils/date.js'
import { saveDailyLog } from '../dailyTracking/dailyLogOperations.js'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import {
  MAX_CHALLENGES,
  MAX_EXTENSIONS,
  MAX_TOTAL_DURATION,
} from './challengeConstants.js'
import {
  abandonChallenge,
  createChallenge,
  createChallengeInList,
  deriveChallengeProgress,
  extendChallenge,
  pickActiveChallenge,
  validateChallengeInput,
} from './challengeOperations.js'

const TODAY = '2026-11-01'
const NOW = '2026-11-01T08:00:00.000Z'

function makeHabit({
  id = 'habit1',
  name = 'Run',
  startDate = '2026-10-01',
  endDate = null,
  frequencyType = 'daily',
  scheduledWeekdays = [],
  status = 'active',
} = {}) {
  const res = createHabit(
    {
      name,
      description: '',
      category: 'Fitness',
      icon: null,
      targetTimeLabel: null,
      startDate,
      endDate,
      frequencyType,
      scheduledWeekdays,
      targetType: 'boolean',
      targetUnit: null,
    },
    { id, now: '2026-10-01T00:00:00.000Z' },
  )
  expect(res.ok).toBe(true)
  if (status === 'archived') {
    return archiveHabit(res.habit, {
      todayKey: startDate,
      now: '2026-10-02T00:00:00.000Z',
    }).habit
  }
  return res.habit
}

function makeBaseInput(overrides = {}) {
  return {
    title: '30-Day Discipline',
    description: 'Stay consistent',
    startDate: TODAY,
    durationDays: 30,
    successRule: { type: 'allDays' },
    linkedHabitIds: ['habit1'],
    ...overrides,
  }
}

function addCompletedLog(logsByDate, habit, dateKey, todayKey = dateKey) {
  const res = saveDailyLog(
    { habit, dateKey, input: { completed: true } },
    { todayKey, now: `${dateKey}T10:00:00.000Z` },
  )
  expect(res.ok).toBe(true)
  if (!logsByDate[dateKey]) {
    logsByDate[dateKey] = {}
  }
  logsByDate[dateKey][habit.id] = res.log
}

describe('validateChallengeInput & createChallenge', () => {
  it('creates an active challenge with normalized fields, computed endDate, empty history, and audit timestamps', () => {
    const habits = [makeHabit({ id: 'habit1' })]
    const res = createChallenge(
      makeBaseInput({
        title: '  Read Daily  ',
        description: '   ',
        durationDays: 4,
        successRule: { type: 'minPercent', percent: 75 },
      }),
      { id: 'chal1', now: NOW, todayKey: TODAY, habits },
    )

    expect(res).toEqual({
      ok: true,
      challenge: {
        id: 'chal1',
        schemaVersion: 1,
        title: 'Read Daily',
        description: null,
        startDate: '2026-11-01',
        durationDays: 4,
        endDate: '2026-11-04',
        status: 'active',
        successRule: { type: 'minPercent', percent: 75 },
        linkedHabitIds: ['habit1'],
        extensionHistory: [],
        createdAt: NOW,
        updatedAt: NOW,
      },
    })
  })

  it('validates title and description boundaries', () => {
    const habits = [makeHabit({ id: 'habit1' })]

    expect(
      validateChallengeInput(makeBaseInput({ title: '   ' }), {
        todayKey: TODAY,
        habits,
      }).errors.title,
    ).toBeTruthy()

    expect(
      validateChallengeInput(makeBaseInput({ title: 'a'.repeat(80) }), {
        todayKey: TODAY,
        habits,
      }).ok,
    ).toBe(true)

    expect(
      validateChallengeInput(makeBaseInput({ title: 'a'.repeat(81) }), {
        todayKey: TODAY,
        habits,
      }).errors.title,
    ).toBeTruthy()

    expect(
      validateChallengeInput(
        makeBaseInput({ description: 'b'.repeat(300) }),
        { todayKey: TODAY, habits },
      ).ok,
    ).toBe(true)

    expect(
      validateChallengeInput(
        makeBaseInput({ description: 'b'.repeat(301) }),
        { todayKey: TODAY, habits },
      ).errors.description,
    ).toBeTruthy()
  })

  it('validates startDate bounds (today, today+365 allowed; yesterday and today+366 refused)', () => {
    const habits = [makeHabit({ id: 'habit1' })]

    expect(
      validateChallengeInput(makeBaseInput({ startDate: TODAY }), {
        todayKey: TODAY,
        habits,
      }).ok,
    ).toBe(true)
    expect(
      validateChallengeInput(
        makeBaseInput({ startDate: addDaysToDateKey(TODAY, 365) }),
        { todayKey: TODAY, habits },
      ).ok,
    ).toBe(true)

    expect(
      validateChallengeInput(
        makeBaseInput({ startDate: addDaysToDateKey(TODAY, -1) }),
        { todayKey: TODAY, habits },
      ).errors.startDate,
    ).toBeTruthy()
    expect(
      validateChallengeInput(
        makeBaseInput({ startDate: addDaysToDateKey(TODAY, 366) }),
        { todayKey: TODAY, habits },
      ).errors.startDate,
    ).toBeTruthy()
  })

  it('validates durationDays (1 and 365 allowed; 0, 366, 1.5 refused) and successRule', () => {
    const habits = [makeHabit({ id: 'habit1' })]

    expect(
      validateChallengeInput(makeBaseInput({ durationDays: 1 }), {
        todayKey: TODAY,
        habits,
      }).ok,
    ).toBe(true)
    expect(
      validateChallengeInput(makeBaseInput({ durationDays: 365 }), {
        todayKey: TODAY,
        habits,
      }).ok,
    ).toBe(true)

    for (const badDuration of [0, -1, 366, 1.5, '30']) {
      expect(
        validateChallengeInput(
          makeBaseInput({ durationDays: badDuration }),
          { todayKey: TODAY, habits },
        ).errors.durationDays,
      ).toBeTruthy()
    }

    expect(
      validateChallengeInput(
        makeBaseInput({ successRule: { type: 'minPercent', percent: 50 } }),
        { todayKey: TODAY, habits },
      ).ok,
    ).toBe(true)
    expect(
      validateChallengeInput(
        makeBaseInput({ successRule: { type: 'minPercent', percent: 100 } }),
        { todayKey: TODAY, habits },
      ).ok,
    ).toBe(true)

    for (const badRule of [
      null,
      { type: 'other' },
      { type: 'allDays', extra: 1 },
      { type: 'minPercent', percent: 49 },
      { type: 'minPercent', percent: 101 },
      { type: 'minPercent', percent: 75.5 },
    ]) {
      expect(
        validateChallengeInput(makeBaseInput({ successRule: badRule }), {
          todayKey: TODAY,
          habits,
        }).errors.successRule,
      ).toBeTruthy()
    }
  })

  it('validates linkedHabitIds (1..20 active, unique; rejects 0, 21, duplicates, archived, unknown)', () => {
    const habits21 = Array.from({ length: 21 }, (_, idx) =>
      makeHabit({ id: `h${idx + 1}` }),
    )
    const archived = makeHabit({ id: 'hArch', status: 'archived' })
    const habits = [...habits21, archived]

    expect(
      validateChallengeInput(
        makeBaseInput({
          linkedHabitIds: habits21.slice(0, 20).map((h) => h.id),
        }),
        { todayKey: TODAY, habits },
      ).ok,
    ).toBe(true)

    expect(
      validateChallengeInput(makeBaseInput({ linkedHabitIds: [] }), {
        todayKey: TODAY,
        habits,
      }).errors.linkedHabitIds,
    ).toBeTruthy()

    expect(
      validateChallengeInput(
        makeBaseInput({ linkedHabitIds: habits21.map((h) => h.id) }),
        { todayKey: TODAY, habits },
      ).errors.linkedHabitIds,
    ).toBeTruthy()

    expect(
      validateChallengeInput(makeBaseInput({ linkedHabitIds: ['h1', 'h1'] }), {
        todayKey: TODAY,
        habits,
      }).errors.linkedHabitIds,
    ).toBeTruthy()

    expect(
      validateChallengeInput(makeBaseInput({ linkedHabitIds: ['hArch'] }), {
        todayKey: TODAY,
        habits,
      }).errors.linkedHabitIds,
    ).toBeTruthy()

    expect(
      validateChallengeInput(makeBaseInput({ linkedHabitIds: ['unknownId'] }), {
        todayKey: TODAY,
        habits,
      }).errors.linkedHabitIds,
    ).toBeTruthy()
  })

  it('createChallengeInList enforces the 50-challenge cap including invalidCount', () => {
    const habits = [makeHabit({ id: 'habit1' })]
    const existing = Array.from({ length: MAX_CHALLENGES }, (_, idx) => ({
      id: `c${idx}`,
    }))

    expect(
      createChallengeInList(existing, makeBaseInput(), {
        id: 'c51',
        now: NOW,
        todayKey: TODAY,
        habits,
      }),
    ).toEqual({
      ok: false,
      errors: { form: "You've reached the limit of 50 challenges." },
    })

    expect(
      createChallengeInList(existing.slice(0, 48), makeBaseInput(), {
        id: 'c49',
        now: NOW,
        todayKey: TODAY,
        habits,
        invalidCount: 2,
      }),
    ).toEqual({
      ok: false,
      errors: { form: "You've reached the limit of 50 challenges." },
    })
  })
})

describe('extendChallenge & abandonChallenge', () => {
  it('extends validly (including after endDate has passed), chains history, enforces max(updatedAt, now), 730 cap, and 50 extensions cap', () => {
    const habits = [makeHabit({ id: 'habit1' })]
    const created = createChallenge(makeBaseInput({ durationDays: 10 }), {
      id: 'c1',
      now: '2026-11-01T08:00:00.000Z',
      todayKey: TODAY,
      habits,
    }).challenge // start 2026-11-01, end 2026-11-10

    // Valid extension AFTER endDate has passed, with clock skew (earlier now keeps existing updatedAt)
    const ext1 = extendChallenge(
      created,
      { newEndDate: '2026-11-20' },
      { now: '2026-10-30T00:00:00.000Z', todayKey: '2026-11-15' },
    )
    expect(ext1.ok).toBe(true)
    expect(ext1.challenge.endDate).toBe('2026-11-20')
    expect(ext1.challenge.durationDays).toBe(20)
    expect(ext1.challenge.updatedAt).toBe('2026-11-01T08:00:00.000Z')
    expect(ext1.challenge.extensionHistory).toEqual([
      {
        previousEndDate: '2026-11-10',
        newEndDate: '2026-11-20',
        extendedAt: '2026-10-30T00:00:00.000Z',
      },
    ])

    // Equal or earlier newEndDate rejected
    expect(
      extendChallenge(
        ext1.challenge,
        { newEndDate: '2026-11-20' },
        { now: NOW, todayKey: TODAY },
      ).ok,
    ).toBe(false)
    expect(
      extendChallenge(
        ext1.challenge,
        { newEndDate: '2026-11-19' },
        { now: NOW, todayKey: TODAY },
      ).ok,
    ).toBe(false)

    // Total 730 days allowed, 731 days refused
    const maxAllowedEndDate = addDaysToDateKey(
      created.startDate,
      MAX_TOTAL_DURATION - 1,
    )
    const tooLongEndDate = addDaysToDateKey(created.startDate, MAX_TOTAL_DURATION)
    expect(
      extendChallenge(
        ext1.challenge,
        { newEndDate: tooLongEndDate },
        { now: NOW, todayKey: TODAY },
      ).ok,
    ).toBe(false)
    const at730 = extendChallenge(
      ext1.challenge,
      { newEndDate: maxAllowedEndDate },
      { now: '2026-11-02T00:00:00.000Z', todayKey: TODAY },
    )
    expect(at730.ok).toBe(true)
    expect(at730.challenge.durationDays).toBe(730)

    // 50 extensions cap refused
    const atMaxExtensions = {
      ...created,
      extensionHistory: Array.from({ length: MAX_EXTENSIONS }, (_, idx) => ({
        previousEndDate: addDaysToDateKey('2026-11-10', idx),
        newEndDate: addDaysToDateKey('2026-11-11', idx),
        extendedAt: NOW,
      })),
    }
    expect(
      extendChallenge(
        atMaxExtensions,
        { newEndDate: '2027-02-01' },
        { now: NOW, todayKey: TODAY },
      ).ok,
    ).toBe(false)
  })

  it('abandons idempotently and refuses extending abandoned challenges', () => {
    const habits = [makeHabit({ id: 'habit1' })]
    const created = createChallenge(makeBaseInput({ durationDays: 10 }), {
      id: 'c1',
      now: NOW,
      todayKey: TODAY,
      habits,
    }).challenge

    const abandoned = abandonChallenge(created, {
      now: '2026-11-05T12:00:00.000Z',
    })
    expect(abandoned.ok).toBe(true)
    expect(abandoned.challenge.status).toBe('abandoned')
    expect(abandoned.challenge.updatedAt).toBe('2026-11-05T12:00:00.000Z')

    const idempotent = abandonChallenge(abandoned.challenge, {
      now: '2026-11-06T12:00:00.000Z',
    })
    expect(idempotent.ok).toBe(true)
    expect(idempotent.challenge).toBe(abandoned.challenge)

    expect(
      extendChallenge(
        abandoned.challenge,
        { newEndDate: '2026-11-20' },
        { now: NOW, todayKey: TODAY },
      ),
    ).toEqual({
      ok: false,
      errors: { form: 'Abandoned challenges cannot be extended.' },
    })
  })
})

describe('deriveChallengeProgress & pickActiveChallenge', () => {
  it('computes dayNumber and daysRemaining safely (never negative/NaN) across upcoming, first day, last day, after end, and abandoned timing', () => {
    const habit = makeHabit({ id: 'habit1', startDate: '2026-11-01' })
    const challenge = createChallenge(
      makeBaseInput({ startDate: '2026-11-10', durationDays: 5 }),
      { id: 'c1', now: NOW, todayKey: TODAY, habits: [habit] },
    ).challenge // 2026-11-10 .. 2026-11-14

    // Upcoming
    const upcoming = deriveChallengeProgress({
      challenge,
      habits: [habit],
      logsByDate: {},
      todayKey: '2026-11-05',
    })
    expect(upcoming).toEqual({
      lifecycle: 'upcoming',
      totalDays: 5,
      dayNumber: null,
      daysRemaining: 5,
      closedDays: 0,
      daysCompleted: 0,
      eligibleHabitDays: 0,
      completedHabitDays: 0,
      ratePercent: null,
    })

    // First day (today === startDate, no early outcome even when today completed)
    const firstDayLogs = {}
    addCompletedLog(firstDayLogs, habit, '2026-11-10')
    const firstDay = deriveChallengeProgress({
      challenge,
      habits: [habit],
      logsByDate: firstDayLogs,
      todayKey: '2026-11-10',
    })
    expect(firstDay).toEqual({
      lifecycle: 'inProgress',
      totalDays: 5,
      dayNumber: 1,
      daysRemaining: 4,
      closedDays: 0,
      daysCompleted: 0,
      eligibleHabitDays: 0,
      completedHabitDays: 0,
      ratePercent: null,
    })

    // Last day (today === endDate, still inProgress with NO early outcome)
    const logsToDay4 = {}
    for (const d of ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14']) {
      addCompletedLog(logsToDay4, habit, d)
    }
    const lastDay = deriveChallengeProgress({
      challenge,
      habits: [habit],
      logsByDate: logsToDay4,
      todayKey: '2026-11-14',
    })
    expect(lastDay).toEqual({
      lifecycle: 'inProgress',
      totalDays: 5,
      dayNumber: 5,
      daysRemaining: 0,
      closedDays: 4,
      daysCompleted: 4,
      eligibleHabitDays: 4,
      completedHabitDays: 4,
      ratePercent: 100,
    })

    // Day after end (succeeded)
    const afterEnd = deriveChallengeProgress({
      challenge,
      habits: [habit],
      logsByDate: logsToDay4,
      todayKey: '2026-11-15',
    })
    expect(afterEnd).toEqual({
      lifecycle: 'succeeded',
      totalDays: 5,
      dayNumber: null,
      daysRemaining: 0,
      closedDays: 5,
      daysCompleted: 5,
      eligibleHabitDays: 5,
      completedHabitDays: 5,
      ratePercent: 100,
    })

    // Abandoned before start, in progress, and after end
    const abandoned = abandonChallenge(challenge, { now: NOW }).challenge
    const abBefore = deriveChallengeProgress({
      challenge: abandoned,
      habits: [habit],
      logsByDate: {},
      todayKey: '2026-11-05',
    })
    expect(abBefore.lifecycle).toBe('abandoned')
    expect(abBefore.dayNumber).toBeNull()
    expect(abBefore.daysRemaining).toBe(5)

    const abDuring = deriveChallengeProgress({
      challenge: abandoned,
      habits: [habit],
      logsByDate: logsToDay4,
      todayKey: '2026-11-12',
    })
    expect(abDuring.lifecycle).toBe('abandoned')
    expect(abDuring.dayNumber).toBeNull()
    expect(abDuring.daysRemaining).toBe(2)
    expect(abDuring.completedHabitDays).toBe(2)

    const abAfter = deriveChallengeProgress({
      challenge: abandoned,
      habits: [habit],
      logsByDate: logsToDay4,
      todayKey: '2026-11-20',
    })
    expect(abAfter.lifecycle).toBe('abandoned')
    expect(abAfter.dayNumber).toBeNull()
    expect(abAfter.daysRemaining).toBe(0)
    expect(abAfter.completedHabitDays).toBe(5)
  })

  it('evaluates allDays, minPercent (exact threshold vs 1 below), noEligibleDays, archive gaps, legacy archived, unknown ids, missing logs, and extended ranges', () => {
    const daily = makeHabit({ id: 'hDaily', startDate: '2026-11-01' })
    const monOnly = makeHabit({
      id: 'hMon',
      startDate: '2026-11-01',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon'],
    })
    const legacyArchived = {
      ...makeHabit({ id: 'hLegacy', startDate: '2026-11-01' }),
      status: 'archived',
      archivePeriods: [],
    }
    const openArchived = archiveHabit(
      makeHabit({ id: 'hArch', startDate: '2026-11-01' }),
      { todayKey: '2026-11-03', now: '2026-11-03T10:00:00.000Z' },
    ).habit

    // Challenge starting Mon 2026-11-02 for 4 days (Nov 2, 3, 4, 5)
    // Link active daily + monOnly + unknown 'hMissing' + legacy (created directly cleanly)
    const minPercent75 = createChallenge(
      makeBaseInput({
        startDate: '2026-11-02',
        durationDays: 4,
        successRule: { type: 'minPercent', percent: 75 },
        linkedHabitIds: ['hDaily'],
      }),
      { id: 'cMin75', now: NOW, todayKey: TODAY, habits: [daily] },
    ).challenge

    // 3 of 4 closed days completed => exactly 75% -> succeeded
    const logs3of4 = {}
    addCompletedLog(logs3of4, daily, '2026-11-02')
    addCompletedLog(logs3of4, daily, '2026-11-03')
    addCompletedLog(logs3of4, daily, '2026-11-04')
    // Nov 5 missing -> counts as missed

    const exactPass = deriveChallengeProgress({
      challenge: minPercent75,
      habits: [daily],
      logsByDate: logs3of4,
      todayKey: '2026-11-06',
    })
    expect(exactPass.lifecycle).toBe('succeeded')
    expect(exactPass.ratePercent).toBe(75)
    expect(exactPass.daysCompleted).toBe(3)

    // allDays on same 3/4 logs -> notSucceeded
    const allDays = {
      ...minPercent75,
      successRule: { type: 'allDays' },
    }
    expect(
      deriveChallengeProgress({
        challenge: allDays,
        habits: [daily],
        logsByDate: logs3of4,
        todayKey: '2026-11-06',
      }).lifecycle,
    ).toBe('notSucceeded')

    // Threshold 76% on 3/4 -> notSucceeded
    const minPercent76 = {
      ...minPercent75,
      successRule: { type: 'minPercent', percent: 76 },
    }
    expect(
      deriveChallengeProgress({
        challenge: minPercent76,
        habits: [daily],
        logsByDate: logs3of4,
        todayKey: '2026-11-06',
      }).lifecycle,
    ).toBe('notSucceeded')

    // Days with no eligible habit excluded, archive period gap skipped, legacy & unknown skipped
    const mixedChallenge = {
      ...minPercent75,
      startDate: '2026-11-03', // Tue..Fri -> monOnly never eligible here
      endDate: '2026-11-06',
      linkedHabitIds: ['hMon', 'hArch', 'hLegacy', 'hUnknown'],
    }
    // Only hArch is eligible and only if archived on 2026-11-03 (already open from 11-03 => 0 eligible days!)
    const noEligible = deriveChallengeProgress({
      challenge: mixedChallenge,
      habits: [monOnly, openArchived, legacyArchived],
      logsByDate: {},
      todayKey: '2026-11-10',
    })
    expect(noEligible.eligibleHabitDays).toBe(0)
    expect(noEligible.ratePercent).toBeNull()
    expect(noEligible.lifecycle).toBe('noEligibleDays')

    // Archive period gap on active habit excludes dates in [from, to) from denominator & numerator
    const gappedDaily = {
      ...daily,
      archivePeriods: [{ from: '2026-11-03', to: '2026-11-05' }],
    }
    const gappedLogs = {}
    addCompletedLog(gappedLogs, daily, '2026-11-02')
    addCompletedLog(gappedLogs, daily, '2026-11-05')
    const gappedProgress = deriveChallengeProgress({
      challenge: {
        ...minPercent75,
        successRule: { type: 'allDays' },
      },
      habits: [gappedDaily],
      logsByDate: gappedLogs,
      todayKey: '2026-11-06',
    })
    expect(gappedProgress.eligibleHabitDays).toBe(2)
    expect(gappedProgress.completedHabitDays).toBe(2)
    expect(gappedProgress.daysCompleted).toBe(2)
    expect(gappedProgress.lifecycle).toBe('succeeded')

    // Extended challenge evaluates across the extended endDate range
    const extended = extendChallenge(
      { ...minPercent75, durationDays: 2, endDate: '2026-11-03' },
      { newEndDate: '2026-11-05' },
      { now: NOW, todayKey: '2026-11-04' },
    ).challenge
    const extProgress = deriveChallengeProgress({
      challenge: extended,
      habits: [daily],
      logsByDate: logs3of4,
      todayKey: '2026-11-06',
    })
    expect(extProgress.closedDays).toBe(4)
    expect(extProgress.eligibleHabitDays).toBe(4)
    expect(extProgress.completedHabitDays).toBe(3)
  })

  it('pickActiveChallenge chooses earliest-endDate inProgress, else earliest-startDate upcoming, else null', () => {
    const cDone = { id: 'cDone', startDate: '2026-10-01', endDate: '2026-10-10' }
    const cAb = { id: 'cAb', startDate: '2026-11-01', endDate: '2026-11-05' }
    const cInProgLate = { id: 'cLate', startDate: '2026-11-01', endDate: '2026-11-20' }
    const cInProgSoon = { id: 'cSoon', startDate: '2026-11-01', endDate: '2026-11-10' }
    const cUpLate = { id: 'cUpLate', startDate: '2026-12-10', endDate: '2026-12-20' }
    const cUpSoon = { id: 'cUpSoon', startDate: '2026-12-01', endDate: '2026-12-15' }

    const progressById = {
      cDone: { lifecycle: 'succeeded' },
      cAb: { lifecycle: 'abandoned' },
      cLate: { lifecycle: 'inProgress' },
      cSoon: { lifecycle: 'inProgress' },
      cUpLate: { lifecycle: 'upcoming' },
      cUpSoon: { lifecycle: 'upcoming' },
    }

    expect(
      pickActiveChallenge({
        challenges: [cDone, cAb, cInProgLate, cUpSoon, cInProgSoon, cUpLate],
        progressById,
      }),
    ).toBe(cInProgSoon)

    expect(
      pickActiveChallenge({
        challenges: [cDone, cAb, cUpLate, cUpSoon],
        progressById,
      }),
    ).toBe(cUpSoon)

    expect(
      pickActiveChallenge({
        challenges: [cDone, cAb],
        progressById,
      }),
    ).toBeNull()
  })
})
