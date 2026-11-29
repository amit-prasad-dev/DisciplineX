import { doc, getDoc, runTransaction } from 'firebase/firestore'
import { getFirestoreDb } from '../firebase/firestoreDb.js'
import { createProfileService } from './profileService.js'

/**
 * Return a profile service bound to the live Firestore SDK instance.
 */
export function getProfileService() {
  return createProfileService({
    db: getFirestoreDb(),
    fns: { doc, getDoc, runTransaction },
  })
}
