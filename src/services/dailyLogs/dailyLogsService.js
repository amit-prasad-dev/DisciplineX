import { buildDailyLogId } from '../../features/dailyTracking/dailyLogOperations.js'
import { parseDateKey } from '../../utils/date.js'
import { dailyLogToDocument, documentToDailyLog } from './dailyLogDocument.js'

function createServiceError(code, message) {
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
    throw createServiceError(
      'invalid-argument-local',
      'Invalid uid: expected a non-empty string without spaces or "/".',
    )
  }
}

function assertValidDateKey(dateKey) {
  try {
    parseDateKey(dateKey)
  } catch (error) {
    throw createServiceError(
      'invalid-argument-local',
      error instanceof Error ? error.message : 'Invalid date key.',
    )
  }
}

function compareByHabitId(a, b) {
  if (a.habitId < b.habitId) {
    return -1
  }
  if (a.habitId > b.habitId) {
    return 1
  }
  return 0
}

/**
 * Create a dailyLogs Firestore service from injected Firestore db and SDK functions.
 * Contains no direct Firebase SDK imports so it is testable without an emulator.
 */
export function createDailyLogsService({ db, fns }) {
  if (!db) {
    throw new Error('createDailyLogsService requires a Firestore db instance.')
  }
  if (
    !fns ||
    typeof fns.collection !== 'function' ||
    typeof fns.doc !== 'function' ||
    typeof fns.query !== 'function' ||
    typeof fns.where !== 'function' ||
    typeof fns.getDocs !== 'function' ||
    typeof fns.setDoc !== 'function'
  ) {
    throw new Error(
      'createDailyLogsService requires collection, doc, query, where, getDocs, and setDoc.',
    )
  }

  async function loadDailyLogs(uid, dateKey) {
    assertSafeUid(uid)
    assertValidDateKey(dateKey)

    const logsQuery = fns.query(
      fns.collection(db, 'users', uid, 'dailyLogs'),
      fns.where('date', '==', dateKey),
    )
    const snapshot = await fns.getDocs(logsQuery)

    const logs = []
    const invalid = []

    for (const docSnap of snapshot.docs) {
      const result = documentToDailyLog(docSnap.id, docSnap.data())
      if (result.ok) {
        logs.push(result.log)
      } else {
        invalid.push({ id: docSnap.id, reason: result.reason })
      }
    }

    logs.sort(compareByHabitId)
    return { logs, invalid }
  }

  async function saveDailyLog(uid, log) {
    assertSafeUid(uid)

    let logId
    try {
      logId = buildDailyLogId(log?.date, log?.habitId)
    } catch (error) {
      throw createServiceError(
        'invalid-argument-local',
        error instanceof Error ? error.message : 'Invalid daily log id fields.',
      )
    }

    const payload = dailyLogToDocument(log)
    const validation = documentToDailyLog(logId, payload)
    if (!validation.ok) {
      throw createServiceError(
        'invalid-daily-log-document',
        `Refusing to save invalid daily log document (${validation.reason}).`,
      )
    }

    const ref = fns.doc(db, 'users', uid, 'dailyLogs', logId)
    await fns.setDoc(ref, payload)
  }

  return {
    loadDailyLogs,
    saveDailyLog,
  }
}
