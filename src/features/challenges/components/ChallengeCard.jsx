import {
  Ban,
  CalendarOff,
  CheckCircle2,
  Clock,
  Flame,
  MinusCircle,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { formatDateKeyForDisplay } from '../../habits/habitDisplay.js'
import { deriveChallengeProgress } from '../challengeOperations.js'
import { CHALLENGE_LIFECYCLE_STATES } from '../challengeConstants.js'
import {
  LIFECYCLE_ICON_KEYS,
  LIFECYCLE_LABELS,
  formatProgressCounts,
  formatProgressLine,
  formatSuccessRule,
  getChallengeActions,
  getExtensionLimits,
  getLinkedHabitNames,
  shouldWarnAboutReevaluation,
  summarizeExtensions,
} from '../challengeView.js'

const ICON_COMPONENTS = Object.freeze({
  clock: Clock,
  flame: Flame,
  check: CheckCircle2,
  minus: MinusCircle,
  'calendar-off': CalendarOff,
  ban: Ban,
})

const LIFECYCLE_BADGE_CLASSES = Object.freeze({
  [CHALLENGE_LIFECYCLE_STATES.SUCCEEDED]:
    'border-primary bg-primary/10 text-text',
  [CHALLENGE_LIFECYCLE_STATES.IN_PROGRESS]:
    'border-primary/40 bg-surface-subtle text-text',
  [CHALLENGE_LIFECYCLE_STATES.UPCOMING]:
    'border-border bg-surface text-text',
  [CHALLENGE_LIFECYCLE_STATES.NOT_SUCCEEDED]:
    'border-border bg-surface-subtle text-text-muted',
  [CHALLENGE_LIFECYCLE_STATES.NO_ELIGIBLE_DAYS]:
    'border-border bg-surface-subtle text-text-muted',
  [CHALLENGE_LIFECYCLE_STATES.ABANDONED]:
    'border-border bg-surface-subtle text-text-muted',
})

/**
 * Single challenge card with derived progress, inline Extend form, and
 * two-step Abandon confirmation.
 */
export default function ChallengeCard({
  challenge,
  habits,
  logsByDate,
  todayKey,
  isDisabled = false,
  savingAction = null,
  onExtend,
  onAbandon,
  onActionSuccess,
  onActionFailure,
}) {
  const headingRef = useRef(null)
  const [isExtendOpen, setIsExtendOpen] = useState(false)
  const [newEndDate, setNewEndDate] = useState('')
  const [extendError, setExtendError] = useState('')
  const [isAbandonOpen, setIsAbandonOpen] = useState(false)

  const progress = useMemo(
    () =>
      deriveChallengeProgress({
        challenge,
        habits,
        logsByDate,
        todayKey,
      }),
    [challenge, habits, logsByDate, todayKey],
  )

  const extensionLimits = getExtensionLimits(challenge)
  const extensionSummary = summarizeExtensions(challenge)
  const linkedHabits = getLinkedHabitNames({ challenge, habits })

  const iconKey = LIFECYCLE_ICON_KEYS[progress.lifecycle]
  const LifecycleIcon = ICON_COMPONENTS[iconKey] ?? Clock
  const lifecycleLabel = LIFECYCLE_LABELS[progress.lifecycle]
  const lifecycleClass =
    LIFECYCLE_BADGE_CLASSES[progress.lifecycle] ??
    LIFECYCLE_BADGE_CLASSES[CHALLENGE_LIFECYCLE_STATES.UPCOMING]

  const { canExtend, canAbandon } = getChallengeActions({
    challenge,
    lifecycle: progress.lifecycle,
  })
  const showReevaluationWarning = shouldWarnAboutReevaluation({
    challenge,
    lifecycle: progress.lifecycle,
  })
  const showExtendButton =
    canExtend && extensionLimits.canExtend && !isExtendOpen
  const showAbandonButton = canAbandon && !isAbandonOpen

  const titleId = `challenge-title-${challenge.id}`
  const extendInputId = `challenge-extend-date-${challenge.id}`
  const extendErrorId = `challenge-extend-error-${challenge.id}`
  const isExtendingThis = savingAction === 'extend'
  const isAbandoningThis = savingAction === 'abandon'

  function handleOpenExtend() {
    setIsExtendOpen(true)
    setIsAbandonOpen(false)
    setExtendError('')
  }

  function handleCancelExtend() {
    setIsExtendOpen(false)
    setExtendError('')
  }

  async function handleExtendSubmit(event) {
    event.preventDefault()
    if (isDisabled) {
      return
    }
    setExtendError('')
    const result = await onExtend(challenge.id, { newEndDate })
    if (result?.ok) {
      setIsExtendOpen(false)
      setNewEndDate('')
      setExtendError('')
      headingRef.current?.focus()
      onActionSuccess('Challenge extended')
      return
    }
    const fieldError = result?.errors?.newEndDate ?? ''
    setExtendError(fieldError)
    onActionFailure(
      result?.errors?.form ||
        fieldError ||
        'Unable to extend this challenge.',
    )
  }

  function handleOpenAbandon() {
    setIsAbandonOpen(true)
    setIsExtendOpen(false)
    setExtendError('')
  }

  function handleCancelAbandon() {
    setIsAbandonOpen(false)
  }

  async function handleConfirmAbandon() {
    if (isDisabled) {
      return
    }
    const result = await onAbandon(challenge.id)
    if (result?.ok) {
      setIsAbandonOpen(false)
      headingRef.current?.focus()
      onActionSuccess('Challenge abandoned')
      return
    }
    onActionFailure(
      result?.errors?.form ?? 'Unable to abandon this challenge.',
    )
  }

  return (
    <article
      aria-labelledby={titleId}
      className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-xs"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id={titleId}
              ref={headingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-text focus:outline-none"
            >
              {challenge.title}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${lifecycleClass}`}
            >
              <LifecycleIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lifecycleLabel}</span>
            </span>
          </div>

          <p className="text-sm text-text-muted">
            {formatDateKeyForDisplay(challenge.startDate)} –{' '}
            {formatDateKeyForDisplay(challenge.endDate)} ({progress.totalDays}{' '}
            days)
          </p>
          {challenge.description ? (
            <p className="text-sm text-text">{challenge.description}</p>
          ) : null}
        </div>

        <div className="shrink-0 space-y-1 sm:text-right">
          <p className="text-sm font-semibold text-text">
            {formatProgressLine({ challenge, progress })}
          </p>
          <p className="text-sm text-text-muted">
            {formatProgressCounts(progress, challenge)}
          </p>
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-3 text-sm">
        <p className="text-text">
          <span className="font-medium">Rule:</span>{' '}
          <span className="text-text-muted">
            {formatSuccessRule(challenge.successRule)}
          </span>
        </p>

        <div className="space-y-1.5">
          <p className="font-medium text-text">Linked habits:</p>
          <ul className="flex flex-wrap gap-2">
            {linkedHabits.map((item) => (
              <li
                key={item.habitId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text"
              >
                <span>{item.name}</span>
                {item.isArchived ? (
                  <span className="text-text-muted">(Archived)</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        {extensionSummary ? (
          <p className="text-xs text-text-muted">{extensionSummary}</p>
        ) : null}
      </div>

      {canExtend || canAbandon ? (
        <div className="space-y-3 border-t border-border pt-3">
          {canExtend && !extensionLimits.canExtend ? (
            <p className="text-xs text-text-muted">
              This challenge has reached the maximum length.
            </p>
          ) : null}

          {showExtendButton || showAbandonButton ? (
            <div className="flex flex-wrap items-center gap-2">
              {showExtendButton ? (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={handleOpenExtend}
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  Extend
                </button>
              ) : null}

              {showAbandonButton ? (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={handleOpenAbandon}
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  Abandon
                </button>
              ) : null}
            </div>
          ) : null}

          {canExtend && extensionLimits.canExtend && isExtendOpen ? (
            <form
              onSubmit={handleExtendSubmit}
              noValidate
              className="space-y-3 rounded-md border border-border bg-surface-subtle p-4"
            >
              {showReevaluationWarning ? (
                <p className="text-xs text-text-muted">
                  Extending a finished challenge re-evaluates its result over the
                  longer period.
                </p>
              ) : null}
              <div>
                <label
                  htmlFor={extendInputId}
                  className="block text-sm font-medium text-text"
                >
                  New end date
                </label>
                <input
                  id={extendInputId}
                  type="date"
                  min={extensionLimits.min}
                  max={extensionLimits.max}
                  value={newEndDate}
                  disabled={isDisabled}
                  aria-invalid={extendError ? 'true' : undefined}
                  aria-describedby={extendError ? extendErrorId : undefined}
                  onChange={(event) => {
                    setNewEndDate(event.target.value)
                    if (extendError) {
                      setExtendError('')
                    }
                  }}
                  className="mt-1.5 block min-h-11 w-full max-w-xs rounded-md border border-border bg-bg px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                />
                {extendError ? (
                  <p
                    id={extendErrorId}
                    className="mt-1.5 text-xs font-medium text-text"
                  >
                    {extendError}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isDisabled}
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  {isExtendingThis ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={handleCancelExtend}
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          {canAbandon && isAbandonOpen ? (
            <div className="space-y-3 rounded-md border border-border bg-surface-subtle p-4">
              <p className="text-sm font-medium text-text">
                Abandoning can&apos;t be undone.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={handleConfirmAbandon}
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  {isAbandoningThis ? 'Saving…' : 'Confirm abandon'}
                </button>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={handleCancelAbandon}
                  className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
