import { useState } from 'react'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import LoadingState from '../../components/common/LoadingState.jsx'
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
import { DAY_AGGREGATE_LABELS, getDayAggregate } from '../stats/dayAggregate.js'
import {
  getCalendarMonthLimits,
  getMonthKeyFromDateKey,
} from './calendarModel.js'
import {
  buildMonthView,
  formatDayHeading,
  formatDaySummaryText,
  goToNextMonth,
  goToPreviousMonth,
  goToThisMonth,
} from './calendarView.js'
import CalendarDayDetailPanel from './components/CalendarDayDetailPanel.jsx'
import CalendarGrid from './components/CalendarGrid.jsx'
import CalendarLegend from './components/CalendarLegend.jsx'
import CalendarMonthNav from './components/CalendarMonthNav.jsx'

/**
 * View-only Calendar page displaying monthly completion aggregates and a
 * selected-day breakdown backed by the shared habits and dailyLogs caches.
 */
export default function CalendarPage() {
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

  const [viewState, setViewState] = useState(() => goToThisMonth(todayKey))
  const [selectionAnnouncement, setSelectionAnnouncement] = useState({
    tick: 0,
    text: '',
  })

  const liveRegion = (
    <div role="status" aria-live="polite" className="sr-only">
      {selectionAnnouncement.text && (
        <span key={selectionAnnouncement.tick}>{selectionAnnouncement.text}</span>
      )}
    </div>
  )

  const pageHeading = (
    <div className="space-y-1">
      <h1 className="text-2xl font-bold text-text">Calendar</h1>
      <p className="text-sm text-text-muted">
        Review your completion history and scheduled habits across each month.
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

  if (history.status === 'idle' || history.status === 'loading') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        <LoadingState label="Loading daily logs" />
        {history.slowLoad && (
          <p role="status" className="text-sm text-text-muted">
            Still loading… check your connection.
          </p>
        )}
      </section>
    )
  }

  if (history.status === 'loadError') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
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

  const unconfirmedMessage =
    logsControllerStatus === 'unconfirmed'
      ? logsUnconfirmedMessage
      : habitsViewState === 'unconfirmed'
        ? habitsUnconfirmedMessage
        : ''

  const invalidHabitsNotice = getInvalidHabitsNotice(invalidHabits)
  const invalidLogsNotice = getInvalidLogsNotice(history.invalid)

  if (habits.length === 0) {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        {unconfirmedMessage && (
          <HabitsUnconfirmedBanner message={unconfirmedMessage} />
        )}
        <HabitsInvalidNotice notice={invalidHabitsNotice} />
        <HabitsInvalidNotice
          notice={invalidLogsNotice}
          ariaLabel="Hidden daily logs notice"
        />
        <EmptyState
          title="No habits yet"
          description="Create your first habit to start tracking and reviewing your calendar."
          actionLabel="Create your first habit"
          actionTo="/habits/new"
        />
      </section>
    )
  }

  const limits = getCalendarMonthLimits({ habits, todayKey })
  const currentMonth = getMonthKeyFromDateKey(todayKey)
  const effectiveVisibleMonth =
    viewState.visibleMonth < limits.min
      ? limits.min
      : viewState.visibleMonth > limits.max
        ? limits.max
        : viewState.visibleMonth

  const weeks = buildMonthView({
    habits,
    logsByDate: history.logsByDate,
    monthKey: effectiveVisibleMonth,
    todayKey,
  })

  const selectedAggregate = getDayAggregate({
    habits,
    logsByDate: history.logsByDate,
    dateKey: viewState.selectedDate,
    todayKey,
  })

  function announceDateSelection(dateKey, aggregate) {
    const label = DAY_AGGREGATE_LABELS[aggregate.state]
    const summary = formatDaySummaryText(aggregate)
    setSelectionAnnouncement((prev) => ({
      tick: prev.tick + 1,
      text: `Selected ${formatDayHeading(dateKey)}: ${label}, ${summary}`,
    }))
  }

  function handlePrevMonth() {
    setViewState((prev) =>
      goToPreviousMonth(
        {
          visibleMonth: effectiveVisibleMonth,
          selectedDate: prev.selectedDate,
        },
        limits,
      ),
    )
  }

  function handleNextMonth() {
    setViewState((prev) =>
      goToNextMonth(
        {
          visibleMonth: effectiveVisibleMonth,
          selectedDate: prev.selectedDate,
        },
        limits,
      ),
    )
  }

  function handleThisMonth() {
    const next = goToThisMonth(todayKey)
    setViewState(next)
    const todayAggregate = getDayAggregate({
      habits,
      logsByDate: history.logsByDate,
      dateKey: todayKey,
      todayKey,
    })
    announceDateSelection(todayKey, todayAggregate)
  }

  function handleSelectDate(dateKey) {
    setViewState({
      visibleMonth: effectiveVisibleMonth,
      selectedDate: dateKey,
    })
    const aggregate = getDayAggregate({
      habits,
      logsByDate: history.logsByDate,
      dateKey,
      todayKey,
    })
    announceDateSelection(dateKey, aggregate)
  }

  return (
    <section className="space-y-6">
      {liveRegion}
      {pageHeading}

      {unconfirmedMessage && (
        <HabitsUnconfirmedBanner message={unconfirmedMessage} />
      )}

      <HabitsInvalidNotice notice={invalidHabitsNotice} />
      <HabitsInvalidNotice
        notice={invalidLogsNotice}
        ariaLabel="Hidden daily logs notice"
      />

      <CalendarMonthNav
        visibleMonth={effectiveVisibleMonth}
        currentMonth={currentMonth}
        selectedDate={viewState.selectedDate}
        todayKey={todayKey}
        limits={limits}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onThisMonth={handleThisMonth}
      />

      <CalendarGrid
        monthKey={effectiveVisibleMonth}
        weeks={weeks}
        selectedDate={viewState.selectedDate}
        onSelectDate={handleSelectDate}
      />

      <CalendarLegend />

      <CalendarDayDetailPanel
        dateKey={viewState.selectedDate}
        aggregate={selectedAggregate}
      />
    </section>
  )
}
