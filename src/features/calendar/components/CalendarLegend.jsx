import {
  DAY_AGGREGATE_LABELS,
  DAY_AGGREGATE_STATES,
} from '../../stats/dayAggregate.js'
import { AGGREGATE_STYLE_MAP } from '../../shared/dayAggregateStyles.js'

const LEGEND_ORDER = [
  DAY_AGGREGATE_STATES.ALL_COMPLETED,
  DAY_AGGREGATE_STATES.SOME_COMPLETED,
  DAY_AGGREGATE_STATES.NONE_COMPLETED,
  DAY_AGGREGATE_STATES.PENDING,
  DAY_AGGREGATE_STATES.UPCOMING,
  DAY_AGGREGATE_STATES.NONE_SCHEDULED,
]

/**
 * Six-state Calendar legend pairing each Lucide icon with its label.
 */
export default function CalendarLegend() {
  return (
    <section
      aria-label="Calendar state legend"
      className="rounded-lg border border-border bg-surface p-4 shadow-xs"
    >
      <ul className="flex flex-wrap gap-3">
        {LEGEND_ORDER.map((stateKey) => {
          const { Icon, badgeClass } = AGGREGATE_STYLE_MAP[stateKey]
          return (
            <li
              key={stateKey}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${badgeClass}`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{DAY_AGGREGATE_LABELS[stateKey]}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
