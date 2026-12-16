import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { addDaysToDateKey } from '../../utils/date.js'
import { archiveHabit, createHabit } from '../habits/habitOperations.js'
import {
  CHALLENGE_LIFECYCLE_STATES,
  CHALLENGE_STATUSES,
  MAX_TOTAL_DURATION,
} from './challengeConstants.js'
import {
  abandonChallenge,
  createChallenge,
  deriveChallengeProgress,
  extendChallenge,
} from './challengeOperations.js'
import {
  LIFECYCLE_ICON_KEYS,
  LIFECYCLE_LABELS,
  formatProgressCounts,
  formatProgressLine,
  formatSuccessRule,
  getChallengeActions,
  getExtensionLimits,
  getLinkedHabitNames,
  shouldWarnAboutReevaluation,
  summarizeExtensions,
  toCreateChallengeInput,
} from './challengeView.js'

const TODAY = '2026-11-01'
const NOW = '2026-11-01T08:00:00.000Z'

function makeHabit({ id = 'h1', name = 'Run', status = 'active' } = {}) {
  const res = createHabit(
    {
      name,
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
  return status === 'archived'
    ? archiveHabit(res.habit, {
        todayKey: '2026-10-15',
        now: '2026-10-15T08:00:00.000Z',
      }).habit
    : res.habit
}

function makeChallenge(overrides = {}) {
  const h1 = makeHabit({ id: 'h1', name: 'Run' })
  const res = createChallenge(
    {
      title: 'Discipline 30',
      description: null,
      startDate: TODAY,
      durationDays: 30,
      successRule: { type: 'allDays' },
      linkedHabitIds: ['h1'],
      ...overrides,
    },
    { id: 'c1', now: NOW, todayKey: TODAY, habits: [h1] },
  )
  expect(res.ok).toBe(true)
  return res.challenge
}

describe('challengeView', () => {
  it('contains no React or Firebase imports', () => {
    const source = readFileSync(
      path.resolve(process.cwd(), 'src/features/challenges/challengeView.js'),
      'utf8',
    )
    expect(source).not.toMatch(/from\s+['"](?:react|firebase)/)
  })

  it('defines neutral lifecycle labels and icon keys for all 6 states', () => {
    expect(LIFECYCLE_LABELS).toEqual({
      upcoming: 'Upcoming',
      inProgress: 'In progress',
      succeeded: 'Succeeded',
      notSucceeded: 'Not succeeded',
      noEligibleDays: 'No eligible days',
      abandoned: 'Abandoned',
    })
    expect(Object.keys(LIFECYCLE_ICON_KEYS).sort()).toEqual(
      Object.values(CHALLENGE_LIFECYCLE_STATES).sort(),
    )
  })

  it('formats success rules', () => {
    expect(formatSuccessRule({ type: 'allDays' })).toBe(
      'Every day, every linked habit completed',
    )
    expect(formatSuccessRule({ type: 'minPercent', percent: 80 })).toBe(
      'At least 80% completed',
    )
  })

  it('formats progress lines without Intl across all lifecycles', () => {
    const challenge = makeChallenge({
      startDate: '2026-12-03',
      durationDays: 60,
    })

    expect(
      formatProgressLine({
        challenge,
        progress: {
          lifecycle: 'inProgress',
          dayNumber: 12,
          totalDays: 60,
        },
      }),
    ).toBe('Day 12 of 60')

    expect(
      formatProgressLine({
        challenge,
        progress: { lifecycle: 'upcoming' },
      }),
    ).toBe('Starts on 3 Dec 2026')

    for (const lifecycle of [
      'succeeded',
      'notSucceeded',
      'noEligibleDays',
      'abandoned',
    ]) {
      expect(
        formatProgressLine({ challenge, progress: { lifecycle } }),
      ).toBe('Ended on 31 Jan 2027')
    }
  })

  it('formats progress counts for zero eligible days, allDays, and minPercent rules', () => {
    expect(
      formatProgressCounts({
        daysCompleted: 0,
        eligibleHabitDays: 0,
        ratePercent: null,
      }),
    ).toBe('No eligible days yet')

    expect(
      formatProgressCounts(
        { daysCompleted: 1, eligibleHabitDays: 5, ratePercent: 100 },
        { successRule: { type: 'allDays' } },
      ),
    ).toBe('1 day completed')

    expect(
      formatProgressCounts(
        { daysCompleted: 8, eligibleHabitDays: 16, ratePercent: 87.5 },
        { successRule: { type: 'minPercent', percent: 80 } },
      ),
    ).toBe('8 days completed · Current rate 87.5%')
  })

  it('resolves linked habit names preserving order, archived flag, and unavailable placeholder without mutation', () => {
    const h1 = makeHabit({ id: 'h1', name: 'Run' })
    const h2 = makeHabit({ id: 'h2', name: 'Read', status: 'archived' })
    const challenge = {
      ...makeChallenge(),
      linkedHabitIds: ['h1', 'missingId', 'h2'],
    }
    const challengeSnap = JSON.parse(JSON.stringify(challenge))
    const habits = [h2, h1]
    const habitsSnap = JSON.parse(JSON.stringify(habits))

    expect(getLinkedHabitNames({ challenge, habits })).toEqual([
      { habitId: 'h1', name: 'Run', isUnavailable: false, isArchived: false },
      {
        habitId: 'missingId',
        name: 'Habit unavailable',
        isUnavailable: true,
        isArchived: false,
      },
      { habitId: 'h2', name: 'Read', isUnavailable: false, isArchived: true },
    ])
    expect(challenge).toEqual(challengeSnap)
    expect(habits).toEqual(habitsSnap)
  })

  it('converts form values with presets, custom, empty->null description, and NaN for blank/bad numbers', () => {
    const presetForm = {
      title: '  My Challenge ',
      description: '   ',
      startDate: '2026-11-01',
      durationPreset: '45',
      customDurationDays: '12',
      ruleType: 'allDays',
      percent: '80',
      linkedHabitIds: ['h1'],
    }
    const snap = JSON.parse(JSON.stringify(presetForm))

    expect(toCreateChallengeInput(presetForm)).toEqual({
      title: '  My Challenge ',
      description: null,
      startDate: '2026-11-01',
      durationDays: 45,
      successRule: { type: 'allDays' },
      linkedHabitIds: ['h1'],
    })
    expect(presetForm).toEqual(snap)

    const customForm = {
      ...presetForm,
      description: ' Keep going ',
      durationPreset: 'custom',
      customDurationDays: '21',
      ruleType: 'minPercent',
      percent: '85',
    }
    expect(toCreateChallengeInput(customForm)).toEqual({
      title: '  My Challenge ',
      description: 'Keep going',
      startDate: '2026-11-01',
      durationDays: 21,
      successRule: { type: 'minPercent', percent: 85 },
      linkedHabitIds: ['h1'],
    })

    const badNumbers = toCreateChallengeInput({
      ...presetForm,
      durationPreset: 'custom',
      customDurationDays: '',
      ruleType: 'minPercent',
      percent: 'abc',
    })
    expect(Number.isNaN(badNumbers.durationDays)).toBe(true)
    expect(Number.isNaN(badNumbers.successRule.percent)).toBe(true)
  })

  it('computes extension limits and canExtend around 730-day boundaries (729, 730, and > 730)', () => {
    const startDate = '2026-11-01'
    const maxAllowed = addDaysToDateKey(startDate, MAX_TOTAL_DURATION - 1)

    const at729 = {
      ...makeChallenge({ startDate }),
      durationDays: 729,
      endDate: addDaysToDateKey(startDate, 728),
    }
    expect(getExtensionLimits(at729)).toEqual({
      min: maxAllowed,
      max: maxAllowed,
      canExtend: true,
    })

    const at730 = {
      ...makeChallenge({ startDate }),
      durationDays: 730,
      endDate: maxAllowed,
    }
    expect(getExtensionLimits(at730)).toEqual({
      min: addDaysToDateKey(maxAllowed, 1),
      max: maxAllowed,
      canExtend: false,
    })

    const above730 = {
      ...makeChallenge({ startDate }),
      durationDays: 731,
      endDate: addDaysToDateKey(startDate, 730),
    }
    expect(getExtensionLimits(above730).canExtend).toBe(false)
  })

  it('summarizes extensions cleanly', () => {
    const c0 = makeChallenge({ startDate: '2026-11-01', durationDays: 10 })
    expect(summarizeExtensions(c0)).toBeNull()

    const c1 = extendChallenge(
      c0,
      { newEndDate: '2026-11-20' },
      { now: '2026-11-05T08:00:00.000Z', todayKey: TODAY },
    ).challenge
    expect(summarizeExtensions(c1)).toBe(
      'Extended 1 time · Last extended 10 Nov 2026 → 20 Nov 2026',
    )

    const c2 = extendChallenge(
      c1,
      { newEndDate: '2026-11-30' },
      { now: '2026-11-06T08:00:00.000Z', todayKey: TODAY },
    ).challenge
    expect(summarizeExtensions(c2)).toBe(
      'Extended 2 times · Last extended 20 Nov 2026 → 30 Nov 2026',
    )
  })

  it('derives Extend and Abandon permissions across every status and lifecycle combination', () => {
    const active = makeChallenge()
    const abandoned = abandonChallenge(active, {
      now: '2026-11-02T08:00:00.000Z',
    }).challenge

    expect(
      getChallengeActions({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.UPCOMING,
      }),
    ).toEqual({ canExtend: true, canAbandon: true })

    expect(
      getChallengeActions({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS,
      }),
    ).toEqual({ canExtend: true, canAbandon: true })

    for (const finishedLifecycle of [
      CHALLENGE_LIFECYCLE_STATES.SUCCEEDED,
      CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED,
      CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS,
    ]) {
      expect(
        getChallengeActions({
          challenge: active,
          lifecycle: finishedLifecycle,
        }),
      ).toEqual({ canExtend: true, canAbandon: false })
    }

    expect(() =>
      getChallengeActions({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.ABANDONED,
      }),
    ).toThrow(/inconsistent/i)

    // Authoritative abandoned status always hides both actions regardless of lifecycle
    for (const lifecycle of Object.values(CHALLENGE_LIFECYCLE_STATES)) {
      expect(
        getChallengeActions({ challenge: abandoned, lifecycle }),
      ).toEqual({ canExtend: false, canAbandon: false })
    }

    expect(() =>
      getChallengeActions({
        challenge: { ...active, status: 'unknown' },
        lifecycle: CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS,
      }),
    ).toThrow()
    expect(() =>
      getChallengeActions({ challenge: active, lifecycle: 'unknown' }),
    ).toThrow()
  })

  it('warns about re-evaluation only when extending a finished active challenge', () => {
    const active = makeChallenge()
    const abandoned = abandonChallenge(active, {
      now: '2026-11-02T08:00:00.000Z',
    }).challenge

    expect(
      shouldWarnAboutReevaluation({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.UPCOMING,
      }),
    ).toBe(false)
    expect(
      shouldWarnAboutReevaluation({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS,
      }),
    ).toBe(false)

    for (const finishedLifecycle of [
      CHALLENGE_LIFECYCLE_STATES.SUCCEEDED,
      CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED,
      CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS,
    ]) {
      expect(
        shouldWarnAboutReevaluation({
          challenge: active,
          lifecycle: finishedLifecycle,
        }),
      ).toBe(true)
    }

    expect(() =>
      shouldWarnAboutReevaluation({
        challenge: active,
        lifecycle: CHALLENGE_LIFECYCLE_STATES.ABANDONED,
      }),
    ).toThrow(/inconsistent/i)

    for (const lifecycle of Object.values(CHALLENGE_LIFECYCLE_STATES)) {
      expect(
        shouldWarnAboutReevaluation({ challenge: abandoned, lifecycle }),
      ).toBe(false)
    }
  })

  it('offers Extend (with getExtensionLimits bounds) for finished active challenges under 730 days and uses getExtensionLimits for date min/max in ChallengeCard', () => {
    const h1 = makeHabit({ id: 'h1', name: 'Run' })
    const challenge = makeChallenge({
      startDate: '2026-11-01',
      durationDays: 10,
    })

    // In-progress challenge (endDate 2026-11-10, todayKey 2026-11-05)
    const inProgress = deriveChallengeProgress({
      challenge,
      habits: [h1],
      logsByDate: {},
      todayKey: '2026-11-05',
    })
    expect(inProgress.lifecycle).toBe(CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS)
    const inProgressLimits = getExtensionLimits(challenge)
    expect(inProgressLimits).toEqual({
      min: '2026-11-11',
      max: addDaysToDateKey('2026-11-01', MAX_TOTAL_DURATION - 1),
      canExtend: true,
    })
    expect(
      getChallengeActions({
        challenge,
        lifecycle: inProgress.lifecycle,
      }),
    ).toEqual({ canExtend: true, canAbandon: true })

    // Finished challenge (endDate 2026-11-10, todayKey 2026-11-15) under 730 days
    const finished = deriveChallengeProgress({
      challenge,
      habits: [h1],
      logsByDate: {},
      todayKey: '2026-11-15',
    })
    expect(finished.lifecycle).toBe(CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED)
    expect(challenge.status).toBe(CHALLENGE_STATUSES.ACTIVE)
    const finishedLimits = getExtensionLimits(challenge)
    expect(finishedLimits).toEqual(inProgressLimits)
    expect(
      getChallengeActions({
        challenge,
        lifecycle: finished.lifecycle,
      }),
    ).toEqual({ canExtend: true, canAbandon: false })
    expect(
      shouldWarnAboutReevaluation({
        challenge,
        lifecycle: finished.lifecycle,
      }),
    ).toBe(true)

    // Verify ChallengeCard reads extend input min/max directly from getExtensionLimits
    const cardSource = readFileSync(
      path.resolve(
        process.cwd(),
        'src/features/challenges/components/ChallengeCard.jsx',
      ),
      'utf8',
    )
    expect(cardSource).toMatch(/min=\{extensionLimits\.min\}/)
    expect(cardSource).toMatch(/max=\{extensionLimits\.max\}/)
    expect(cardSource).toContain(
      'Extending a finished challenge re-evaluates its result over the',
    )
  })
})
