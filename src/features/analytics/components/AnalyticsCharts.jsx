import PerHabitChart from './charts/PerHabitChart.jsx'
import WeekdayPatternChart from './charts/WeekdayPatternChart.jsx'
import WeeklyTrendChart from './charts/WeeklyTrendChart.jsx'

/**
 * Lazy-loaded Recharts section rendering the weekly completion trend,
 * per-habit completion rate, and weekday pattern charts above the data tables.
 */
export default function AnalyticsCharts({
  weeklyChartData,
  perHabitChartData,
  weekdayChartData,
}) {
  return (
    <section aria-labelledby="analytics-charts-title" className="space-y-4">
      <h2
        id="analytics-charts-title"
        className="text-lg font-semibold text-text"
      >
        Charts
      </h2>

      <WeeklyTrendChart weeklyChartData={weeklyChartData} />
      <PerHabitChart perHabitChartData={perHabitChartData} />
      <WeekdayPatternChart weekdayChartData={weekdayChartData} />
    </section>
  )
}
