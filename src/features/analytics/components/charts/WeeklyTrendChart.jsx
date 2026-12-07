import { useId } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { summarizeWeeklyTrend } from '../../../stats/analyticsChartData.js'
import ChartFigure from './ChartFigure.jsx'
import ChartTooltip from './ChartTooltip.jsx'

function renderWeeklyTooltip(props) {
  return (
    <ChartTooltip
      {...props}
      formatContent={(point) => ({
        heading: point.fullLabel,
        lines: [
          point.rate == null
            ? 'Completion rate: —'
            : `Completion rate: ${point.rate}%`,
          `${point.completedCount} of ${point.eligibleCount} habit-days`,
          ...(point.isPartial ? ['Partial week'] : []),
        ],
      })}
    />
  )
}

/**
 * Weekly completion rate bar chart (up to latest 26 Monday-first weeks).
 * Partial weeks use a hatched pattern + dashed outline and "so far" labels.
 */
export default function WeeklyTrendChart({ weeklyChartData }) {
  const rawId = useId()
  const patternId = `weekly-partial-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const { points, omittedWeeksCount, isTruncated } = weeklyChartData
  const hasPlottedPoints = points.some((point) => point.rate !== null)
  const hasPartialBars = points.some(
    (point) => point.rate !== null && point.isPartial,
  )
  const showBarLabels = points.length <= 12
  const summary = summarizeWeeklyTrend(weeklyChartData)
  const omittedNote = isTruncated
    ? `Showing the latest 26 weeks (${omittedWeeksCount} earlier omitted); the table lists all.`
    : null

  const legend = hasPartialBars ? (
    <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 rounded-xs"
          style={{ backgroundColor: 'var(--primary)' }}
        />
        <span>Full closed week</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 rounded-xs border border-dashed"
          style={{
            borderColor: 'var(--primary)',
            backgroundImage:
              'repeating-linear-gradient(45deg, var(--primary) 0 2px, transparent 2px 5px)',
          }}
        />
        <span>Partial week (in progress / clamped)</span>
      </span>
    </div>
  ) : null

  return (
    <ChartFigure
      title="Weekly completion rate"
      summary={summary}
      note={omittedNote}
      legend={legend}
      hasData={hasPlottedPoints}
      tableHref="#analytics-weekly-table"
      height={260}
    >
      <BarChart
        data={points}
        accessibilityLayer={false}
        margin={{ top: 20, right: 12, left: 0, bottom: 8 }}
      >
        <defs>
          <pattern
            id={patternId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" style={{ fill: 'var(--surface)' }} />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              strokeWidth="2.5"
              style={{ stroke: 'var(--primary)' }}
            />
          </pattern>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          style={{ stroke: 'var(--border)' }}
        />
        <XAxis
          dataKey="label"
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
          content={renderWeeklyTooltip}
        />
        <Bar dataKey="rate" isAnimationActive={false} radius={[4, 4, 0, 0]}>
          {points.map((point) => (
            <Cell
              key={point.weekStart}
              style={
                point.isPartial
                  ? {
                      fill: `url(#${patternId})`,
                      stroke: 'var(--primary)',
                      strokeWidth: 2,
                      strokeDasharray: '4 2',
                    }
                  : { fill: 'var(--primary)' }
              }
            />
          ))}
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
