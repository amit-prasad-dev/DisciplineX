import { Link } from 'react-router'
import { getHabitDisplayInfo } from '../../habits/habitDisplay.js'

export default function ScheduledTodayCard({ habits, todayKey }) {
  const count = habits.length
  const countLabel =
    count === 1
      ? '1 habit scheduled today'
      : `${count} habits scheduled today`

  return (
    <section
      aria-labelledby="scheduled-today-title"
      className="rounded-lg border border-border bg-surface p-5 lg:col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="scheduled-today-title"
            className="text-base font-semibold text-text"
          >
            Scheduled today
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">{countLabel}</p>
        </div>

        <Link
          to="/habits"
          className="text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded"
        >
          My Habits
        </Link>
      </div>

      {count === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          No habits are scheduled for today.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border list-none p-0 m-0">
          {habits.map((habit) => {
            const display = getHabitDisplayInfo(habit, todayKey)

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
                    {habit.category} &middot; {display.targetSummary}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
