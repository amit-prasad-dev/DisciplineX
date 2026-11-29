export default function DashboardPlaceholderCard({
  headingId,
  title,
  note,
  icon: Icon,
}) {
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-border bg-surface p-5 flex flex-col justify-between gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold text-text">
          {title}
        </h2>
        {Icon ? (
          <Icon
            size={18}
            strokeWidth={2}
            aria-hidden="true"
            className="shrink-0 text-text-muted"
          />
        ) : null}
      </div>

      <div>
        <p className="text-2xl font-bold text-text">
          <span aria-hidden="true">—</span>
          <span className="sr-only">Not available yet</span>
        </p>
        <p className="mt-1.5 text-xs text-text-muted">{note}</p>
      </div>
    </section>
  )
}
