import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore'
import { getFirestoreDb } from '../firebase/firestoreDb.js'
import { createDailyLogsService } from './dailyLogsService.js'

/**
 * Return a dailyLogs service bound to the live Firestore SDK instance.
 */
export function getDailyLogsService() {
  return createDailyLogsService({
    db: getFirestoreDb(),
    fns: { collection, doc, query, where, getDocs, setDoc },
  })
}
