import { AlertTriangle, Clock } from 'lucide-react'
import ErrorState from '../../components/common/ErrorState.jsx'
import LoadingState from '../../components/common/LoadingState.jsx'
import { useProfile } from '../../hooks/useProfile.js'

// Note: todayKey across Dashboard and Habits keeps using DEFAULT_TIME_ZONE;
// Settings displays the stored profile time zone read-only without affecting date keys yet.
export default function SettingsPage() {
  const { status, profile, problem, error, retry } = useProfile()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text">Settings</h1>
        <p className="mt-1 text-sm text-text-muted">
          Account preferences and configuration details.
        </p>
      </div>

      <section
        aria-labelledby="settings-profile-heading"
        className="max-w-xl rounded-lg border border-border bg-surface p-5 space-y-4"
      >
        <h2
          id="settings-profile-heading"
          className="text-base font-semibold text-text"
        >
          Profile
        </h2>

        {status === 'idle' || status === 'loading' ? (
          <LoadingState label="Loading profile" />
        ) : status === 'error' ? (
          <ErrorState
            title="Couldn't load profile"
            message={error ?? "Couldn't load your profile. Please try again."}
            actionLabel="Retry"
            onRetry={retry}
          />
        ) : problem === 'invalid' ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-border bg-surface-subtle p-4 text-sm text-text"
          >
            <AlertTriangle
              size={18}
              strokeWidth={2}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-text"
            />
            <p>
              Your stored profile couldn&apos;t be read. The app will not modify
              or overwrite it.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <dl className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-4 py-3 text-sm">
              <dt className="inline-flex items-center gap-2 font-medium text-text-muted">
                <Clock size={16} strokeWidth={2} aria-hidden="true" />
                <span>Time zone</span>
              </dt>
              <dd className="font-semibold text-text">
                {profile?.timeZone ?? '—'}
              </dd>
            </dl>
            <p className="text-xs text-text-muted">
              Changing your time zone is not available yet.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
