import {
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Circle,
  CircleDot,
  MinusCircle,
} from 'lucide-react'
import {
  DAY_AGGREGATE_LABELS,
  DAY_AGGREGATE_STATES,
} from '../stats/dayAggregate.js'

/**
 * Shared Lucide icon, label, and semantic styling tokens for the six day
 * aggregate states. All tokens come from the light/dark semantic palette and
 * intentionally keep "None completed" neutral without alarm colors.
 */
export const AGGREGATE_STYLE_MAP = Object.freeze({
  [DAY_AGGREGATE_STATES.ALL_COMPLETED]: Object.freeze({
    Icon: CheckCircle2,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.ALL_COMPLETED],
    cellClass: 'border-primary bg-primary/10 text-text',
    badgeClass: 'border-primary bg-primary/10 text-text',
  }),
  [DAY_AGGREGATE_STATES.SOME_COMPLETED]: Object.freeze({
    Icon: CircleDot,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.SOME_COMPLETED],
    cellClass: 'border-primary/40 bg-surface-subtle text-text',
    badgeClass: 'border-primary/40 bg-surface-subtle text-text',
  }),
  [DAY_AGGREGATE_STATES.NONE_COMPLETED]: Object.freeze({
    Icon: MinusCircle,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.NONE_COMPLETED],
    cellClass: 'border-border bg-surface-subtle text-text-muted',
    badgeClass: 'border-border bg-surface-subtle text-text-muted',
  }),
  [DAY_AGGREGATE_STATES.PENDING]: Object.freeze({
    Icon: Circle,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.PENDING],
    cellClass: 'border-border bg-surface text-text',
    badgeClass: 'border-border bg-surface text-text',
  }),
  [DAY_AGGREGATE_STATES.UPCOMING]: Object.freeze({
    Icon: CalendarClock,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.UPCOMING],
    cellClass: 'border-border/80 bg-surface text-text-muted',
    badgeClass: 'border-border/80 bg-surface text-text-muted',
  }),
  [DAY_AGGREGATE_STATES.NONE_SCHEDULED]: Object.freeze({
    Icon: CalendarOff,
    label: DAY_AGGREGATE_LABELS[DAY_AGGREGATE_STATES.NONE_SCHEDULED],
    cellClass: 'border-border/60 bg-surface-subtle/60 text-text-muted',
    badgeClass: 'border-border/60 bg-surface-subtle/60 text-text-muted',
  }),
})
