import { ResponsiveContainer } from 'recharts'

/**
 * Shared accessible chart figure wrapper: heading + plain-language summary
 * above a decorative (`aria-hidden`) Recharts SVG and a "Jump to the data
 * table" link targeting the focusable table region.
 */
export default function ChartFigure({
  title,
  summary,
  note = null,
  legend = null,
  hasData,
  tableHref,
  height = 260,
  embedded = false,
  children,
}) {
  const containerClass = embedded
    ? 'space-y-3'
    : 'space-y-3 rounded-lg border border-border bg-surface p-4 sm:p-5'

  return (
    <figure className={containerClass}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <figcaption className="text-base font-semibold text-text">
          <h3>{title}</h3>
        </figcaption>
        {note ? <p className="text-xs text-text-muted">{note}</p> : null}
      </div>

      <p className="text-sm text-text-muted">{summary}</p>

      {hasData ? (
        <>
          {legend}
          <div
            aria-hidden="true"
            className="w-full min-w-0"
            style={{ height: `${height}px` }}
          >
            <ResponsiveContainer width="100%" height="100%">
              {children}
            </ResponsiveContainer>
          </div>
        </>
      ) : null}

      <p className="text-xs">
        <a
          href={tableHref}
          className="inline-flex min-h-9 items-center font-medium text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Jump to the data table
        </a>
      </p>
    </figure>
  )
}
