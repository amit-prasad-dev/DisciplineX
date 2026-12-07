import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { summarizeNumericSeries } from '../../../stats/analyticsChartData.js'
import ChartFigure from './ChartFigure.jsx'
import ChartTooltip from './ChartTooltip.jsx'

/**
 * Lazy-loaded line chart for one (habit, unit) numeric value series, rendered
 * inside an expanded `<details>` block above its matching data table.
 */
export default function NumericTrendChart({ seriesBlock, tableHref }) {
  const { title, targetUnit, targetValue, yDomain, points } = seriesBlock
  const unitSuffix = targetUnit ? ` ${targetUnit}` : ''
  const summary = summarizeNumericSeries(seriesBlock)

  const legend =
    targetValue != null ? (
      <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-4"
            style={{ backgroundColor: 'var(--primary)' }}
          />
          <span>Logged value</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block w-4 border-t-2 border-dashed"
            style={{ borderColor: 'var(--text-muted)' }}
          />
          <span>
            Target ({targetValue}
            {unitSuffix})
          </span>
        </span>
      </div>
    ) : null

  return (
    <ChartFigure
      title={`${title} chart`}
      summary={summary}
      legend={legend}
      hasData={points.length > 0}
      tableHref={tableHref}
      height={240}
      embedded
    >
      <LineChart
        data={points}
        accessibilityLayer={false}
        margin={{ top: 16, right: 20, left: 4, bottom: 8 }}
      >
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
          domain={yDomain}
          width={48}
          tick={{ style: { fill: 'var(--text-muted)', fontSize: 12 } }}
          axisLine={{ style: { stroke: 'var(--border)' } }}
          tickLine={{ style: { stroke: 'var(--border)' } }}
        />
        <Tooltip
          content={(props) => (
            <ChartTooltip
              {...props}
              formatContent={(point) => ({
                heading: point.fullLabel,
                lines: [
                  `Logged: ${point.value}${unitSuffix}`,
                  ...(point.targetValue != null
                    ? [`Target: ${point.targetValue}${unitSuffix}`]
                    : []),
                  point.completed ? 'Target met' : 'Below target',
                ],
              })}
            />
          )}
        />
        {targetValue != null ? (
          <ReferenceLine
            y={targetValue}
            strokeDasharray="5 4"
            style={{ stroke: 'var(--text-muted)' }}
          />
        ) : null}
        <Line
          type="monotone"
          dataKey="value"
          strokeWidth={2}
          isAnimationActive={false}
          style={{ stroke: 'var(--primary)' }}
          dot={{
            r: 4,
            style: {
              fill: 'var(--primary)',
              stroke: 'var(--surface)',
              strokeWidth: 1.5,
            },
          }}
          activeDot={{
            r: 6,
            style: {
              fill: 'var(--primary)',
              stroke: 'var(--text)',
              strokeWidth: 2,
            },
          }}
        />
      </LineChart>
    </ChartFigure>
  )
}
