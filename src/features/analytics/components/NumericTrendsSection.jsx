import { Suspense, lazy, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import LazyRouteBoundary from '../../../components/common/LazyRouteBoundary.jsx'
import LoadingState from '../../../components/common/LoadingState.jsx'
import { buildNumericSeriesRows } from '../../stats/analyticsView.js'

const NumericTrendChart = lazy(() => import('./charts/NumericTrendChart.jsx'))

/**
 * Collapsible per-(habit, unit) numeric sections (closed by default).
 * Each expanded block renders its lazy-loaded line chart paired with a data
 * table below a "Jump to the data table" anchor link.
 */
export default function NumericTrendsSection({
  numericTrends,
  numericChartData = [],
  isLoadError = false,
}) {
  const [openBlocks, setOpenBlocks] = useState({})

  const { windowNote, blocks } = !isLoadError
    ? buildNumericSeriesRows(numericTrends)
    : { windowNote: null, blocks: [] }

  const chartBlockByKey = new Map(
    numericChartData.map((item) => [item.key, item]),
  )

  function handleBlockToggle(key, isOpen) {
    setOpenBlocks((prev) => {
      if (Boolean(prev[key]) === isOpen) {
        return prev
      }
      return { ...prev, [key]: isOpen }
    })
  }

  return (
    <section aria-labelledby="analytics-numeric-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="analytics-numeric-title"
          className="text-lg font-semibold text-text"
        >
          Numeric value trend
        </h2>
        {windowNote ? (
          <p className="text-xs text-text-muted">{windowNote}</p>
        ) : null}
      </div>

      {isLoadError ? (
        <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted">
          <span aria-hidden="true">—</span>
          <span className="sr-only">Numeric value trends unavailable</span>
        </div>
      ) : blocks.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted">
          No logged numeric values in this range.
        </div>
      ) : (
        <div className="space-y-3">
          {blocks.map((block, index) => {
            const isOpen = Boolean(openBlocks[block.key])
            const chartBlock = chartBlockByKey.get(block.key) ?? null
            const tableId = `analytics-numeric-table-${index}`

            return (
              <details
                key={block.key}
                open={isOpen}
                onToggle={(event) =>
                  handleBlockToggle(block.key, event.currentTarget.open)
                }
                className="group rounded-lg border border-border bg-surface"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-text hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  <span>{block.title}</span>
                  <span className="inline-flex items-center gap-2 text-xs font-normal text-text-muted">
                    <span>
                      {block.rows.length === 1
                        ? '1 entry'
                        : `${block.rows.length} entries`}
                    </span>
                    <ChevronRight
                      size={16}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
                    />
                  </span>
                </summary>

                <div className="space-y-4 border-t border-border p-4">
                  {isOpen && chartBlock ? (
                    <LazyRouteBoundary
                      title="Charts unavailable"
                      message="Charts couldn't load. The data tables below still work."
                      showReload={false}
                      resetKey={block.key}
                    >
                      <Suspense fallback={<LoadingState label="Loading charts" />}>
                        <NumericTrendChart
                          seriesBlock={chartBlock}
                          tableHref={`#${tableId}`}
                        />
                      </Suspense>
                    </LazyRouteBoundary>
                  ) : null}

                  <div
                    id={tableId}
                    tabIndex={0}
                    role="region"
                    aria-label={`${block.title} values table`}
                    className="overflow-x-auto rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <table className="w-full min-w-[26rem] border-collapse text-left text-sm">
                      <caption className="sr-only">
                        {block.title} recorded numeric values and targets
                      </caption>
                      <thead>
                        <tr className="border-b border-border bg-surface-subtle text-xs font-semibold text-text-muted">
                          <th scope="col" className="px-4 py-2.5">
                            Date
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Logged value
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Target
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Outcome
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {block.rows.map((row) => (
                          <tr key={row.dateKey}>
                            <th
                              scope="row"
                              className="px-4 py-2.5 font-medium text-text"
                            >
                              {row.dateLabel}
                            </th>
                            <td className="px-4 py-2.5 font-semibold text-text">
                              {row.valueText}
                            </td>
                            <td className="px-4 py-2.5 text-text-muted">
                              {row.targetText}
                            </td>
                            <td className="px-4 py-2.5 text-text-muted">
                              {row.completedText}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </details>
            )
          })}
        </div>
      )}
    </section>
  )
}
