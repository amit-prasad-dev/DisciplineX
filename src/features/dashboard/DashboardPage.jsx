import { useMemo } from 'react'
import { Link } from 'react-router'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import { useChallenges } from '../../hooks/useChallenges.js'
import { useDailyLogs, useDailyLogsDate } from '../../hooks/useDailyLogs.js'
import { useHabits } from '../../hooks/useHabits.js'
import { useTodayKey } from '../../hooks/useTodayKey.js'
import { CHALLENGE_STATUSES } from '../challenges/challengeConstants.js'
import {
  deriveChallengeProgress,
  pickActiveChallenge,
} from '../challenges/challengeOperations.js'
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
import { getActiveHabitStreaks } from '../stats/habitStats.js'
import ActiveChallengeCard from './components/ActiveChallengeCard.jsx'
import ScheduledTodayCard from './components/ScheduledTodayCard.jsx'
import StreaksCard from './components/StreaksCard.jsx'
import TodaysProgressCard from './components/TodaysProgressCard.jsx'
import WeeklyOverviewCard from './components/WeeklyOverviewCard.jsx'
import {
  getDashboardWeeklyOverview,
  getInvalidChallengesNotice,
} from './dashboardCardsView.js'
import { getDashboardContentState } from './scheduledHabits.js'

export default function DashboardPage() {
  const {
    status,
    habits,
    activeHabits,
    invalid,
    loadError,
    slowLoad,
    unconfirmedMessage,
    retry,
  } = useHabits()
  const { todayKey, todayLabel } = useTodayKey()
  const {
    history,
    status: logsControllerStatus,
    unconfirmedMessage: logsUnconfirmedMessage,
    retry: retryHistory,
  } = useDailyLogs()
  const { dateState } = useDailyLogsDate(todayKey)
  const {
    status: challengesStatus,
    challenges,
    invalid: invalidChallenges,
    loadError: challengesLoadError,
    slowLoad: challengesSlowLoad,
    unconfirmedMessage: challengesUnconfirmedMessage,
    retry: retryChallenges,
  } = useChallenges()

  const viewState = getHabitsViewState({ status })
  const isHabitsAvailable =
    viewState === 'ready' || viewState === 'unconfirmed'
  const historyLogsStatus =
    history.status === 'idle' ? 'loading' : history.status

  const invalidNotice = useMemo(
    () => getInvalidHabitsNotice(invalid),
    [invalid],
  )
  const invalidLogsNotice = useMemo(
    () =>
      history.status === 'ready'
        ? getInvalidLogsNotice(history.invalid)
        : null,
    [history.status, history.invalid],
  )
  const invalidChallengesNotice = useMemo(
    () =>
      challengesStatus === 'ready' || challengesStatus === 'unconfirmed'
        ? getInvalidChallengesNotice(invalidChallenges)
        : null,
    [challengesStatus, invalidChallenges],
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
    () => (history.status === 'ready' ? getDailySummary(entries) : null),
    [history.status, entries],
  )

  const streaks = useMemo(() => {
    if (!isHabitsAvailable || history.status !== 'ready') {
      return []
    }
    return getActiveHabitStreaks({
      habits,
      logsByDate: history.logsByDate,
      todayKey,
    })
  }, [isHabitsAvailable, history.status, habits, history.logsByDate, todayKey])

  const weeklyOverview = useMemo(() => {
    if (!isHabitsAvailable || history.status !== 'ready') {
      return []
    }
    return getDashboardWeeklyOverview({
      habits: activeHabits,
      logsByDate: history.logsByDate,
      todayKey,
    })
  }, [
    isHabitsAvailable,
    history.status,
    activeHabits,
    history.logsByDate,
    todayKey,
  ])

  const { activeChallenge, activeChallengeProgress } = useMemo(() => {
    if (
      !isHabitsAvailable ||
      history.status !== 'ready' ||
      challengesStatus !== 'ready'
    ) {
      return { activeChallenge: null, activeChallengeProgress: null }
    }

    const progressById = {}
    for (const challenge of challenges) {
      if (challenge.status !== CHALLENGE_STATUSES.ACTIVE) {
        continue
      }
      progressById[challenge.id] = deriveChallengeProgress({
        challenge,
        habits,
        logsByDate: history.logsByDate,
        todayKey,
      })
    }

    const picked = pickActiveChallenge({ challenges, progressById })
    return {
      activeChallenge: picked,
      activeChallengeProgress: picked ? progressById[picked.id] : null,
    }
  }, [
    isHabitsAvailable,
    history.status,
    challengesStatus,
    challenges,
    habits,
    history.logsByDate,
    todayKey,
  ])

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

          {challengesStatus === 'unconfirmed' ? (
            <HabitsUnconfirmedBanner message={challengesUnconfirmedMessage} />
          ) : null}

          <HabitsInvalidNotice notice={invalidNotice} />
          <HabitsInvalidNotice
            notice={invalidLogsNotice}
            ariaLabel="Hidden daily logs notice"
          />
          <HabitsInvalidNotice
            notice={invalidChallengesNotice}
            ariaLabel="Hidden challenges notice"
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
              className="space-y-4 rounded-lg border border-border bg-surface p-6"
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
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text transition-colors duration-150 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  My Habits
                </Link>
                <Link
                  to="/habits/new"
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  Create a habit
                </Link>
              </div>
            </section>
          ) : (
            <div className="space-y-4">
              {historyLogsStatus === 'loading' && history.slowLoad ? (
                <p role="status" className="text-sm text-text-muted">
                  Still loading… check your connection.
                </p>
              ) : null}

              {historyLogsStatus === 'loadError' ? (
                <ErrorState
                  title="Couldn't load daily logs"
                  message={
                    history.loadError ??
                    "Couldn't load your daily logs. Please try again."
                  }
                  actionLabel="Retry"
                  onRetry={retryHistory}
                />
              ) : null}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ScheduledTodayCard
                  entries={entries}
                  logsStatus={historyLogsStatus}
                />

                <TodaysProgressCard
                  summary={summary}
                  logsStatus={historyLogsStatus}
                />

                <ActiveChallengeCard
                  challenge={activeChallenge}
                  progress={activeChallengeProgress}
                  habits={habits}
                  logsStatus={historyLogsStatus}
                  challengesStatus={challengesStatus}
                  challengesLoadError={challengesLoadError}
                  challengesSlowLoad={challengesSlowLoad}
                  challengesUnconfirmedMessage={challengesUnconfirmedMessage}
                  invalidChallengesCount={invalidChallenges.length}
                  onRetryChallenges={retryChallenges}
                />

                <WeeklyOverviewCard
                  overview={weeklyOverview}
                  logsStatus={historyLogsStatus}
                  todayKey={todayKey}
                />

                <StreaksCard
                  streaks={streaks}
                  logsStatus={historyLogsStatus}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
