import { AlertCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTodayKey } from '../../../hooks/useTodayKey.js'
import { addDaysToDateKey } from '../../../utils/date.js'
import {
  CHALLENGE_PRESETS,
  MAX_CREATE_DURATION,
  MAX_LINKED_HABITS,
  MAX_PERCENT_VALUE,
  MAX_START_AHEAD_DAYS,
  MIN_PERCENT_VALUE,
  SUCCESS_RULE_TYPES,
} from '../challengeConstants.js'
import { toCreateChallengeInput } from '../challengeView.js'

const INPUT_BASE_CLASS =
  'mt-1.5 block w-full rounded-md border border-border bg-bg px-3 py-2.5 text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

const FIELD_ORDER = [
  'form',
  'title',
  'description',
  'startDate',
  'durationDays',
  'successRule',
  'linkedHabitIds',
]

function getErrorSummaryItems(errors, fieldTargetIds) {
  if (!errors || typeof errors !== 'object') {
    return []
  }
  const items = []
  for (const key of FIELD_ORDER) {
    if (errors[key]) {
      items.push({
        key,
        message: errors[key],
        targetId: fieldTargetIds[key] ?? null,
      })
    }
  }
  for (const key of Object.keys(errors)) {
    if (!FIELD_ORDER.includes(key) && errors[key]) {
      items.push({
        key,
        message: errors[key],
        targetId: fieldTargetIds[key] ?? null,
      })
    }
  }
  return items
}

/**
 * Form for creating a new discipline challenge. Keeps typed values intact
 * across todayKey rollovers and submit failures.
 */
export default function ChallengeForm({
  activeHabits,
  isDisabled = false,
  onSubmit,
  onSuccess,
}) {
  const { todayKey } = useTodayKey()

  const [formValues, setFormValues] = useState(() => ({
    title: '',
    description: '',
    startDate: todayKey,
    durationPreset: '30',
    customDurationDays: '',
    ruleType: SUCCESS_RULE_TYPES.ALL_DAYS,
    percent: '80',
    linkedHabitIds: [],
  }))

  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitFailureCount, setSubmitFailureCount] = useState(0)

  const submitLockRef = useRef(false)
  const mountedRef = useRef(false)
  const errorSummaryRef = useRef(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (submitFailureCount > 0) {
      errorSummaryRef.current?.focus()
    }
  }, [submitFailureCount])

  const maxStartDate = addDaysToDateKey(todayKey, MAX_START_AHEAD_DAYS)
  const isCustomDuration = formValues.durationPreset === 'custom'
  const isPercentRule = formValues.ruleType === SUCCESS_RULE_TYPES.MIN_PERCENT
  const isFormDisabled = isDisabled || isSubmitting

  const fieldTargetIds = {
    title: 'challenge-title',
    description: 'challenge-description',
    startDate: 'challenge-start-date',
    durationDays: isCustomDuration
      ? 'challenge-duration-custom-value'
      : 'challenge-duration-30',
    successRule: isPercentRule
      ? 'challenge-rule-percent'
      : 'challenge-rule-all',
    linkedHabitIds:
      activeHabits.length > 0
        ? `challenge-habit-${activeHabits[0].id}`
        : undefined,
  }

  function updateField(field, value) {
    setFormValues((prev) => ({ ...prev, [field]: value }))
  }

  function toggleLinkedHabit(habitId) {
    setFormValues((prev) => {
      const exists = prev.linkedHabitIds.includes(habitId)
      const nextIds = exists
        ? prev.linkedHabitIds.filter((id) => id !== habitId)
        : [...prev.linkedHabitIds, habitId]
      return { ...prev, linkedHabitIds: nextIds }
    })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitLockRef.current || isDisabled) {
      return
    }

    submitLockRef.current = true
    setIsSubmitting(true)

    try {
      const result = await onSubmit(toCreateChallengeInput(formValues))
      if (!mountedRef.current) {
        return
      }

      if (result?.ok) {
        onSuccess(result.challenge)
        return
      }

      setErrors(result?.errors ?? { form: 'Unable to create challenge.' })
      setSubmitFailureCount((count) => count + 1)
    } finally {
      submitLockRef.current = false
      if (mountedRef.current) {
        setIsSubmitting(false)
      }
    }
  }

  const errorSummaryItems = getErrorSummaryItems(errors, fieldTargetIds)

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-2xl space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {isSubmitting ? 'Saving challenge…' : ''}
      </div>

      {errorSummaryItems.length > 0 ? (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="challenge-form-errors-title"
          className="rounded-lg border border-border bg-surface-subtle p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0 text-text"
            />
            <h2
              id="challenge-form-errors-title"
              className="text-sm font-semibold text-text"
            >
              Please review the form before continuing
            </h2>
          </div>

          <ul className="m-0 mt-2.5 list-disc space-y-1.5 pl-5 text-sm">
            {errorSummaryItems.map((item) => (
              <li key={item.key} className="text-text">
                {item.targetId ? (
                  <a
                    href={`#${item.targetId}`}
                    onClick={(event) => {
                      event.preventDefault()
                      document.getElementById(item.targetId)?.focus()
                    }}
                    className="text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {item.message}
                  </a>
                ) : (
                  <span>{item.message}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-5 rounded-lg border border-border bg-surface p-5 sm:p-6">
        <div>
          <label
            htmlFor="challenge-title"
            className="block text-sm font-medium text-text"
          >
            Title
          </label>
          <input
            id="challenge-title"
            type="text"
            value={formValues.title}
            disabled={isFormDisabled}
            onChange={(event) => updateField('title', event.target.value)}
            aria-invalid={errors.title ? 'true' : undefined}
            aria-describedby={errors.title ? 'challenge-title-error' : undefined}
            placeholder="e.g. 30-Day Morning Consistency"
            className={INPUT_BASE_CLASS}
          />
          {errors.title ? (
            <p
              id="challenge-title-error"
              className="mt-1.5 text-xs font-medium text-text"
            >
              {errors.title}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="challenge-description"
            className="block text-sm font-medium text-text"
          >
            Description (optional)
          </label>
          <textarea
            id="challenge-description"
            rows={3}
            value={formValues.description}
            disabled={isFormDisabled}
            onChange={(event) => updateField('description', event.target.value)}
            aria-invalid={errors.description ? 'true' : undefined}
            aria-describedby={
              errors.description ? 'challenge-description-error' : undefined
            }
            placeholder="Optional short goal or reminder"
            className={INPUT_BASE_CLASS}
          />
          {errors.description ? (
            <p
              id="challenge-description-error"
              className="mt-1.5 text-xs font-medium text-text"
            >
              {errors.description}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="challenge-start-date"
            className="block text-sm font-medium text-text"
          >
            Start date
          </label>
          <input
            id="challenge-start-date"
            type="date"
            min={todayKey}
            max={maxStartDate}
            value={formValues.startDate}
            disabled={isFormDisabled}
            onChange={(event) => updateField('startDate', event.target.value)}
            aria-invalid={errors.startDate ? 'true' : undefined}
            aria-describedby={
              errors.startDate ? 'challenge-start-date-error' : undefined
            }
            className={`${INPUT_BASE_CLASS} max-w-xs`}
          />
          {errors.startDate ? (
            <p
              id="challenge-start-date-error"
              className="mt-1.5 text-xs font-medium text-text"
            >
              {errors.startDate}
            </p>
          ) : null}
        </div>

        <fieldset
          aria-describedby={
            errors.durationDays ? 'challenge-duration-error' : undefined
          }
          className="space-y-3"
        >
          <legend className="text-sm font-medium text-text">Duration</legend>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {CHALLENGE_PRESETS.map((days) => {
              const id = `challenge-duration-${days}`
              const strVal = String(days)
              return (
                <label
                  key={days}
                  htmlFor={id}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
                >
                  <input
                    id={id}
                    type="radio"
                    name="durationPreset"
                    value={strVal}
                    checked={formValues.durationPreset === strVal}
                    disabled={isFormDisabled}
                    onChange={() => updateField('durationPreset', strVal)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>{days} days</span>
                </label>
              )
            })}

            <label
              htmlFor="challenge-duration-custom"
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
            >
              <input
                id="challenge-duration-custom"
                type="radio"
                name="durationPreset"
                value="custom"
                checked={isCustomDuration}
                disabled={isFormDisabled}
                onChange={() => updateField('durationPreset', 'custom')}
                className="h-4 w-4 accent-primary"
              />
              <span>Custom</span>
            </label>
          </div>

          {isCustomDuration ? (
            <div>
              <label
                htmlFor="challenge-duration-custom-value"
                className="block text-xs font-medium text-text"
              >
                Custom days (1–{MAX_CREATE_DURATION})
              </label>
              <input
                id="challenge-duration-custom-value"
                type="number"
                min={1}
                max={MAX_CREATE_DURATION}
                step={1}
                value={formValues.customDurationDays}
                disabled={isFormDisabled}
                onChange={(event) =>
                  updateField('customDurationDays', event.target.value)
                }
                aria-invalid={errors.durationDays ? 'true' : undefined}
                aria-describedby={
                  errors.durationDays ? 'challenge-duration-error' : undefined
                }
                className={`${INPUT_BASE_CLASS} max-w-xs`}
              />
            </div>
          ) : null}

          {errors.durationDays ? (
            <p
              id="challenge-duration-error"
              className="text-xs font-medium text-text"
            >
              {errors.durationDays}
            </p>
          ) : null}
        </fieldset>

        <fieldset
          aria-describedby={
            errors.successRule ? 'challenge-rule-error' : undefined
          }
          className="space-y-3"
        >
          <legend className="text-sm font-medium text-text">
            Success rule
          </legend>
          <div className="space-y-2.5">
            <label
              htmlFor="challenge-rule-all"
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
            >
              <input
                id="challenge-rule-all"
                type="radio"
                name="ruleType"
                value={SUCCESS_RULE_TYPES.ALL_DAYS}
                checked={formValues.ruleType === SUCCESS_RULE_TYPES.ALL_DAYS}
                disabled={isFormDisabled}
                onChange={() =>
                  updateField('ruleType', SUCCESS_RULE_TYPES.ALL_DAYS)
                }
                className="h-4 w-4 accent-primary"
              />
              <span>Every day, every linked habit completed</span>
            </label>

            <label
              htmlFor="challenge-rule-min"
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
            >
              <input
                id="challenge-rule-min"
                type="radio"
                name="ruleType"
                value={SUCCESS_RULE_TYPES.MIN_PERCENT}
                checked={isPercentRule}
                disabled={isFormDisabled}
                onChange={() =>
                  updateField('ruleType', SUCCESS_RULE_TYPES.MIN_PERCENT)
                }
                className="h-4 w-4 accent-primary"
              />
              <span>At least a target percentage completed</span>
            </label>
          </div>

          {isPercentRule ? (
            <div>
              <label
                htmlFor="challenge-rule-percent"
                className="block text-xs font-medium text-text"
              >
                Target percentage ({MIN_PERCENT_VALUE}–{MAX_PERCENT_VALUE}%)
              </label>
              <input
                id="challenge-rule-percent"
                type="number"
                min={MIN_PERCENT_VALUE}
                max={MAX_PERCENT_VALUE}
                step={1}
                value={formValues.percent}
                disabled={isFormDisabled}
                onChange={(event) => updateField('percent', event.target.value)}
                aria-invalid={errors.successRule ? 'true' : undefined}
                aria-describedby={
                  errors.successRule ? 'challenge-rule-error' : undefined
                }
                className={`${INPUT_BASE_CLASS} max-w-xs`}
              />
            </div>
          ) : null}

          {errors.successRule ? (
            <p
              id="challenge-rule-error"
              className="text-xs font-medium text-text"
            >
              {errors.successRule}
            </p>
          ) : null}
        </fieldset>

        <fieldset
          aria-describedby={
            errors.linkedHabitIds ? 'challenge-habits-error' : undefined
          }
          className="space-y-3"
        >
          <legend className="text-sm font-medium text-text">
            Linked habits (select 1–{MAX_LINKED_HABITS})
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeHabits.map((habit) => {
              const checkboxId = `challenge-habit-${habit.id}`
              const isChecked = formValues.linkedHabitIds.includes(habit.id)
              return (
                <label
                  key={habit.id}
                  htmlFor={checkboxId}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={isChecked}
                      disabled={isFormDisabled}
                      aria-invalid={errors.linkedHabitIds ? 'true' : undefined}
                      onChange={() => toggleLinkedHabit(habit.id)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="truncate font-medium">{habit.name}</span>
                  </span>
                  <span className="shrink-0 text-xs text-text-muted">
                    {habit.category}
                  </span>
                </label>
              )
            })}
          </div>
          {errors.linkedHabitIds ? (
            <p
              id="challenge-habits-error"
              className="text-xs font-medium text-text"
            >
              {errors.linkedHabitIds}
            </p>
          ) : null}
        </fieldset>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isFormDisabled}
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
        >
          {isSubmitting ? 'Saving…' : 'Create challenge'}
        </button>

        <Link
          to="/challenges"
          className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-text transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}
