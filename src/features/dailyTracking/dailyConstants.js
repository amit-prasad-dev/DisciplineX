export { MAX_NUMERIC_VALUE } from '../habits/habitConstants.js'

export const HABIT_ID_PATTERN = /^[A-Za-z0-9]{1,128}$/

export const DAILY_STATES = Object.freeze({
  COMPLETED: 'completed',
  MISSED: 'missed',
  PENDING: 'pending',
  UPCOMING: 'upcoming',
  NOT_SCHEDULED: 'notScheduled',
})

export const DAILY_STATE_LABELS = Object.freeze({
  [DAILY_STATES.COMPLETED]: 'Completed',
  [DAILY_STATES.MISSED]: 'Missed',
  [DAILY_STATES.PENDING]: 'Pending',
  [DAILY_STATES.UPCOMING]: 'Upcoming',
  [DAILY_STATES.NOT_SCHEDULED]: 'Not scheduled',
})
