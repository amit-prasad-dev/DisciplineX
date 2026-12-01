import {
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Circle,
  CircleDot,
  MinusCircle,
} from 'lucide-react'
import { DAY_AGGREGATE_STATES } from '../../stats/dayAggregate.js'

/**
 * Shared Lucide icon and semantic styling tokens for the six Calendar
 * aggregate states. All tokens come from the light/dark semantic palette and
 * intentionally keep "None completed" neutral without alarm colors.
 */
export const AGGREGATE_STYLE_MAP = Object.freeze({
  [DAY_AGGREGATE_STATES.ALL_COMPLETED]: {
    Icon: CheckCircle2,
    cellClass: 'border-primary bg-primary/10 text-text',
    badgeClass: 'border-primary bg-primary/10 text-text',
  },
  [DAY_AGGREGATE_STATES.SOME_COMPLETED]: {
    Icon: CircleDot,
    cellClass: 'border-primary/40 bg-surface-subtle text-text',
    badgeClass: 'border-primary/40 bg-surface-subtle text-text',
  },
  [DAY_AGGREGATE_STATES.NONE_COMPLETED]: {
    Icon: MinusCircle,
    cellClass: 'border-border bg-surface-subtle text-text-muted',
    badgeClass: 'border-border bg-surface-subtle text-text-muted',
  },
  [DAY_AGGREGATE_STATES.PENDING]: {
    Icon: Circle,
    cellClass: 'border-border bg-surface text-text',
    badgeClass: 'border-border bg-surface text-text',
  },
  [DAY_AGGREGATE_STATES.UPCOMING]: {
    Icon: CalendarClock,
    cellClass: 'border-border/80 bg-surface text-text-muted',
    badgeClass: 'border-border/80 bg-surface text-text-muted',
  },
  [DAY_AGGREGATE_STATES.NONE_SCHEDULED]: {
    Icon: CalendarOff,
    cellClass: 'border-border/60 bg-surface-subtle/60 text-text-muted',
    badgeClass: 'border-border/60 bg-surface-subtle/60 text-text-muted',
  },
})
