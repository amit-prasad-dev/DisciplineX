import { challengeToDocument, documentToChallenge } from './challengeDocument.js'

function createServiceError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function assertSafePathSegment(value, label) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.includes('/') ||
    /\s/.test(value)
  ) {
    throw createServiceError(
      'invalid-argument-local',
      `Invalid ${label}: expected a non-empty string without spaces or "/".`,
    )
  }
}

function compareChallenges(a, b) {
  if (a.createdAt < b.createdAt) {
    return -1
  }
  if (a.createdAt > b.createdAt) {
    return 1
  }
  if (a.id < b.id) {
    return -1
  }
  if (a.id > b.id) {
    return 1
  }
  return 0
}

/**
 * Create a challenges Firestore service from injected Firestore db and SDK
 * functions. Contains no direct Firebase SDK imports.
 */
export function createChallengesService({ db, fns }) {
  if (!db) {
    throw new Error('createChallengesService requires a Firestore db instance.')
  }
  if (
    !fns ||
    typeof fns.collection !== 'function' ||
    typeof fns.doc !== 'function' ||
    typeof fns.getDocs !== 'function' ||
    typeof fns.setDoc !== 'function'
  ) {
    throw new Error(
      'createChallengesService requires collection, doc, getDocs, and setDoc.',
    )
  }

  function newChallengeId(uid) {
    assertSafePathSegment(uid, 'uid')
    return fns.doc(fns.collection(db, 'users', uid, 'challenges')).id
  }

  async function loadAllChallenges(uid) {
    assertSafePathSegment(uid, 'uid')

    const snapshot = await fns.getDocs(
      fns.collection(db, 'users', uid, 'challenges'),
    )

    const challenges = []
    const invalid = []

    for (const docSnap of snapshot.docs) {
      const result = documentToChallenge(docSnap.id, docSnap.data())
      if (result.ok) {
        challenges.push(result.challenge)
      } else {
        invalid.push({ id: docSnap.id, reason: result.reason })
      }
    }

    challenges.sort(compareChallenges)
    return { challenges, invalid }
  }

  async function saveChallenge(uid, challenge) {
    assertSafePathSegment(uid, 'uid')
    assertSafePathSegment(challenge?.id, 'challenge.id')

    const payload = challengeToDocument(challenge)
    const validation = documentToChallenge(challenge.id, payload)
    if (!validation.ok) {
      throw createServiceError(
        'invalid-challenge-document',
        `Refusing to save invalid challenge document (${validation.reason}).`,
      )
    }

    const ref = fns.doc(db, 'users', uid, 'challenges', challenge.id)
    await fns.setDoc(ref, payload)
  }

  return {
    newChallengeId,
    loadAllChallenges,
    saveChallenge,
  }
}
