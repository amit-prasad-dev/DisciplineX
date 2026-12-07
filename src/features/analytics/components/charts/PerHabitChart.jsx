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
import { summarizePerHabit } from '../../../stats/analyticsChartData.js'
import ChartFigure from './ChartFigure.jsx'
import ChartTooltip from './ChartTooltip.jsx'

function renderPerHabitTooltip(props) {
  return (
    <ChartTooltip
      {...props}
      formatContent={(point) => ({
        heading: point.isArchived ? `${point.name} (archived)` : point.name,
        lines: [`Completion rate: ${point.rate}%`, point.counts],
      })}
    />
  )
}

/**
 * Horizontal per-habit completion rate bar chart sorted descending by rate.
 */
export default function PerHabitChart({ perHabitChartData }) {
  const rawId = useId()
  const archivedPatternId = `per-habit-archived-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const hasData = perHabitChartData.length > 0
  const hasArchived = perHabitChartData.some((item) => item.isArchived)
  const showBarLabels = perHabitChartData.length <= 12
  const summary = summarizePerHabit(perHabitChartData)
  const height = Math.max(220, perHabitChartData.length * 42 + 44)

  const legend = hasArchived ? (
    <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 rounded-xs"
          style={{ backgroundColor: 'var(--primary)' }}
        />
        <span>Active habit</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 rounded-xs border border-dashed"
          style={{
            borderColor: 'var(--text-muted)',
            backgroundImage:
              'repeating-linear-gradient(45deg, var(--text-muted) 0 2px, transparent 2px 5px)',
          }}
        />
        <span>Archived habit</span>
      </span>
    </div>
  ) : null

  return (
    <ChartFigure
      title="Per-habit completion rate"
      summary={summary}
      legend={legend}
      hasData={hasData}
      tableHref="#analytics-per-habit-table"
      height={height}
    >
      <BarChart
        layout="vertical"
        data={perHabitChartData}
        accessibilityLayer={false}
        margin={{ top: 8, right: 44, left: 8, bottom: 8 }}
      >
        <defs>
          <pattern
            id={archivedPatternId}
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
              strokeWidth="2"
              style={{ stroke: 'var(--text-muted)' }}
            />
          </pattern>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          horizontal={false}
          style={{ stroke: 'var(--border)' }}
        />
        <XAxis
          type="number"
          domain={[0, 100]}
          tickFormatter={(value) => `${value}%`}
          tick={{ style: { fill: 'var(--text-muted)', fontSize: 12 } }}
          axisLine={{ style: { stroke: 'var(--border)' } }}
          tickLine={{ style: { stroke: 'var(--border)' } }}
        />
        <YAxis
          type="category"
          dataKey="axisLabel"
          width={152}
          tick={{ style: { fill: 'var(--text-muted)', fontSize: 12 } }}
          axisLine={{ style: { stroke: 'var(--border)' } }}
          tickLine={{ style: { stroke: 'var(--border)' } }}
        />
        <Tooltip
          cursor={{ style: { fill: 'var(--surface-subtle)' } }}
          content={renderPerHabitTooltip}
        />
        <Bar dataKey="rate" isAnimationActive={false} radius={[0, 4, 4, 0]}>
          {perHabitChartData.map((point) => (
            <Cell
              key={point.habitId}
              style={
                point.isArchived
                  ? {
                      fill: `url(#${archivedPatternId})`,
                      stroke: 'var(--text-muted)',
                      strokeWidth: 1.5,
                      strokeDasharray: '3 2',
                    }
                  : { fill: 'var(--primary)' }
              }
            />
          ))}
          {showBarLabels ? (
            <LabelList
              dataKey="rate"
              position="right"
              formatter={(value) => `${value}%`}
              isAnimationActive={false}
              style={{ fill: 'var(--text)', fontSize: 11 }}
            />
          ) : null}
        </Bar>
      </BarChart>
    </ChartFigure>
  )
}
