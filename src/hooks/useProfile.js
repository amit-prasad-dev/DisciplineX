import { useContext } from 'react'
import { ProfileContext } from '../context/profileContext.js'

/**
 * Access the owner's profile state and retry action from ProfileProvider.
 */
export function useProfile() {
  const context = useContext(ProfileContext)
  if (!context) {
    throw new Error('useProfile must be used within a ProfileProvider')
  }
  return context
}
