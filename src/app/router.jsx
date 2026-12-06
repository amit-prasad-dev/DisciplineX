import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import LazyRouteBoundary from '../components/common/LazyRouteBoundary.jsx'
import LoadingState from '../components/common/LoadingState.jsx'
import AppShell from '../components/layout/AppShell.jsx'
import { ChallengesProvider } from '../context/ChallengesContext.jsx'
import { DailyLogsProvider } from '../context/DailyLogsContext.jsx'
import { HabitsProvider } from '../context/HabitsContext.jsx'
import { ProfileProvider } from '../context/ProfileContext.jsx'
import {
  getAuthGateDecision,
  sanitizeReturnPath,
} from '../features/auth/authGate.js'
import ConfigErrorPage from '../features/auth/ConfigErrorPage.jsx'
import NoAccessPage from '../features/auth/NoAccessPage.jsx'
import SignInPage from '../features/auth/SignInPage.jsx'
import CalendarPage from '../features/calendar/CalendarPage.jsx'
import ChallengesPage from '../features/challenges/ChallengesPage.jsx'
import NewChallengePage from '../features/challenges/NewChallengePage.jsx'
import DailyTrackerPage from '../features/dailyTracking/DailyTrackerPage.jsx'
import DashboardPage from '../features/dashboard/DashboardPage.jsx'
import EditHabitPage from '../features/habits/EditHabitPage.jsx'
import HabitsPage from '../features/habits/HabitsPage.jsx'
import NewHabitPage from '../features/habits/NewHabitPage.jsx'
import SettingsPage from '../features/settings/SettingsPage.jsx'
import { useAuth } from '../hooks/useAuth.js'
import NotFoundPage from './NotFoundPage.jsx'

const AnalyticsPage = lazy(() =>
  import('../features/analytics/AnalyticsPage.jsx'),
)

function AnalyticsRoute() {
  const { pathname } = useLocation()

  return (
    <LazyRouteBoundary key={pathname} resetKey={pathname}>
      <Suspense fallback={<LoadingState label="Loading analytics" />}>
        <AnalyticsPage />
      </Suspense>
    </LazyRouteBoundary>
  )
}

function FullPageAuthLoading() {
  return (
    <div className="min-h-screen bg-bg text-text flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <LoadingState label="Checking authentication" />
      </div>
    </div>
  )
}

function SignInRouteGuard() {
  const { status, configError } = useAuth()
  const location = useLocation()
  const decision = getAuthGateDecision({ status, isSignInRoute: true })

  if (decision.type === 'loading') {
    return <FullPageAuthLoading />
  }

  if (decision.type === 'configError') {
    return <ConfigErrorPage configError={configError} />
  }

  if (decision.type === 'noAccess') {
    return <NoAccessPage />
  }

  if (decision.type === 'redirectToApp') {
    return <Navigate to={sanitizeReturnPath(location.state?.from)} replace />
  }

  return <SignInPage />
}

function ProtectedRouteGuard() {
  const { status, configError, user } = useAuth()
  const location = useLocation()
  const decision = getAuthGateDecision({ status, isSignInRoute: false })

  if (decision.type === 'loading') {
    return <FullPageAuthLoading />
  }

  if (decision.type === 'configError') {
    return <ConfigErrorPage configError={configError} />
  }

  if (decision.type === 'redirectToSignIn') {
    return (
      <Navigate
        to="/sign-in"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    )
  }

  if (decision.type === 'noAccess') {
    return <NoAccessPage />
  }

  // Mount ProfileProvider, HabitsProvider, DailyLogsProvider, and ChallengesProvider
  // only inside the allowed (ownerSignedIn) branch so signing out stops all controllers cleanly.
  return (
    <ProfileProvider uid={user.uid} key={`profile-${user.uid}`}>
      <HabitsProvider uid={user.uid} key={user.uid}>
        <DailyLogsProvider uid={user.uid} key={user.uid}>
          <ChallengesProvider uid={user.uid} key={user.uid}>
            <AppShell />
          </ChallengesProvider>
        </DailyLogsProvider>
      </HabitsProvider>
    </ProfileProvider>
  )
}

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInRouteGuard />} />
      <Route element={<ProtectedRouteGuard />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/habits" element={<HabitsPage />} />
        <Route path="/habits/new" element={<NewHabitPage />} />
        <Route path="/habits/:habitId/edit" element={<EditHabitPage />} />
        <Route path="/daily-tracker" element={<DailyTrackerPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/challenges" element={<ChallengesPage />} />
        <Route path="/challenges/new" element={<NewChallengePage />} />
        <Route path="/analytics" element={<AnalyticsRoute />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
