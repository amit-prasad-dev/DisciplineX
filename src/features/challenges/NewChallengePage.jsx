import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import ErrorState from '../../components/common/ErrorState.jsx'
import LoadingState from '../../components/common/LoadingState.jsx'
import { useChallenges } from '../../hooks/useChallenges.js'
import { useHabits } from '../../hooks/useHabits.js'
import {
  HabitsLoadErrorBlock,
  HabitsLoadingBlock,
  HabitsUnconfirmedBanner,
} from '../habits/components/HabitsStatusBlocks.jsx'
import { getHabitsViewState } from '../habits/habitsViewState.js'
import ChallengeForm from './components/ChallengeForm.jsx'

/**
 * Page for creating a new multi-day challenge backed by active habits.
 */
export default function NewChallengePage() {
  const habitsSnapshot = useHabits()
  const {
    habits,
    activeHabits,
    loadError: habitsLoadError,
    slowLoad: habitsSlowLoad,
    retry: retryHabits,
    unconfirmedMessage: habitsUnconfirmedMessage,
  } = habitsSnapshot
  const habitsViewState = getHabitsViewState(habitsSnapshot)

  const {
    status: challengesStatus,
    loadError: challengesLoadError,
    slowLoad: challengesSlowLoad,
    unconfirmedMessage: challengesUnconfirmedMessage,
    retry: retryChallenges,
    createChallenge,
  } = useChallenges()

  const navigate = useNavigate()

  const areBothReady =
    habitsViewState === 'ready' && challengesStatus === 'ready'
  const [enteredReady, setEnteredReady] = useState(() => areBothReady)
  if (!enteredReady && areBothReady) {
    setEnteredReady(true)
  }

  const pageHeader = (
    <div>
      <h1 className="text-2xl font-bold text-text">New challenge</h1>
      <p className="mt-1 text-sm text-text-muted">
        Choose active habits, duration, and completion criteria.
      </p>
    </div>
  )

  if (habitsViewState === 'loading') {
    return (
      <div className="space-y-6">
        {pageHeader}
        <HabitsLoadingBlock slowLoad={habitsSlowLoad} />
      </div>
    )
  }

  if (habitsViewState === 'loadError') {
    return (
      <div className="space-y-6">
        {pageHeader}
        <HabitsLoadErrorBlock
          loadError={habitsLoadError}
          onRetry={retryHabits}
        />
      </div>
    )
  }

  if (challengesStatus === 'idle' || challengesStatus === 'loading') {
    return (
      <div className="space-y-6">
        {pageHeader}
        <LoadingState label="Loading challenges" />
        {challengesSlowLoad ? (
          <p role="status" className="text-sm text-text-muted">
            Still loading… check your connection.
          </p>
        ) : null}
      </div>
    )
  }

  if (challengesStatus === 'loadError') {
    return (
      <div className="space-y-6">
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
      </div>
    )
  }

  const isUnconfirmed =
    habitsViewState === 'unconfirmed' || challengesStatus === 'unconfirmed'
  if (isUnconfirmed && !enteredReady) {
    return (
      <div className="space-y-6">
        {pageHeader}
        <HabitsUnconfirmedBanner
          message={
            challengesStatus === 'unconfirmed'
              ? challengesUnconfirmedMessage
              : habitsUnconfirmedMessage
          }
        />
      </div>
    )
  }

  function handleCreate(input) {
    return createChallenge({ input, habits })
  }

  function handleSuccess() {
    navigate('/challenges', {
      state: { statusMessage: 'Challenge created' },
    })
  }

  return (
    <div className="space-y-6">
      {pageHeader}

      {challengesStatus === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={challengesUnconfirmedMessage} />
      ) : null}
      {habitsViewState === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={habitsUnconfirmedMessage} />
      ) : null}

      {activeHabits.length === 0 ? (
        <div className="max-w-2xl rounded-lg border border-border bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-text">
            No active habits available
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Create or restore an active habit before starting a challenge.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/habits/new"
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              Create a habit
            </Link>
            <Link
              to="/challenges"
              className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              Cancel
            </Link>
          </div>
        </div>
      ) : (
        <ChallengeForm
          activeHabits={activeHabits}
          isDisabled={isUnconfirmed}
          onSubmit={handleCreate}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}
