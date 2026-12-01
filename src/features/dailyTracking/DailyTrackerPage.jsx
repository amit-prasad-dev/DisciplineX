import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import LoadingState from '../../components/common/LoadingState.jsx'
import { useDailyLogs, useDailyLogsDate } from '../../hooks/useDailyLogs.js'
import { useHabits } from '../../hooks/useHabits.js'
import { useTodayKey } from '../../hooks/useTodayKey.js'
import { resolveInitialTrackerDate } from '../calendar/calendarView.js'
import {
  HabitsInvalidNotice,
  HabitsLoadErrorBlock,
  HabitsLoadingBlock,
  HabitsUnconfirmedBanner,
} from '../habits/components/HabitsStatusBlocks.jsx'
import { getHabitsViewState } from '../habits/habitsViewState.js'
import DailyHabitRow from './components/DailyHabitRow.jsx'
import DateSelector from './components/DateSelector.jsx'
import { getTrackerEntries } from './dailyLogOperations.js'
import { getDailySummary } from './dailyState.js'
import {
  buildSaveAnnouncement,
  formatDailyTrackerHeader,
  getDateNavLimits,
  getInvalidLogsNotice,
} from './dailyTrackerView.js'

/**
 * Daily habit logging page for today, past, and scheduled future dates.
 */
export default function DailyTrackerPage() {
  const { todayKey } = useTodayKey()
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
  const areHabitsReady =
    habitsViewState === 'ready' || habitsViewState === 'unconfirmed'

  const [searchParams] = useSearchParams()
  const [initialDateParam] = useState(() => searchParams.get('date'))
  const hasUserChosenDateRef = useRef(false)
  const hasAppliedDateParamRef = useRef(areHabitsReady)

  const [selectedDate, setSelectedDate] = useState(() => {
    if (!areHabitsReady) {
      return todayKey
    }
    const initialLimits = getDateNavLimits({ habits, todayKey })
    return (
      resolveInitialTrackerDate({
        dateParam: searchParams.get('date'),
        limits: initialLimits,
        hasUserChosenDate: false,
        areHabitsReady: true,
      }) ?? todayKey
    )
  })

  useEffect(() => {
    if (hasAppliedDateParamRef.current || !areHabitsReady) {
      return
    }
    hasAppliedDateParamRef.current = true
    const limits = getDateNavLimits({ habits, todayKey })
    const resolvedDate = resolveInitialTrackerDate({
      dateParam: initialDateParam,
      limits,
      hasUserChosenDate: hasUserChosenDateRef.current,
      areHabitsReady,
    })
    if (resolvedDate) {
      setSelectedDate(resolvedDate)
    }
  }, [areHabitsReady, habits, initialDateParam, todayKey])
  const {
    isSaving,
    status: logsControllerStatus,
    unconfirmedMessage: logsUnconfirmedMessage,
    saveLog,
  } = useDailyLogs()
  const { dateState, retry: retryDateLogs } = useDailyLogsDate(selectedDate)

  const mountedRef = useRef(true)
  const saveLockRef = useRef(false)
  const headingRef = useRef(null)
  const saveErrorRef = useRef(null)

  const [pendingHabitId, setPendingHabitId] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [saveErrorFocusTick, setSaveErrorFocusTick] = useState(0)
  const [announcement, setAnnouncement] = useState({ tick: 0, text: '' })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (saveErrorFocusTick > 0 && saveErrorRef.current) {
      saveErrorRef.current.focus()
    }
  }, [saveErrorFocusTick])

  const isControlsDisabled = isSaving || logsControllerStatus === 'unconfirmed'
  const unconfirmedMessage =
    logsControllerStatus === 'unconfirmed'
      ? logsUnconfirmedMessage
      : habitsViewState === 'unconfirmed'
        ? habitsUnconfirmedMessage
        : ''

  function handleSelectDate(nextDateKey) {
    hasUserChosenDateRef.current = true
    setSaveError('')
    setSelectedDate(nextDateKey)
  }

  function handleDismissSaveError() {
    setSaveError('')
    headingRef.current?.focus()
  }

  async function performSave({ habit, version, input }) {
    if (
      saveLockRef.current ||
      isSaving ||
      logsControllerStatus === 'unconfirmed'
    ) {
      return null
    }

    saveLockRef.current = true
    if (mountedRef.current) {
      setPendingHabitId(habit.id)
      setSaveError('')
    }

    try {
      const result = await saveLog({ habit, dateKey: selectedDate, input })
      if (!mountedRef.current) {
        return result
      }

      if (result?.ok) {
        setSaveError('')
        const text = buildSaveAnnouncement({
          habit,
          version,
          log: result.log,
          changed: result.changed,
        })
        setAnnouncement((prev) => ({ tick: prev.tick + 1, text }))
        return result
      }

      if (result?.errors?.form) {
        setSaveError(result.errors.form)
        setSaveErrorFocusTick((tick) => tick + 1)
      }
      return result
    } finally {
      saveLockRef.current = false
      if (mountedRef.current) {
        setPendingHabitId(null)
      }
    }
  }

  const liveRegion = (
    <div role="status" aria-live="polite" className="sr-only">
      {announcement.text && (
        <span key={announcement.tick}>{announcement.text}</span>
      )}
    </div>
  )

  const pageHeading = (
    <div className="space-y-1">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-bold text-text focus:outline-none"
      >
        Daily Tracker
      </h1>
      <p className="text-sm text-text-muted">
        Log completions and numeric progress one day at a time.
      </p>
    </div>
  )

  if (habitsViewState === 'loading') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        <HabitsLoadingBlock slowLoad={habitsSlowLoad} />
      </section>
    )
  }

  if (habitsViewState === 'loadError') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        <HabitsLoadErrorBlock
          loadError={habitsLoadError}
          onRetry={retryHabits}
        />
      </section>
    )
  }

  if (activeHabits.length === 0) {
    if (dateState.status === 'loading') {
      return (
        <section className="space-y-6">
          {liveRegion}
          {pageHeading}
          <LoadingState label="Loading daily logs" />
          {dateState.slowLoad && (
            <p role="status" className="text-sm text-text-muted">
              Still loading… check your connection.
            </p>
          )}
        </section>
      )
    }

    if (dateState.status === 'loadError') {
      return (
        <section className="space-y-6">
          {liveRegion}
          {pageHeading}
          <ErrorState
            title="Couldn't load daily logs"
            message={
              dateState.loadError ??
              "Couldn't load daily logs. Please try again."
            }
            actionLabel="Retry"
            onRetry={retryDateLogs}
          />
        </section>
      )
    }

    if (habits.length === 0) {
      return (
        <section className="space-y-6">
          {liveRegion}
          {pageHeading}
          {unconfirmedMessage && (
            <HabitsUnconfirmedBanner message={unconfirmedMessage} />
          )}
          <EmptyState
            title="No habits yet"
            description="Create your first habit to start tracking your daily routine."
            actionLabel="Create your first habit"
            actionTo="/habits/new"
          />
        </section>
      )
    }

    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        {unconfirmedMessage && (
          <HabitsUnconfirmedBanner message={unconfirmedMessage} />
        )}
        <div className="rounded-lg border border-border bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-text">
            You have no active habits.
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Restore an archived habit or create a new one to log daily progress.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/habits"
              className="inline-flex min-h-11 items-center rounded-md border border-border bg-surface-subtle px-4 py-2 text-sm font-medium text-text hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              My Habits
            </Link>
            <Link
              to="/habits/new"
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Create a habit
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const limits = getDateNavLimits({ habits, todayKey })
  const invalidLogsNotice =
    dateState.status === 'ready'
      ? getInvalidLogsNotice(dateState.invalid)
      : null
  const entries =
    dateState.status === 'ready'
      ? getTrackerEntries({
          habits,
          logsByHabitId: dateState.logsByHabitId,
          dateKey: selectedDate,
          todayKey,
        })
      : []
  const summary = getDailySummary(entries)
  const headerSummaryText =
    dateState.status === 'ready'
      ? formatDailyTrackerHeader({
          summary,
          dateKey: selectedDate,
          todayKey,
        })
      : ''

  return (
    <section className="space-y-6">
      {liveRegion}
      {pageHeading}

      {unconfirmedMessage && (
        <HabitsUnconfirmedBanner message={unconfirmedMessage} />
      )}

      {saveError && (
        <div
          ref={saveErrorRef}
          tabIndex={-1}
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 focus:outline-none dark:text-red-300"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <p>{saveError}</p>
          </div>
          <button
            type="button"
            onClick={handleDismissSaveError}
            aria-label="Dismiss error"
            className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface px-2 text-text hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <DateSelector
        selectedDate={selectedDate}
        todayKey={todayKey}
        limits={limits}
        disabled={isControlsDisabled}
        onSelectDate={handleSelectDate}
      />

      {dateState.status === 'loading' && (
        <div className="space-y-2">
          <LoadingState label="Loading daily logs" />
          {dateState.slowLoad && (
            <p role="status" className="text-sm text-text-muted">
              Still loading… check your connection.
            </p>
          )}
        </div>
      )}

      {dateState.status === 'loadError' && (
        <ErrorState
          title="Couldn't load daily logs"
          message={
            dateState.loadError ??
            "Couldn't load daily logs. Please try again."
          }
          actionLabel="Retry"
          onRetry={retryDateLogs}
        />
      )}

      {dateState.status === 'ready' && (
        <div className="space-y-4">
          <HabitsInvalidNotice
            notice={invalidLogsNotice}
            ariaLabel="Hidden daily logs notice"
          />

          {entries.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 text-center">
              <p className="text-sm text-text-muted">
                No habits are scheduled for this date.
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium text-text-muted">
                {headerSummaryText}
              </p>
              <ul aria-label="Daily habits" className="space-y-3">
                {entries.map((entry) => (
                  <DailyHabitRow
                    key={`${selectedDate}:${entry.habit.id}`}
                    entry={entry}
                    isDisabled={isControlsDisabled}
                    isRowSaving={isSaving && pendingHabitId === entry.habit.id}
                    onToggleBoolean={(habit, completed) =>
                      performSave({
                        habit,
                        version: entry.version,
                        input: { completed },
                      })
                    }
                    onSaveNumeric={(habit, value) =>
                      performSave({
                        habit,
                        version: entry.version,
                        input: { value },
                      })
                    }
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  )
}
