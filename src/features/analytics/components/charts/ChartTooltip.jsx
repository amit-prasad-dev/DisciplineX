/**
 * Semantic theme-aware tooltip rendered by Recharts charts as an enhancement
 * only (all details also live in the matching data table).
 */
export default function ChartTooltip({ active, payload, formatContent }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) {
    return null
  }

  const item = payload[0]?.payload
  if (!item) {
    return null
  }

  const { heading, lines } = formatContent(item)

  return (
    <div
      className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-text shadow-sm"
      style={{
        backgroundColor: 'var(--surface)',
        color: 'var(--text)',
        borderColor: 'var(--border)',
      }}
    >
      <p className="font-semibold text-text">{heading}</p>
      {lines.map((line) => (
        <p key={line} className="mt-0.5 text-text-muted">
          {line}
        </p>
      ))}
    </div>
  )
}
