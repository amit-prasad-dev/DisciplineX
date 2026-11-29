import { CheckCircle2, Circle } from 'lucide-react'
import { Link } from 'react-router'
import { formatTargetSummary } from '../../habits/habitDisplay.js'
import { getTodayEntryBadge } from '../todayProgress.js'

const BADGE_ICONS = {
  check: CheckCircle2,
  circle: Circle,
}

/**
 * Read-only Dashboard card listing active habits scheduled for today.
 */
export default function ScheduledTodayCard({ entries, logsStatus }) {
  const count = entries.length
  const countLabel =
    count === 1
      ? '1 habit scheduled today'
      : `${count} habits scheduled today`
  const showStateBadges = logsStatus === 'ready'

  return (
    <section
      aria-labelledby="scheduled-today-title"
      className="rounded-lg border border-border bg-surface p-5 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="scheduled-today-title"
            className="text-base font-semibold text-text"
          >
            Scheduled today
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">{countLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Link
            to="/daily-tracker"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
          >
            Open Daily Tracker
          </Link>
          <Link
            to="/habits"
            className="inline-flex min-h-11 items-center text-sm font-medium text-text-muted hover:text-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
          >
            My Habits
          </Link>
        </div>
      </div>

      {count === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          No habits are scheduled for today.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border list-none p-0 m-0">
          {entries.map((entry) => {
            const { habit, version, state } = entry
            const badge = showStateBadges ? getTodayEntryBadge(state) : null
            const BadgeIcon = badge ? BADGE_ICONS[badge.icon] : null

            return (
              <li
                key={habit.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text">
                    {habit.name}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {habit.category} &middot;{' '}
                    {formatTargetSummary(version, habit.targetTimeLabel)}
                  </p>
                </div>

                {badge && BadgeIcon ? (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                  >
                    <BadgeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {badge.label}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
