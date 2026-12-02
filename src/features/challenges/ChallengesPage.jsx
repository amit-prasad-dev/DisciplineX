import { AlertCircle, CheckCircle2, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import LoadingState from '../../components/common/LoadingState.jsx'
import { useChallenges } from '../../hooks/useChallenges.js'
import { useDailyLogs } from '../../hooks/useDailyLogs.js'
import { useHabits } from '../../hooks/useHabits.js'
import { useTodayKey } from '../../hooks/useTodayKey.js'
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
import ChallengeCard from './components/ChallengeCard.jsx'

function getInvalidChallengesNotice(invalid) {
  if (!Array.isArray(invalid) || invalid.length === 0) {
    return null
  }
  const count = invalid.length
  const summary =
    count === 1
      ? "1 saved challenge couldn't be read and is hidden."
      : `${count} saved challenges couldn't be read and are hidden.`
  const ids = invalid
    .map((entry) => (typeof entry?.id === 'string' ? entry.id : ''))
    .filter(Boolean)
  return {
    summary,
    idsLine: ids.length > 0 ? `Document IDs: ${ids.join(', ')}` : '',
  }
}

/**
 * Challenges list page displaying newest-first challenge cards backed by
 * shared habits, dailyLogs history, and challenges caches.
 */
export default function ChallengesPage() {
  const { todayKey } = useTodayKey()
  const habitsSnapshot = useHabits()
  const {
    habits,
    invalid: invalidHabits,
    loadError: habitsLoadError,
    slowLoad: habitsSlowLoad,
    retry: retryHabits,
    unconfirmedMessage: habitsUnconfirmedMessage,
  } = habitsSnapshot
  const habitsViewState = getHabitsViewState(habitsSnapshot)

  const {
    history,
    status: logsControllerStatus,
    unconfirmedMessage: logsUnconfirmedMessage,
    retry: retryHistory,
  } = useDailyLogs()

  const {
    status: challengesStatus,
    challenges,
    invalid: invalidChallenges,
    loadError: challengesLoadError,
    slowLoad: challengesSlowLoad,
    isSaving,
    unconfirmedMessage: challengesUnconfirmedMessage,
    retry: retryChallenges,
    extendChallenge,
    abandonChallenge,
  } = useChallenges()

  const location = useLocation()
  const navigate = useNavigate()

  const headingRef = useRef(null)
  const actionErrorRef = useRef(null)
  const mountedRef = useRef(true)

  const [statusMessage, setStatusMessage] = useState(
    () => location.state?.statusMessage ?? '',
  )
  const [liveAnnouncement, setLiveAnnouncement] = useState({
    tick: 0,
    text: '',
  })
  const [actionError, setActionError] = useState('')
  const [errorFocusTick, setErrorFocusTick] = useState(0)
  const [pendingAction, setPendingAction] = useState(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (location.state?.statusMessage) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    if (errorFocusTick > 0) {
      actionErrorRef.current?.focus()
    }
  }, [errorFocusTick])

  const newestFirstChallenges = useMemo(
    () =>
      [...challenges].sort((a, b) => {
        if (b.createdAt < a.createdAt) return -1
        if (b.createdAt > a.createdAt) return 1
        if (b.id < a.id) return -1
        if (b.id > a.id) return 1
        return 0
      }),
    [challenges],
  )

  const isAllDataLoaded =
    (habitsViewState === 'ready' || habitsViewState === 'unconfirmed') &&
    history.status === 'ready' &&
    (challengesStatus === 'ready' || challengesStatus === 'unconfirmed')

  const isMutatingDisabled =
    isSaving ||
    challengesStatus === 'unconfirmed' ||
    logsControllerStatus === 'unconfirmed' ||
    habitsViewState === 'unconfirmed'

  const alwaysMountedLiveRegion = (
    <div role="status" aria-live="polite" className="sr-only">
      {liveAnnouncement.text ? (
        <span key={liveAnnouncement.tick}>{liveAnnouncement.text}</span>
      ) : null}
    </div>
  )

  const pageHeader = (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-bold text-text focus:outline-none"
        >
          Challenges
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          Track multi-day discipline challenges across your active habits.
        </p>
      </div>

      {isAllDataLoaded && challengesStatus === 'ready' ? (
        <Link
          to="/challenges/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
        >
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          <span>New challenge</span>
        </Link>
      ) : null}
    </div>
  )

  if (habitsViewState === 'loading') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <HabitsLoadingBlock slowLoad={habitsSlowLoad} />
      </section>
    )
  }

  if (habitsViewState === 'loadError') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <HabitsLoadErrorBlock
          loadError={habitsLoadError}
          onRetry={retryHabits}
        />
      </section>
    )
  }

  if (history.status === 'idle' || history.status === 'loading') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <LoadingState label="Loading daily logs" />
        {history.slowLoad ? (
          <p role="status" className="text-sm text-text-muted">
            Still loading… check your connection.
          </p>
        ) : null}
      </section>
    )
  }

  if (history.status === 'loadError') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <ErrorState
          title="Couldn't load daily logs"
          message={
            history.loadError ?? "Couldn't load daily logs. Please try again."
          }
          actionLabel="Retry"
          onRetry={retryHistory}
        />
      </section>
    )
  }

  if (challengesStatus === 'idle' || challengesStatus === 'loading') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <LoadingState label="Loading challenges" />
        {challengesSlowLoad ? (
          <p role="status" className="text-sm text-text-muted">
            Still loading… check your connection.
          </p>
        ) : null}
      </section>
    )
  }

  if (challengesStatus === 'loadError') {
    return (
      <section className="space-y-6">
        {alwaysMountedLiveRegion}
        {pageHeader}
        <ErrorState
          title="Couldn't load challenges"
          message={
            challengesLoadError ??
            "Couldn't load your challenges. Please try again."
          }
          actionLabel="Retry"
          onRetry={retryChallenges}
        />
      </section>
    )
  }

  const invalidHabitsNotice = getInvalidHabitsNotice(invalidHabits)
  const invalidLogsNotice = getInvalidLogsNotice(history.invalid)
  const invalidChallengesNotice = getInvalidChallengesNotice(invalidChallenges)

  async function handleExtend(challengeId, payload) {
    setActionError('')
    setPendingAction({ challengeId, type: 'extend' })
    try {
      return await extendChallenge(challengeId, payload)
    } finally {
      if (mountedRef.current) {
        setPendingAction(null)
      }
    }
  }

  async function handleAbandon(challengeId) {
    setActionError('')
    setPendingAction({ challengeId, type: 'abandon' })
    try {
      return await abandonChallenge(challengeId)
    } finally {
      if (mountedRef.current) {
        setPendingAction(null)
      }
    }
  }

  function handleActionSuccess(text) {
    setActionError('')
    setLiveAnnouncement((prev) => ({ tick: prev.tick + 1, text }))
  }

  function handleActionFailure(message) {
    setActionError(message)
    setErrorFocusTick((tick) => tick + 1)
  }

  function handleDismissStatus() {
    setStatusMessage('')
    headingRef.current?.focus()
  }

  function handleDismissActionError() {
    setActionError('')
    headingRef.current?.focus()
  }

  return (
    <section className="space-y-6">
      {alwaysMountedLiveRegion}
      {pageHeader}

      {challengesStatus === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={challengesUnconfirmedMessage} />
      ) : null}
      {logsControllerStatus === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={logsUnconfirmedMessage} />
      ) : null}
      {habitsViewState === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={habitsUnconfirmedMessage} />
      ) : null}

      <HabitsInvalidNotice notice={invalidHabitsNotice} />
      <HabitsInvalidNotice
        notice={invalidLogsNotice}
        ariaLabel="Hidden daily logs notice"
      />
      <HabitsInvalidNotice
        notice={invalidChallengesNotice}
        ariaLabel="Hidden challenges notice"
      />

      {statusMessage ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-primary/10 px-4 py-3 text-sm text-text"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-primary"
            />
            <span className="font-medium">{statusMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={handleDismissStatus}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-border bg-surface p-1.5 text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          ref={actionErrorRef}
          tabIndex={-1}
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-subtle px-4 py-3 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-text"
            />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={handleDismissActionError}
            className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface p-1.5 text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {newestFirstChallenges.length === 0 ? (
        <EmptyState
          title="No challenges yet"
          description="Create a challenge to stay consistent across a multi-day goal."
          actionLabel={
            challengesStatus === 'ready'
              ? 'Create your first challenge'
              : undefined
          }
          actionTo={challengesStatus === 'ready' ? '/challenges/new' : undefined}
        />
      ) : (
        <div className="space-y-4">
          {newestFirstChallenges.map((challenge) => (
            <ChallengeCard
              key={challenge.id}
              challenge={challenge}
              habits={habits}
              logsByDate={history.logsByDate}
              todayKey={todayKey}
              isDisabled={isMutatingDisabled}
              savingAction={
                pendingAction?.challengeId === challenge.id
                  ? pendingAction.type
                  : null
              }
              onExtend={handleExtend}
              onAbandon={handleAbandon}
              onActionSuccess={handleActionSuccess}
              onActionFailure={handleActionFailure}
            />
          ))}
        </div>
      )}
    </section>
  )
}
