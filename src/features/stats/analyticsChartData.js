import { parseDateKey } from '../../utils/date.js'
import { WEEKDAY_OPTIONS } from '../habits/habitConstants.js'
import { formatDateKeyForDisplay } from '../habits/habitDisplay.js'
import { isPlainObject } from '../habits/habitValidation.js'
import {
  buildPerHabitRows,
  buildWeekdayRows,
  buildWeeklyRows,
  formatCountOfEligible,
} from './analyticsView.js'
import { formatCompletionRate } from './habitStats.js'

export const MAX_WEEKLY_CHART_WEEKS = 26

const MONTH_SHORT_NAMES = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
])

const WEEKDAY_SHORT_BY_KEY = Object.freeze(
  Object.fromEntries(WEEKDAY_OPTIONS.map((day) => [day.key, day.shortLabel])),
)

function formatShortDayMonth(dateKey) {
  const { month, day } = parseDateKey(dateKey)
  return `${day} ${MONTH_SHORT_NAMES[month - 1]}`
}

function truncateLabel(text, maxLength = 20) {
  if (typeof text !== 'string') {
    throw new Error('truncateLabel requires a string.')
  }
  if (text.length <= maxLength) {
    return text
  }
  return `${text.slice(0, maxLength - 1).trimEnd()}\u2026`
}

function computeNumericYDomain(points) {
  let minVal = 0
  let maxVal = 0
  let initialized = false

  for (const point of points) {
    const candidates = [point.value]
    if (typeof point.targetValue === 'number' && Number.isFinite(point.targetValue)) {
      candidates.push(point.targetValue)
    }
    for (const candidate of candidates) {
      if (!initialized) {
        minVal = Math.min(0, candidate)
        maxVal = candidate
        initialized = true
      } else {
        if (candidate < minVal) {
          minVal = candidate
        }
        if (candidate > maxVal) {
          maxVal = candidate
        }
      }
    }
  }

  if (!initialized) {
    return [0, 100]
  }
  if (minVal === maxVal) {
    return [minVal, maxVal === 0 ? 1 : maxVal + 1]
  }
  return [minVal, maxVal]
}

/**
 * Transform `getWeeklyCompletionTrend()` buckets into bar-chart data capped at
 * the latest 26 weeks without recalculating or zero-filling `null` rates.
 */
export function buildWeeklyChartData(weeklyTrend) {
  if (!Array.isArray(weeklyTrend)) {
    throw new Error('buildWeeklyChartData requires a weeklyTrend array.')
  }

  const weeklyRows = buildWeeklyRows(weeklyTrend)
  const allPoints = weeklyTrend.map((bucket, index) => {
    const row = weeklyRows[index]
    const baseLabel = formatShortDayMonth(bucket.firstDate)
    const label =
      bucket.isPartial && bucket.isCurrentWeek
        ? `${baseLabel} (so far)`
        : baseLabel

    return {
      weekStart: bucket.weekStart,
      label,
      fullLabel: row.label,
      rate: bucket.completionRate,
      completedCount: bucket.completedCount,
      eligibleCount: bucket.eligibleCount,
      isPartial: Boolean(bucket.isPartial),
      isCurrentWeek: Boolean(bucket.isCurrentWeek),
    }
  })

  const omittedWeeksCount = Math.max(
    0,
    allPoints.length - MAX_WEEKLY_CHART_WEEKS,
  )
  const isTruncated = omittedWeeksCount > 0
  const points = isTruncated
    ? allPoints.slice(-MAX_WEEKLY_CHART_WEEKS)
    : allPoints

  return {
    points,
    omittedWeeksCount,
    isTruncated,
  }
}

/**
 * Transform `getPerHabitCompletionRates()` rows into horizontal bar chart
 * points for habits with non-null completion rates, sorted descending by rate
 * then ascending by habit name.
 */
export function buildPerHabitChartData(perHabitRates) {
  if (!Array.isArray(perHabitRates)) {
    throw new Error('buildPerHabitChartData requires a perHabitRates array.')
  }

  const rows = buildPerHabitRows(perHabitRates)
  const plotted = []

  for (let i = 0; i < perHabitRates.length; i += 1) {
    const item = perHabitRates[i]
    const row = rows[i]
    if (item.completionRate === null) {
      continue
    }

    const shortName = truncateLabel(row.name, row.isArchived ? 14 : 20)
    const axisLabel = row.isArchived ? `${shortName} (archived)` : shortName

    plotted.push({
      habitId: row.habitId,
      name: row.name,
      shortName,
      axisLabel,
      rate: item.completionRate,
      completedCount: item.completedCount,
      eligibleCount: item.eligibleCount,
      counts: row.countsText,
      isArchived: row.isArchived,
    })
  }

  plotted.sort((a, b) => {
    if (b.rate !== a.rate) {
      return b.rate - a.rate
    }
    return a.name.localeCompare(b.name)
  })

  return plotted
}

/**
 * Transform `getWeekdayPattern()` into Monday-first bar chart points.
 */
export function buildWeekdayChartData(weekdayPattern) {
  if (!Array.isArray(weekdayPattern)) {
    throw new Error('buildWeekdayChartData requires a weekdayPattern array.')
  }

  const rows = buildWeekdayRows(weekdayPattern)
  const bucketByKey = new Map(
    weekdayPattern.map((bucket) => [bucket.weekdayKey, bucket]),
  )

  return rows.map((row) => {
    const bucket = bucketByKey.get(row.weekdayKey)
    return {
      weekdayKey: row.weekdayKey,
      shortLabel: WEEKDAY_SHORT_BY_KEY[row.weekdayKey],
      label: row.label,
      rate: bucket.completionRate,
      completedCount: bucket.completedCount,
      eligibleCount: bucket.eligibleCount,
      counts: formatCountOfEligible(bucket.completedCount, bucket.eligibleCount),
    }
  })
}

/**
 * Transform `getNumericValueTrends()` series into line-chart series blocks
 * carrying short date labels, full date labels, targets, and Y-axis domains
 * that include target values.
 */
export function buildNumericChartData(numericTrends) {
  if (!isPlainObject(numericTrends) || !Array.isArray(numericTrends.series)) {
    throw new Error(
      'buildNumericChartData requires a numericTrends object with a series array.',
    )
  }

  return numericTrends.series.map((entry) => {
    if (
      !isPlainObject(entry) ||
      !isPlainObject(entry.habit) ||
      typeof entry.habit.id !== 'string' ||
      typeof entry.habit.name !== 'string' ||
      !Array.isArray(entry.points)
    ) {
      throw new Error(
        'Invalid numeric series entry: expected { habit, targetUnit, points }.',
      )
    }

    const title = entry.targetUnit
      ? `${entry.habit.name} (${entry.targetUnit})`
      : entry.habit.name

    const points = entry.points.map((point) => {
      if (!isPlainObject(point) || typeof point.value !== 'number') {
        throw new Error('Invalid numeric trend point.')
      }
      return {
        dateKey: point.dateKey,
        label: formatShortDayMonth(point.dateKey),
        fullLabel: formatDateKeyForDisplay(point.dateKey),
        value: point.value,
        targetValue: point.targetValue ?? null,
        targetUnit: point.targetUnit ?? null,
        completed: Boolean(point.completed),
      }
    })

    const latestPoint = points.length > 0 ? points[points.length - 1] : null

    return {
      key: `${entry.habit.id}:${entry.targetUnit ?? ''}`,
      title,
      targetUnit: entry.targetUnit ?? null,
      targetValue: latestPoint ? latestPoint.targetValue : null,
      yDomain: computeNumericYDomain(points),
      points,
    }
  })
}

/**
 * Summarize plotted weekly completion points in plain, neutral language.
 */
export function summarizeWeeklyTrend(weeklyChartData) {
  if (!isPlainObject(weeklyChartData) || !Array.isArray(weeklyChartData.points)) {
    throw new Error(
      'summarizeWeeklyTrend requires a weekly chart data object with points.',
    )
  }

  const plotted = weeklyChartData.points.filter((point) => point.rate !== null)
  if (plotted.length === 0) {
    return 'No eligible days in this range.'
  }

  let minRate = plotted[0].rate
  let maxRate = plotted[0].rate
  for (const point of plotted) {
    if (point.rate < minRate) {
      minRate = point.rate
    }
    if (point.rate > maxRate) {
      maxRate = point.rate
    }
  }

  const latest = plotted[plotted.length - 1]
  const latestSuffix = latest.isPartial && latest.isCurrentWeek ? ' so far' : ''

  if (plotted.length === 1) {
    return `Weekly completion is ${formatCompletionRate(latest.rate)}${latestSuffix}.`
  }

  if (minRate === maxRate) {
    return `Weekly completion stayed at ${formatCompletionRate(maxRate)}; the latest week${latestSuffix} is ${formatCompletionRate(latest.rate)}.`
  }

  return `Weekly completion ranged from ${formatCompletionRate(minRate)} to ${formatCompletionRate(maxRate)}; the latest week${latestSuffix} is ${formatCompletionRate(latest.rate)}.`
}

/**
 * Summarize per-habit completion rates in plain, neutral language.
 */
export function summarizePerHabit(perHabitChartData) {
  if (!Array.isArray(perHabitChartData)) {
    throw new Error('summarizePerHabit requires an array of per-habit points.')
  }
  if (perHabitChartData.length === 0) {
    return 'No eligible days in this range.'
  }

  if (perHabitChartData.length === 1) {
    const only = perHabitChartData[0]
    return `${only.name}: ${formatCompletionRate(only.rate)} (${only.counts}).`
  }

  let maxRate = perHabitChartData[0].rate
  let minRate = perHabitChartData[0].rate
  for (const item of perHabitChartData) {
    if (item.rate > maxRate) {
      maxRate = item.rate
    }
    if (item.rate < minRate) {
      minRate = item.rate
    }
  }

  if (maxRate === minRate) {
    return `All ${perHabitChartData.length} habits are at ${formatCompletionRate(maxRate)}.`
  }

  const highest = perHabitChartData.filter((item) => item.rate === maxRate)
  const lowest = perHabitChartData.filter((item) => item.rate === minRate)

  return `Highest: ${highest.map((item) => item.name).join(', ')} at ${formatCompletionRate(maxRate)}; lowest: ${lowest.map((item) => item.name).join(', ')} at ${formatCompletionRate(minRate)}.`
}

/**
 * Summarize Monday-first weekday completion rates in plain, neutral language.
 */
export function summarizeWeekdays(weekdayChartData) {
  if (!Array.isArray(weekdayChartData)) {
    throw new Error('summarizeWeekdays requires an array of weekday points.')
  }

  const plotted = weekdayChartData.filter((point) => point.rate !== null)
  if (plotted.length === 0) {
    return 'No eligible days in this range.'
  }

  if (plotted.length === 1) {
    const only = plotted[0]
    return `${only.label}: ${formatCompletionRate(only.rate)}.`
  }

  let maxRate = plotted[0].rate
  let minRate = plotted[0].rate
  for (const point of plotted) {
    if (point.rate > maxRate) {
      maxRate = point.rate
    }
    if (point.rate < minRate) {
      minRate = point.rate
    }
  }

  if (maxRate === minRate) {
    return `All scheduled weekdays are at ${formatCompletionRate(maxRate)}.`
  }

  const bestDays = plotted.filter((point) => point.rate === maxRate)
  const weakestDays = plotted.filter((point) => point.rate === minRate)
  const bestLabel = bestDays.length === 1 ? 'Best day' : 'Best days'

  return `${bestLabel}: ${bestDays.map((day) => day.label).join(', ')} at ${formatCompletionRate(maxRate)}; weakest: ${weakestDays.map((day) => day.label).join(', ')} at ${formatCompletionRate(minRate)}.`
}

/**
 * Summarize one numeric value trend block in plain, neutral language.
 */
export function summarizeNumericSeries(seriesBlock) {
  if (!isPlainObject(seriesBlock) || !Array.isArray(seriesBlock.points)) {
    throw new Error(
      'summarizeNumericSeries requires a series block with a points array.',
    )
  }

  const { title, targetUnit, points } = seriesBlock
  if (points.length === 0) {
    return 'No logged values in this range.'
  }

  const unitSuffix = targetUnit ? ` ${targetUnit}` : ''
  const latest = points[points.length - 1]

  if (points.length === 1) {
    return `${title}: 1 entry at ${latest.value}${unitSuffix} (target ${latest.targetValue}${unitSuffix}).`
  }

  let minValue = points[0].value
  let maxValue = points[0].value
  for (const point of points) {
    if (point.value < minValue) {
      minValue = point.value
    }
    if (point.value > maxValue) {
      maxValue = point.value
    }
  }

  if (minValue === maxValue) {
    return `${title}: steady at ${maxValue}${unitSuffix} across ${points.length} entries; latest ${latest.value}${unitSuffix}.`
  }

  return `${title}: ranged from ${minValue} to ${maxValue}${unitSuffix} across ${points.length} entries; latest ${latest.value}${unitSuffix}.`
}
