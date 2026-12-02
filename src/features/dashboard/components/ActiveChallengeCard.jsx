import { Award, RotateCw } from 'lucide-react'
import { Link } from 'react-router'
import { getActiveChallengeCardState } from '../dashboardCardsView.js'

/**
 * Read-only Dashboard card summarizing the active or upcoming challenge
 * while handling independent loading, error, unconfirmed, and malformed states.
 */
export default function ActiveChallengeCard({
  challenge,
  progress,
  habits,
  logsStatus,
  challengesStatus,
  challengesLoadError,
  challengesSlowLoad = false,
  challengesUnconfirmedMessage,
  invalidChallengesCount = 0,
  onRetryChallenges,
}) {
  const cardState = getActiveChallengeCardState({
    challenge,
    progress,
    habits,
    logsStatus,
    challengesStatus,
    challengesLoadError,
    challengesUnconfirmedMessage,
    invalidChallengesCount,
  })

  return (
    <section
      aria-labelledby="dashboard-challenge-title"
      className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="dashboard-challenge-title"
          className="text-base font-semibold text-text"
        >
          Active challenge
        </h2>
        <Award
          size={18}
          strokeWidth={2}
          aria-hidden="true"
          className="shrink-0 text-text-muted"
        />
      </div>

      {cardState.status === 'loading' ? (
        <div className="space-y-1.5">
          <p role="status" className="text-sm font-medium text-text-muted">
            {cardState.primaryText}
          </p>
          {challengesSlowLoad && logsStatus !== 'loading' ? (
            <p role="status" className="text-xs text-text-muted">
              Still loading… check your connection.
            </p>
          ) : null}
        </div>
      ) : cardState.status === 'logsError' ? (
        <p className="text-2xl font-bold text-text">
          <span aria-hidden="true">{cardState.primaryText}</span>
          <span className="sr-only">{cardState.srStatusText}</span>
        </p>
      ) : cardState.status === 'unconfirmed' ? (
        <div className="space-y-1.5">
          <p className="text-2xl font-bold text-text">
            <span aria-hidden="true">{cardState.primaryText}</span>
            <span className="sr-only">{cardState.srStatusText}</span>
          </p>
          <p className="text-xs text-text-muted">{cardState.message}</p>
        </div>
      ) : cardState.status === 'challengesError' ? (
        <div className="space-y-2.5">
          <p className="text-2xl font-bold text-text">
            <span aria-hidden="true">{cardState.primaryText}</span>
            <span className="sr-only">{cardState.srStatusText}</span>
          </p>
          <p className="text-xs text-text-muted">{cardState.errorMessage}</p>
          {cardState.showRetry && onRetryChallenges ? (
            <button
              type="button"
              onClick={onRetryChallenges}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface-subtle px-3.5 py-2 text-sm font-medium text-text transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              <RotateCw size={15} strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}
        </div>
      ) : cardState.status === 'empty' ||
        cardState.status === 'emptyWithInvalid' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-2xl font-bold text-text">
              <span aria-hidden="true">{cardState.primaryText}</span>
              <span className="sr-only">{cardState.srStatusText}</span>
            </p>
            {cardState.note ? (
              <p className="mt-1 text-xs text-text-muted">{cardState.note}</p>
            ) : null}
          </div>
          <Link
            to={cardState.actionTo}
            className="inline-flex min-h-11 items-center rounded text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {cardState.actionLabel}
          </Link>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-base font-semibold text-text">
              {cardState.model.title}
            </p>
            <Link
              to={cardState.actionTo}
              className="inline-flex min-h-11 items-center rounded text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {cardState.actionLabel}
            </Link>
          </div>
          <p className="text-sm font-medium text-text">
            {cardState.model.progressLine}
          </p>
          <p className="text-xs text-text-muted">
            {cardState.model.progressCounts}
          </p>
          <p className="text-xs text-text-muted">{cardState.model.ruleText}</p>
        </div>
      )}
    </section>
  )
}
