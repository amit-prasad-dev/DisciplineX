import { useEffect, useRef, useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  MinusCircle,
} from 'lucide-react'
import { formatTargetSummary } from '../../habits/habitDisplay.js'
import {
  DAILY_STATES,
  DAILY_STATE_LABELS,
  MAX_NUMERIC_VALUE,
} from '../dailyConstants.js'
import { LOG_EDITABILITY_MESSAGES } from '../dailyLogOperations.js'
import { formatLogProgress } from '../dailyTrackerView.js'

const STATE_BADGE_MAP = {
  [DAILY_STATES.COMPLETED]: {
    Icon: CheckCircle2,
    className:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  [DAILY_STATES.PENDING]: {
    Icon: Circle,
    className:
      'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  [DAILY_STATES.MISSED]: {
    Icon: MinusCircle,
    className: 'border-border bg-surface-subtle text-text-muted',
  },
  [DAILY_STATES.UPCOMING]: {
    Icon: CalendarClock,
    className: 'border-border bg-surface-subtle text-text-muted',
  },
  [DAILY_STATES.NOT_SCHEDULED]: {
    Icon: Clock,
    className: 'border-border bg-surface-subtle text-text-muted',
  },
}

/**
 * Single scheduled habit row on the Daily Tracker page.
 */
export default function DailyHabitRow({
  entry,
  isDisabled = false,
  isRowSaving = false,
  onToggleBoolean,
  onSaveNumeric,
}) {
  const { habit, version, log, state, editability } = entry
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const [draftValue, setDraftValue] = useState(() =>
    log?.value !== null && log?.value !== undefined ? String(log.value) : '',
  )
  const [fieldError, setFieldError] = useState('')

  const titleId = `daily-habit-title-${habit.id}`
  const checkboxId = `daily-habit-check-${habit.id}`
  const inputId = `daily-habit-value-${habit.id}`
  const errorId = `daily-habit-error-${habit.id}`

  const badge =
    STATE_BADGE_MAP[state] ?? STATE_BADGE_MAP[DAILY_STATES.PENDING]
  const BadgeIcon = badge.Icon
  const stateLabel = DAILY_STATE_LABELS[state] ?? DAILY_STATE_LABELS.pending
  const progressText = formatLogProgress(entry)

  function handleCheckboxChange(event) {
    if (isDisabled || !editability.editable) {
      return
    }
    onToggleBoolean(habit, event.target.checked)
  }

  function handleDraftChange(event) {
    setDraftValue(event.target.value)
    if (fieldError) {
      setFieldError('')
    }
  }

  async function handleNumericSubmit(event) {
    event.preventDefault()
    if (isDisabled || !editability.editable) {
      return
    }
    const result = await onSaveNumeric(habit, draftValue)
    if (!mountedRef.current) {
      return
    }
    if (result?.ok) {
      setFieldError('')
      const savedValue = result.log?.value
      setDraftValue(
        savedValue !== null && savedValue !== undefined
          ? String(savedValue)
          : '',
      )
      return
    }
    if (result?.errors?.value) {
      setFieldError(result.errors.value)
    }
  }

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className="rounded-lg border border-border bg-surface p-4 shadow-xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id={titleId}
                className="text-base font-semibold text-text"
              >
                {habit.name}
              </h3>
              <span className="inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text-muted">
                {habit.category}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
              >
                <BadgeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {stateLabel}
              </span>
            </div>

            <p className="text-sm text-text-muted">
              {formatTargetSummary(version, habit.targetTimeLabel)}
            </p>
            <p className="text-sm text-text-muted">{progressText}</p>
          </div>

          <div className="shrink-0">
            {!editability.editable ? (
              <p className="text-sm text-text-muted">
                {LOG_EDITABILITY_MESSAGES[editability.reason] ??
                  'This log cannot be edited.'}
              </p>
            ) : version.targetType === 'boolean' ? (
              <div className="flex items-center gap-3">
                <label
                  htmlFor={checkboxId}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-border bg-surface-subtle px-3 py-2 text-sm font-medium text-text has-disabled:cursor-not-allowed has-disabled:opacity-60"
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={Boolean(log?.completed)}
                    disabled={isDisabled}
                    aria-label={`Mark ${habit.name} as completed`}
                    onChange={handleCheckboxChange}
                    className="h-5 w-5 rounded border-border accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  />
                  <span>{isRowSaving ? 'Saving…' : 'Completed'}</span>
                </label>
              </div>
            ) : (
              <form
                onSubmit={handleNumericSubmit}
                noValidate
                className="space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={inputId} className="sr-only">
                    Value for {habit.name}
                    {version.targetUnit ? ` (${version.targetUnit})` : ''}
                  </label>
                  <input
                    id={inputId}
                    type="number"
                    step="0.01"
                    min={0}
                    max={MAX_NUMERIC_VALUE}
                    inputMode="decimal"
                    value={draftValue}
                    disabled={isDisabled}
                    onChange={handleDraftChange}
                    aria-invalid={fieldError ? 'true' : undefined}
                    aria-describedby={fieldError ? errorId : undefined}
                    placeholder="0"
                    className="min-h-11 w-28 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  {version.targetUnit && (
                    <span className="text-sm text-text-muted">
                      {version.targetUnit}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={isDisabled}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    {isRowSaving ? 'Saving…' : 'Save'}
                  </button>
                </div>

                {fieldError && (
                  <p
                    id={errorId}
                    className="text-sm text-red-700 dark:text-red-300"
                  >
                    {fieldError}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </article>
    </li>
  )
}
