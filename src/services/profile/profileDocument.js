import { DEFAULT_TIME_ZONE, parseDateKey } from '../../utils/date.js'

const PROFILE_KEYS = Object.freeze([
  'schemaVersion',
  'timeZone',
  'createdAt',
  'updatedAt',
])
const PROFILE_KEY_SET = new Set(PROFILE_KEYS)
const STRICT_ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const CANONICAL_TIME_ZONE_PATTERN =
  /^(UTC|[A-Z][A-Za-z0-9_+-]*(\/[A-Z][A-Za-z0-9_+-]*)+)$/
const MAX_TIME_ZONE_LENGTH = 64

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isStrictIsoUtcTimestamp(value) {
  if (typeof value !== 'string' || !STRICT_ISO_UTC_PATTERN.test(value)) {
    return false
  }
  try {
    parseDateKey(value.slice(0, 10))
  } catch {
    return false
  }
  const ms = Date.parse(value)
  return !Number.isNaN(ms) && new Date(ms).toISOString() === value
}

/**
 * Validate a canonical IANA time zone (e.g. "Asia/Kolkata", "UTC", "America/New_York").
 * Uses fixed 'en-US' locale and a capitalized segment pattern. Do NOT compare against
 * resolvedOptions().timeZone because JS/ICU engines return legacy alias names such as
 * "Asia/Calcutta" for "Asia/Kolkata", making equality host-ICU dependent.
 */
export function isValidIanaTimeZone(value) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_TIME_ZONE_LENGTH ||
    !CANONICAL_TIME_ZONE_PATTERN.test(value)
  ) {
    return false
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * Create a new domain profile object.
 */
export function createProfile({ now, timeZone = DEFAULT_TIME_ZONE } = {}) {
  if (!isStrictIsoUtcTimestamp(now)) {
    throw new Error('Invalid profile timestamp: expected YYYY-MM-DDTHH:mm:ss.sssZ.')
  }
  if (!isValidIanaTimeZone(timeZone)) {
    throw new Error('Invalid timeZone: expected a canonical IANA time zone.')
  }

  return {
    timeZone,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Map a domain profile object into a fresh Firestore document payload with schemaVersion: 1.
 */
export function profileToDocument(profile) {
  if (!isPlainObject(profile)) {
    throw new TypeError('Invalid profile: expected a profile object.')
  }

  return {
    schemaVersion: 1,
    timeZone: profile.timeZone,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  }
}

/**
 * Strictly validate a stored Firestore profile document into { ok: true, profile }
 * or { ok: false, reason } without leaking document content.
 */
export function documentToProfile(data) {
  if (!isPlainObject(data)) {
    return { ok: false, reason: 'not-an-object' }
  }

  for (const key of Object.keys(data)) {
    if (!PROFILE_KEY_SET.has(key)) {
      return { ok: false, reason: 'unknown-keys' }
    }
  }

  for (const key of PROFILE_KEYS) {
    if (!Object.hasOwn(data, key)) {
      return { ok: false, reason: 'missing-keys' }
    }
  }

  if (data.schemaVersion !== 1) {
    return { ok: false, reason: 'invalid-schema-version' }
  }

  if (!isValidIanaTimeZone(data.timeZone)) {
    return { ok: false, reason: 'invalid-time-zone' }
  }

  if (!isStrictIsoUtcTimestamp(data.createdAt)) {
    return { ok: false, reason: 'invalid-created-at' }
  }

  if (!isStrictIsoUtcTimestamp(data.updatedAt) || data.updatedAt < data.createdAt) {
    return { ok: false, reason: 'invalid-updated-at' }
  }

  return {
    ok: true,
    profile: {
      timeZone: data.timeZone,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    },
  }
}
