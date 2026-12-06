import { ANALYTICS_RANGE_OPTIONS } from '../../stats/analyticsView.js'

/**
 * Accessible radio-button group allowing the user to switch analytics ranges.
 */
export default function AnalyticsRangeSelector({
  value,
  onChange,
  disabled = false,
}) {
  return (
    <fieldset
      disabled={disabled}
      className="rounded-lg border border-border bg-surface p-4"
    >
      <legend className="px-1 text-sm font-semibold text-text">Range</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {ANALYTICS_RANGE_OPTIONS.map((option) => {
          const isSelected = value === option.value
          const inputId = `analytics-range-${option.value}`

          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface-subtle text-text hover:bg-surface'
              } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <input
                id={inputId}
                type="radio"
                name="analytics-range"
                value={option.value}
                checked={isSelected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span>{option.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
