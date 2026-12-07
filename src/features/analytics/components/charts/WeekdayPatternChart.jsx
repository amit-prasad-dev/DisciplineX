import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { summarizeWeekdays } from '../../../stats/analyticsChartData.js'
import ChartFigure from './ChartFigure.jsx'
import ChartTooltip from './ChartTooltip.jsx'

function renderWeekdayTooltip(props) {
  return (
    <ChartTooltip
      {...props}
      formatContent={(point) => ({
        heading: point.label,
        lines: [
          point.rate == null
            ? 'Completion rate: —'
            : `Completion rate: ${point.rate}%`,
          point.counts,
        ],
      })}
    />
  )
}

/**
 * Monday-to-Sunday weekday pattern bar chart.
 */
export default function WeekdayPatternChart({ weekdayChartData }) {
  const hasData = weekdayChartData.some((point) => point.rate !== null)
  const showBarLabels = weekdayChartData.length <= 12
  const summary = summarizeWeekdays(weekdayChartData)

  return (
    <ChartFigure
      title="Weekday pattern"
      summary={summary}
      hasData={hasData}
      tableHref="#analytics-weekday-table"
      height={240}
    >
      <BarChart
        data={weekdayChartData}
        accessibilityLayer={false}
        margin={{ top: 20, right: 12, left: 0, bottom: 8 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          style={{ stroke: 'var(--border)' }}
        />
        <XAxis
          dataKey="shortLabel"
          tick={{ style: { fill: 'var(--text-muted)', fontSize: 12 } }}
          axisLine={{ style: { stroke: 'var(--border)' } }}
          tickLine={{ style: { stroke: 'var(--border)' } }}
        />
        <YAxis
          domain={[0, 100]}
          width={44}
          tickFormatter={(value) => `${value}%`}
          tick={{ style: { fill: 'var(--text-muted)', fontSize: 12 } }}
          axisLine={{ style: { stroke: 'var(--border)' } }}
          tickLine={{ style: { stroke: 'var(--border)' } }}
        />
        <Tooltip
          cursor={{ style: { fill: 'var(--surface-subtle)' } }}
          content={renderWeekdayTooltip}
        />
        <Bar
          dataKey="rate"
          isAnimationActive={false}
          radius={[4, 4, 0, 0]}
          style={{ fill: 'var(--primary)' }}
        >
          {showBarLabels ? (
            <LabelList
              dataKey="rate"
              position="top"
              formatter={(value) => (value == null ? '' : `${value}%`)}
              isAnimationActive={false}
              style={{ fill: 'var(--text)', fontSize: 11 }}
            />
          ) : null}
        </Bar>
      </BarChart>
    </ChartFigure>
  )
}
