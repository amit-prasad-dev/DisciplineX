import { describe, expect, it } from 'vitest'
import { createHabit, updateHabitScheduleOrTarget } from '../habits/habitOperations.js'
import {
  getDashboardContentState,
  getHabitsScheduledOn,
} from './scheduledHabits.js'

function makeHabit(id, overrides = {}) {
  const result = createHabit(
    {
      name: `Habit ${id}`,
      description: null,
      category: 'Learning',
      icon: null,
      targetTimeLabel: null,
      startDate: '2026-11-01',
      endDate: null,
      frequencyType: 'daily',
      scheduledWeekdays: [],
      targetType: 'boolean',
      targetValue: null,
      targetUnit: null,
      ...overrides,
    },
    { id, now: '2026-11-01T08:00:00.000Z' },
  )
  expect(result.ok).toBe(true)
  return result.habit
}

describe('getHabitsScheduledOn', () => {
  it('excludes archived habits even when dates and frequency match', () => {
    const active = makeHabit('active-1')
    const archived = { ...makeHabit('archived-1'), status: 'archived' }

    const result = getHabitsScheduledOn([active, archived], '2026-11-15')
    expect(result.map((h) => h.id)).toEqual(['active-1'])
  })

  it('excludes habits not yet started and habits ended before dateKey', () => {
    const notStarted = makeHabit('future', { startDate: '2026-11-20' })
    const endedBefore = makeHabit('ended', {
      startDate: '2026-11-01',
      endDate: '2026-11-14',
    })

    expect(getHabitsScheduledOn([notStarted, endedBefore], '2026-11-15')).toEqual(
      [],
    )
  })

  it('includes a habit when endDate equals dateKey', () => {
    const endsToday = makeHabit('ends-today', {
      startDate: '2026-11-01',
      endDate: '2026-11-15',
    })

    expect(
      getHabitsScheduledOn([endsToday], '2026-11-15').map((h) => h.id),
    ).toEqual(['ends-today'])
  })

  it('filters selected_weekdays against matching vs non-matching weekdays (including Sunday edge)', () => {
    // 2026-11-29 is a Sunday
    const sundayHabit = makeHabit('sun-only', {
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['sun'],
    })
    const mwfHabit = makeHabit('mwf', {
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon', 'wed', 'fri'],
    })

    expect(
      getHabitsScheduledOn([sundayHabit, mwfHabit], '2026-11-29').map(
        (h) => h.id,
      ),
    ).toEqual(['sun-only'])

    // 2026-11-25 is a Wednesday
    expect(
      getHabitsScheduledOn([sundayHabit, mwfHabit], '2026-11-25').map(
        (h) => h.id,
      ),
    ).toEqual(['mwf'])
  })

  it('includes daily habits within range', () => {
    const daily = makeHabit('daily-1', { startDate: '2026-11-10' })
    expect(
      getHabitsScheduledOn([daily], '2026-11-10').map((h) => h.id),
    ).toEqual(['daily-1'])
  })

  it('respects effective-dated schedule changes (old weekday before vs new weekday after)', () => {
    // Starts Monday-only on 2026-11-02 (Monday), switches on 2026-11-10 (Tuesday) to Tuesday-only
    const initial = makeHabit('evolving', {
      startDate: '2026-11-02',
      frequencyType: 'selected_weekdays',
      scheduledWeekdays: ['mon'],
    })
    const updatedRes = updateHabitScheduleOrTarget(
      initial,
      { scheduledWeekdays: ['tue'] },
      { todayKey: '2026-11-10', now: '2026-11-10T09:00:00.000Z' },
    )
    expect(updatedRes.ok).toBe(true)
    const evolved = updatedRes.habit

    // Mon 2026-11-09 uses initial version -> included; Tue 2026-11-03 -> excluded
    expect(getHabitsScheduledOn([evolved], '2026-11-09')).toHaveLength(1)
    expect(getHabitsScheduledOn([evolved], '2026-11-03')).toHaveLength(0)

    // Mon 2026-11-16 uses new version (tue only) -> excluded; Tue 2026-11-10 -> included
    expect(getHabitsScheduledOn([evolved], '2026-11-16')).toHaveLength(0)
    expect(getHabitsScheduledOn([evolved], '2026-11-10')).toHaveLength(1)
  })

  it('returns an empty list for empty habits and validates dateKey', () => {
    expect(getHabitsScheduledOn([], '2026-11-29')).toEqual([])
    expect(() => getHabitsScheduledOn([], 'not-a-date')).toThrowError()
  })

  it('preserves store order and does not mutate input array or habit objects', () => {
    const h1 = makeHabit('first', { name: 'First' })
    const h2 = makeHabit('second', { name: 'Second' })
    const h3 = makeHabit('third', { name: 'Third' })
    const input = [h1, h2, h3]
    const snapshot = structuredClone(input)

    const scheduled = getHabitsScheduledOn(input, '2026-11-29')
    expect(scheduled.map((h) => h.id)).toEqual(['first', 'second', 'third'])
    expect(input).toEqual(snapshot)
  })
})

describe('getDashboardContentState', () => {
  it('returns "noHabits" when habits list is empty', () => {
    expect(getDashboardContentState([], [])).toBe('noHabits')
    expect(getDashboardContentState(null, [])).toBe('noHabits')
  })

  it('returns "noActiveHabits" when habits exist but none are active', () => {
    const archived = { ...makeHabit('arch'), status: 'archived' }
    expect(getDashboardContentState([archived], [])).toBe('noActiveHabits')
  })

  it('returns "noneScheduledToday" when active habits exist but none are scheduled today', () => {
    const active = makeHabit('act')
    expect(getDashboardContentState([active], [])).toBe('noneScheduledToday')
  })

  it('returns "list" when active habits are scheduled today', () => {
    const active = makeHabit('act')
    expect(getDashboardContentState([active], [active])).toBe('list')
  })
})
