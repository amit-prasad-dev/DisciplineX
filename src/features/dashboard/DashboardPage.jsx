import { Award, CalendarDays, Flame } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'
import EmptyState from '../../components/common/EmptyState.jsx'
import { useDailyLogs, useDailyLogsDate } from '../../hooks/useDailyLogs.js'
import { useHabits } from '../../hooks/useHabits.js'
import { useTodayKey } from '../../hooks/useTodayKey.js'
import { getTrackerEntries } from '../dailyTracking/dailyLogOperations.js'
import { getDailySummary } from '../dailyTracking/dailyState.js'
import { getInvalidLogsNotice } from '../dailyTracking/dailyTrackerView.js'
import {
  HabitsInvalidNotice,
  HabitsLoadErrorBlock,
  HabitsLoadingBlock,
  HabitsUnconfirmedBanner,
} from '../habits/components/HabitsStatusBlocks.jsx'
import {
  getHabitsViewState,
  getInvalidHabitsNotice,
} from '../habits/habitsViewState.js'
import DashboardPlaceholderCard from './components/DashboardPlaceholderCard.jsx'
import ScheduledTodayCard from './components/ScheduledTodayCard.jsx'
import TodaysProgressCard from './components/TodaysProgressCard.jsx'
import { getDashboardContentState } from './scheduledHabits.js'

const PLACEHOLDER_CARDS = Object.freeze([
  {
    headingId: 'dashboard-streaks-title',
    title: 'Streaks',
    note: 'Becomes available with daily tracking.',
    icon: Flame,
  },
  {
    headingId: 'dashboard-weekly-title',
    title: 'Weekly overview',
    note: 'Becomes available with daily tracking.',
    icon: CalendarDays,
  },
  {
    headingId: 'dashboard-challenge-title',
    title: 'Active challenge',
    note: 'Becomes available with challenges.',
    icon: Award,
  },
])

export default function DashboardPage() {
  const {
    status,
    habits,
    invalid,
    loadError,
    slowLoad,
    unconfirmedMessage,
    retry,
  } = useHabits()
  const { todayKey, todayLabel } = useTodayKey()
  const {
    status: logsControllerStatus,
    unconfirmedMessage: logsUnconfirmedMessage,
  } = useDailyLogs()
  const { dateState, retry: retryTodayLogs } = useDailyLogsDate(todayKey)

  const viewState = getHabitsViewState({ status })
  const isHabitsAvailable =
    viewState === 'ready' || viewState === 'unconfirmed'

  const invalidNotice = useMemo(
    () => getInvalidHabitsNotice(invalid),
    [invalid],
  )
  const invalidLogsNotice = useMemo(
    () =>
      dateState.status === 'ready'
        ? getInvalidLogsNotice(dateState.invalid)
        : null,
    [dateState.status, dateState.invalid],
  )

  const entries = useMemo(() => {
    if (!isHabitsAvailable) {
      return []
    }
    const logsByHabitId =
      dateState.status === 'ready' ? dateState.logsByHabitId : {}
    return getTrackerEntries({
      habits,
      logsByHabitId,
      dateKey: todayKey,
      todayKey,
    })
  }, [
    isHabitsAvailable,
    habits,
    todayKey,
    dateState.status,
    dateState.logsByHabitId,
  ])

  const summary = useMemo(
    () => (dateState.status === 'ready' ? getDailySummary(entries) : null),
    [dateState.status, entries],
  )

  const contentState = getDashboardContentState(habits, entries)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text">Dashboard</h1>
        <p className="mt-1 text-sm text-text-muted">
          {todayLabel} &middot; Scheduled habits for today.
        </p>
      </div>

      {viewState === 'loading' ? (
        <HabitsLoadingBlock slowLoad={slowLoad} />
      ) : viewState === 'loadError' ? (
        <HabitsLoadErrorBlock loadError={loadError} onRetry={retry} />
      ) : (
        <div className="space-y-4">
          {viewState === 'unconfirmed' ? (
            <HabitsUnconfirmedBanner message={unconfirmedMessage} />
          ) : null}

          {logsControllerStatus === 'unconfirmed' ? (
            <HabitsUnconfirmedBanner message={logsUnconfirmedMessage} />
          ) : null}

          <HabitsInvalidNotice notice={invalidNotice} />
          <HabitsInvalidNotice
            notice={invalidLogsNotice}
            ariaLabel="Hidden daily logs notice"
          />

          {contentState === 'noHabits' ? (
            <EmptyState
              title="No habits yet"
              description="Create your first habit to start building your daily routine."
              actionLabel="Create your first habit"
              actionTo="/habits/new"
            />
          ) : contentState === 'noActiveHabits' ? (
            <section
              aria-label="No active habits"
              className="rounded-lg border border-border bg-surface p-6 space-y-4"
            >
              <p className="text-base font-semibold text-text">
                You have no active habits.
              </p>
              <p className="text-sm text-text-muted">
                Restore an archived habit or create a new one to see your
                schedule for today.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/habits"
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text hover:bg-surface transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  My Habits
                </Link>
                <Link
                  to="/habits/new"
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Create a habit
                </Link>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ScheduledTodayCard
                entries={entries}
                logsStatus={dateState.status}
              />

              <TodaysProgressCard
                summary={summary}
                logsStatus={dateState.status}
                slowLoad={dateState.slowLoad}
                loadError={dateState.loadError}
                onRetry={retryTodayLogs}
              />

              {PLACEHOLDER_CARDS.map((card) => (
                <DashboardPlaceholderCard
                  key={card.headingId}
                  headingId={card.headingId}
                  title={card.title}
                  note={card.note}
                  icon={card.icon}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
