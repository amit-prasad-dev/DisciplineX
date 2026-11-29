import { DEFAULT_TIME_ZONE } from '../../utils/date.js'
import {
  createProfile,
  documentToProfile,
  profileToDocument,
} from './profileDocument.js'

const RETRIABLE_TRANSACTION_CODES = new Set(['permission-denied', 'aborted'])

function createLocalServiceError(message, code = 'invalid-argument-local') {
  const error = new Error(message)
  error.code = code
  return error
}

function assertSafeUid(uid) {
  if (
    typeof uid !== 'string' ||
    uid.length === 0 ||
    uid.includes('/') ||
    /\s/.test(uid)
  ) {
    throw createLocalServiceError(
      'Invalid uid: expected a non-empty string without spaces or "/".',
    )
  }
}

function normalizeErrorCode(error) {
  const raw = error && typeof error.code === 'string' ? error.code.trim() : ''
  return raw.startsWith('firestore/') ? raw.slice('firestore/'.length) : raw
}

/**
 * Create a profile Firestore service from injected Firestore db and SDK functions.
 * Contains no direct Firebase imports so it is testable without an emulator.
 */
export function createProfileService({ db, fns }) {
  if (!db) {
    throw new Error('createProfileService requires a Firestore db instance.')
  }
  if (
    !fns ||
    typeof fns.doc !== 'function' ||
    typeof fns.getDoc !== 'function' ||
    typeof fns.runTransaction !== 'function'
  ) {
    throw new Error(
      'createProfileService requires doc, getDoc, and runTransaction.',
    )
  }

  function validateSnapshot(snap) {
    if (!snap.exists()) {
      return { status: 'missing' }
    }
    const parsed = documentToProfile(snap.data())
    if (!parsed.ok) {
      return { status: 'invalid', reason: parsed.reason }
    }
    return { status: 'found', profile: parsed.profile }
  }

  async function getProfile(uid) {
    assertSafeUid(uid)
    const ref = fns.doc(db, 'users', uid, 'profile', 'main')
    const snap = await fns.getDoc(ref)
    return validateSnapshot(snap)
  }

  async function ensureProfile(
    uid,
    { now, defaultTimeZone = DEFAULT_TIME_ZONE } = {},
  ) {
    assertSafeUid(uid)

    let candidatePayload
    let validatedProfile
    try {
      const candidate = createProfile({ now, timeZone: defaultTimeZone })
      candidatePayload = profileToDocument(candidate)
      const check = documentToProfile(candidatePayload)
      if (!check.ok) {
        throw createLocalServiceError(
          `Refusing to create invalid profile document (${check.reason}).`,
        )
      }
      validatedProfile = check.profile
    } catch (error) {
      if (error && error.code === 'invalid-argument-local') {
        throw error
      }
      throw createLocalServiceError(
        error instanceof Error ? error.message : 'Invalid profile payload.',
      )
    }

    const ref = fns.doc(db, 'users', uid, 'profile', 'main')
    const initialSnap = await fns.getDoc(ref)
    if (initialSnap.exists()) {
      return validateSnapshot(initialSnap)
    }

    const runCreateTransaction = () =>
      fns.runTransaction(db, async (transaction) => {
        const txSnap = await transaction.get(ref)
        if (txSnap.exists()) {
          return validateSnapshot(txSnap)
        }
        transaction.set(ref, candidatePayload)
        return { status: 'created', profile: validatedProfile }
      })

    try {
      return await runCreateTransaction()
    } catch (error) {
      if (RETRIABLE_TRANSACTION_CODES.has(normalizeErrorCode(error))) {
        return await runCreateTransaction()
      }
      throw error
    }
  }

  return {
    getProfile,
    ensureProfile,
  }
}
