import { Suspense, lazy, useMemo, useState } from 'react'
import EmptyState from '../../components/common/EmptyState.jsx'
import ErrorState from '../../components/common/ErrorState.jsx'
import LazyRouteBoundary from '../../components/common/LazyRouteBoundary.jsx'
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
import {
  buildNumericChartData,
  buildPerHabitChartData,
  buildWeekdayChartData,
  buildWeeklyChartData,
} from '../stats/analyticsChartData.js'
import { ANALYTICS_RANGES, computeAnalyticsReport } from '../stats/analyticsStats.js'
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsViewState,
} from '../stats/analyticsView.js'
import AnalyticsRangeSelector from './components/AnalyticsRangeSelector.jsx'
import AnalyticsSummarySection from './components/AnalyticsSummarySection.jsx'
import NumericTrendsSection from './components/NumericTrendsSection.jsx'
import PerHabitRatesTable from './components/PerHabitRatesTable.jsx'
import WeekdayPatternTable from './components/WeekdayPatternTable.jsx'
import WeeklyTrendTable from './components/WeeklyTrendTable.jsx'

const AnalyticsCharts = lazy(() => import('./components/AnalyticsCharts.jsx'))

const RANGE_LABEL_BY_VALUE = Object.freeze(
  Object.fromEntries(
    ANALYTICS_RANGE_OPTIONS.map((option) => [option.value, option.label]),
  ),
)

/**
 * Analytics page backed solely by the habits store and the shared single-load
 * dailyLogs session cache (zero additional Firestore reads).
 */
export default function AnalyticsPage() {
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
  const habitsView = getHabitsViewState(habitsSnapshot)

  const {
    history,
    status: logsControllerStatus,
    unconfirmedMessage: logsUnconfirmedMessage,
    retry: retryHistory,
  } = useDailyLogs()

  const [range, setRange] = useState(ANALYTICS_RANGES.THIRTY_DAYS)
  const [rangeAnnouncement, setRangeAnnouncement] = useState({
    tick: 0,
    text: '',
  })

  const viewState = getAnalyticsViewState({
    habitsView,
    historyStatus: history.status,
    habitsCount: habits.length,
  })

  const report = useMemo(() => {
    if (viewState !== 'ready') {
      return null
    }
    return computeAnalyticsReport({
      habits,
      logsByDate: history.logsByDate,
      todayKey,
      range,
    })
  }, [viewState, habits, history.logsByDate, todayKey, range])

  const chartData = useMemo(() => {
    if (!report) {
      return null
    }
    return {
      weeklyChartData: buildWeeklyChartData(report.weeklyTrend),
      perHabitChartData: buildPerHabitChartData(report.perHabitRates),
      weekdayChartData: buildWeekdayChartData(report.weekdayPattern),
      numericChartData: buildNumericChartData(report.numericTrends),
    }
  }, [report])

  function handleRangeChange(nextRange) {
    if (nextRange === range) {
      return
    }
    setRange(nextRange)
    const label = RANGE_LABEL_BY_VALUE[nextRange]
    if (label) {
      setRangeAnnouncement((prev) => ({
        tick: prev.tick + 1,
        text: `Showing ${label}`,
      }))
    }
  }

  const liveRegion = (
    <div role="status" aria-live="polite" className="sr-only">
      {rangeAnnouncement.text ? (
        <span key={rangeAnnouncement.tick}>{rangeAnnouncement.text}</span>
      ) : null}
    </div>
  )

  const pageHeading = (
    <div className="space-y-1">
      <h1 className="text-2xl font-bold text-text">Analytics</h1>
      <p className="text-sm text-text-muted">
        Completion trends, habit consistency, weekday patterns, and numeric logs.
      </p>
    </div>
  )

  if (viewState === 'habitsLoading') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        <HabitsLoadingBlock slowLoad={habitsSlowLoad} />
      </section>
    )
  }

  if (viewState === 'habitsError') {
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

  if (viewState === 'history-loading') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        <LoadingState label="Loading daily logs" />
        {history.slowLoad ? (
          <p role="status" className="text-sm text-text-muted">
            Still loading… check your connection.
          </p>
        ) : null}
      </section>
    )
  }

  const invalidHabitsNotice = getInvalidHabitsNotice(invalidHabits)
  const invalidLogsNotice =
    history.status === 'ready' ? getInvalidLogsNotice(history.invalid) : null

  const statusBanners = (
    <>
      {habitsView === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={habitsUnconfirmedMessage} />
      ) : null}
      {logsControllerStatus === 'unconfirmed' ? (
        <HabitsUnconfirmedBanner message={logsUnconfirmedMessage} />
      ) : null}
      <HabitsInvalidNotice notice={invalidHabitsNotice} />
      <HabitsInvalidNotice
        notice={invalidLogsNotice}
        ariaLabel="Hidden daily logs notice"
      />
    </>
  )

  if (viewState === 'noHabits') {
    return (
      <section className="space-y-6">
        {liveRegion}
        {pageHeading}
        {statusBanners}
        <EmptyState
          title="No habits yet"
          description="Create your first habit to start tracking your progress and analytics."
          actionLabel="Create your first habit"
          actionTo="/habits/new"
        />
      </section>
    )
  }

  const isHistoryError = viewState === 'historyError'

  return (
    <section className="space-y-6">
      {liveRegion}
      {pageHeading}
      {statusBanners}

      {isHistoryError ? (
        <ErrorState
          title="Couldn't load daily logs"
          message={
            history.loadError ?? "Couldn't load daily logs. Please try again."
          }
          actionLabel="Retry"
          onRetry={retryHistory}
        />
      ) : null}

      <AnalyticsRangeSelector
        value={range}
        onChange={handleRangeChange}
        disabled={isHistoryError}
      />

      <AnalyticsSummarySection
        summary={report?.summary ?? null}
        isLoadError={isHistoryError}
      />

      {!isHistoryError && report?.summary.hasEnoughData && chartData ? (
        <LazyRouteBoundary
          title="Charts unavailable"
          message="Charts couldn't load. The data tables below still work."
          showReload={false}
          resetKey={range}
        >
          <Suspense fallback={<LoadingState label="Loading charts" />}>
            <AnalyticsCharts
              weeklyChartData={chartData.weeklyChartData}
              perHabitChartData={chartData.perHabitChartData}
              weekdayChartData={chartData.weekdayChartData}
            />
          </Suspense>
        </LazyRouteBoundary>
      ) : null}

      <WeeklyTrendTable
        weeklyTrend={report?.weeklyTrend ?? []}
        hasEnoughData={report?.summary.hasEnoughData ?? false}
        closedDaysInRange={report?.summary.closedDaysInRange ?? 0}
        isLoadError={isHistoryError}
      />

      <PerHabitRatesTable
        perHabitRates={report?.perHabitRates ?? []}
        habits={habits}
        isLoadError={isHistoryError}
      />

      <WeekdayPatternTable
        weekdayPattern={report?.weekdayPattern ?? []}
        isLoadError={isHistoryError}
      />

      <NumericTrendsSection
        numericTrends={
          report?.numericTrends ?? { windowLimitedTo90Days: false, series: [] }
        }
        numericChartData={chartData?.numericChartData ?? []}
        isLoadError={isHistoryError}
      />
    </section>
  )
}
