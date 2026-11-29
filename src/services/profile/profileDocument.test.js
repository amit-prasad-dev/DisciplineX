import { describe, expect, it } from 'vitest'
import { DEFAULT_TIME_ZONE } from '../../utils/date.js'
import {
  createProfile,
  documentToProfile,
  isValidIanaTimeZone,
  profileToDocument,
} from './profileDocument.js'

const CREATED_NOW = '2026-05-01T08:00:00.000Z'
const UPDATED_NOW = '2026-05-02T08:00:00.000Z'

function makeValidDoc(overrides = {}) {
  return {
    schemaVersion: 1,
    timeZone: 'Asia/Kolkata',
    createdAt: CREATED_NOW,
    updatedAt: CREATED_NOW,
    ...overrides,
  }
}

describe('isValidIanaTimeZone', () => {
  it.each([
    'Asia/Kolkata',
    'Asia/Calcutta',
    'UTC',
    'America/New_York',
    'America/Argentina/Buenos_Aires',
  ])('accepts canonical IANA time zone %s', (tz) => {
    expect(isValidIanaTimeZone(tz)).toBe(true)
  })

  it.each([
    'asia/kolkata',
    '+05:30',
    'Mars/Phobos',
    '',
    '   ',
    ' Asia/Kolkata ',
    `America/A${'a'.repeat(56)}`,
    null,
    undefined,
    123,
    {},
  ])('rejects invalid or non-canonical time zone (%s)', (badTz) => {
    expect(isValidIanaTimeZone(badTz)).toBe(false)
  })

  it('accepts DEFAULT_TIME_ZONE and round-trips a default profile cleanly', () => {
    expect(isValidIanaTimeZone(DEFAULT_TIME_ZONE)).toBe(true)
    const defaultProfile = createProfile({
      now: CREATED_NOW,
      timeZone: DEFAULT_TIME_ZONE,
    })
    expect(documentToProfile(profileToDocument(defaultProfile))).toEqual({
      ok: true,
      profile: defaultProfile,
    })
  })
})

describe('createProfile and profileToDocument', () => {
  it('round-trips a created profile cleanly without mutating inputs', () => {
    const profile = createProfile({ now: CREATED_NOW, timeZone: 'Asia/Kolkata' })
    const snapshotBefore = structuredClone(profile)

    const docData = profileToDocument(profile)
    expect(docData).toEqual({
      schemaVersion: 1,
      timeZone: 'Asia/Kolkata',
      createdAt: CREATED_NOW,
      updatedAt: CREATED_NOW,
    })
    for (const value of Object.values(docData)) {
      expect(value).not.toBeUndefined()
    }

    docData.timeZone = 'UTC'
    expect(profile).toEqual(snapshotBefore)

    const roundTripped = documentToProfile(profileToDocument(profile))
    expect(roundTripped).toEqual({ ok: true, profile })
  })
})

describe('documentToProfile', () => {
  it.each([
    ['non-object (null)', null, 'not-an-object'],
    ['non-object (array)', [], 'not-an-object'],
    ['unknown extra key', makeValidDoc({ email: 'x@example.com' }), 'unknown-keys'],
    [
      'missing required key',
      (() => {
        const doc = makeValidDoc()
        delete doc.updatedAt
        return doc
      })(),
      'missing-keys',
    ],
    ['wrong schemaVersion (2)', makeValidDoc({ schemaVersion: 2 }), 'invalid-schema-version'],
    ['wrong schemaVersion ("1")', makeValidDoc({ schemaVersion: '1' }), 'invalid-schema-version'],
    ['invalid timeZone', makeValidDoc({ timeZone: 'asia/kolkata' }), 'invalid-time-zone'],
    ['invalid createdAt', makeValidDoc({ createdAt: '2026-05-01T08:00:00Z' }), 'invalid-created-at'],
    ['impossible createdAt', makeValidDoc({ createdAt: '2026-02-30T08:00:00.000Z' }), 'invalid-created-at'],
    ['invalid updatedAt', makeValidDoc({ updatedAt: 'bad' }), 'invalid-updated-at'],
    [
      'updatedAt earlier than createdAt',
      makeValidDoc({ createdAt: UPDATED_NOW, updatedAt: CREATED_NOW }),
      'invalid-updated-at',
    ],
  ])('rejects %s with reason "%s"', (_label, data, expectedReason) => {
    expect(documentToProfile(data)).toEqual({
      ok: false,
      reason: expectedReason,
    })
  })

  it('never leaks document content in reason', () => {
    const canary = 'SECRET_TZ_CONTENT_9911'
    const result = documentToProfile(makeValidDoc({ timeZone: canary }))
    expect(result.ok).toBe(false)
    expect(result.reason).not.toContain(canary)
  })
})
