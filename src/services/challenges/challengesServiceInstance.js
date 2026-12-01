import { collection, doc, getDocs, setDoc } from 'firebase/firestore'
import { getFirestoreDb } from '../firebase/firestoreDb.js'
import { createChallengesService } from './challengesService.js'

/**
 * Return a challenges service bound to the live Firestore SDK instance.
 */
export function getChallengesService() {
  return createChallengesService({
    db: getFirestoreDb(),
    fns: { collection, doc, getDocs, setDoc },
  })
}
